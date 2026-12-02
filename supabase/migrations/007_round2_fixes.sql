-- ============================================================================
-- 007 — Round-2 fixes after the Pass 1 re-test (2026-12-01)
-- (a) place_order: full-payment flag + Udhaar customer link + table status
-- (b) record_payment: Udhaar customer link
-- (c) void_order: reverse Udhaar ledger + free the table
-- (d) pin_dashboard: exclude voided orders (match the email dashboard)
-- (e) DEMO RESTORE: leave alis-cafe pristine after the Pass 1 test
-- Run in Supabase SQL Editor AFTER migration 006. All statements are
-- idempotent (CREATE OR REPLACE + guarded DML) — safe to re-run.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. place_order — new params (appended with defaults: existing callers
--    keep working):
--    p_customer_id uuid — REQUIRED when any payment method is 'udhaar'.
--      The server verifies the customer belongs to the business and writes
--      a customer_ledger debit (amount = the udhaar payment) so the
--      customer's balance is real. Udhaar with no customer is rejected.
--    p_pay_full boolean — when true, the (single) payment is recorded at
--      the SERVER total, not the client-side pre-tax estimate. This is the
--      normal checkout: the client estimate never included tax/deals, so
--      recording it left every cash order "open" with a balance due.
--    Table status is now maintained server-side: an order on a table marks
--    it occupied (with the waiter); void frees it (see void_order below).
--    NOTE: CREATE OR REPLACE cannot replace the 7-arg overload from
--    migration 004 (different signature = a second function), so drop it
--    first — otherwise a 6-arg call is ambiguous (42725) and the old
--    overload lingers on the live DB.
-- ---------------------------------------------------------------------------
drop function if exists public.place_order(uuid, uuid, text, uuid, jsonb, jsonb, text);
create or replace function public.place_order(
  p_business_id uuid, p_branch_id uuid, p_type text, p_table_id uuid,
  p_items jsonb, p_payments jsonb, p_waiter text default null,
  p_customer_id uuid default null, p_pay_full boolean default false
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  acc jsonb := public.fn_check_access(p_business_id);
  b record;
  it jsonb;
  prod record;
  qty numeric;
  subtotal numeric := 0;
  cost_total numeric := 0;
  deal jsonb;
  discount numeric := 0;
  tax_rate numeric := 0.05;
  tax numeric := 0;
  total numeric := 0;
  paid numeric := 0;
  order_id uuid;
  order_no int;
  pay jsonb;
  pay_amount numeric;
  ing record;
  udhaar_total numeric := 0;
begin
  if not (acc->>'allowed')::boolean then
    raise exception 'access_denied: %', acc->>'reason';
  end if;
  if not public.fn_is_owner(p_business_id) then
    raise exception 'business_not_found';
  end if;
  select mode, branding into b from public.businesses where id = p_business_id;
  tax_rate := coalesce((b.branding->>'tax_rate')::numeric, 0.05);

  -- Price every line from OUR products table.
  for it in select * from jsonb_array_elements(p_items) loop
    qty := (it->>'qty')::numeric;
    if qty < 1 or qty > 9999 then raise exception 'invalid_qty'; end if;
    select * into prod from public.products
      where id = (it->>'product_id')::uuid and business_id = p_business_id and active;
    if not found then raise exception 'product_not_found'; end if;
    if prod.track_stock and prod.stock < qty then
      raise exception 'insufficient_stock: %', prod.name;
    end if;
    subtotal := subtotal + prod.price * qty;
    cost_total := cost_total + prod.cost * qty;
  end loop;

  deal := public.fn_best_deal(p_business_id, p_items, subtotal);
  discount := (deal->>'discount')::numeric;
  tax := round((subtotal - discount) * tax_rate, 2);
  total := subtotal - discount + tax;
  if total < 0 then total := 0; end if;

  -- FIX (004): qualify the aggregate — `max(order_no)` was ambiguous with
  -- the declared variable `order_no` and every call failed with 42702.
  select coalesce(max(orders.order_no), 0) + 1 into order_no
  from public.orders where business_id = p_business_id;

  insert into public.orders
    (business_id, branch_id, table_id, order_no, type, status,
     subtotal, discount, deal_id, tax, total, cost_total, waiter_name, created_by)
  values
    (p_business_id, p_branch_id, p_table_id, order_no, p_type, 'open',
     subtotal, discount, (deal->>'deal_id')::uuid, tax, total, cost_total,
     p_waiter, auth.uid())
  returning id into order_id;

  for it in select * from jsonb_array_elements(p_items) loop
    qty := (it->>'qty')::numeric;
    select * into prod from public.products
      where id = (it->>'product_id')::uuid and business_id = p_business_id;
    insert into public.order_items (order_id, product_id, qty, price, cost, line_total)
      values (order_id, prod.id, qty, prod.price, prod.cost, prod.price * qty);
    if prod.track_stock then
      update public.products set stock = stock - qty where id = prod.id;
      -- Recipe ingredients are deducted too (and restored on void).
      for ing in select * from public.recipes where product_id = prod.id loop
        update public.products set stock = stock - ing.qty * qty
          where id = ing.ingredient_product_id and track_stock;
      end loop;
    end if;
  end loop;

  -- Table is occupied from now on (waiter recorded with it).
  if p_table_id is not null then
    update public.pos_tables set status = 'occupied',
      waiter_name = coalesce(p_waiter, waiter_name)
      where id = p_table_id and business_id = p_business_id;
  end if;

  -- Payments: whitelist only; paid status derives from these rows.
  -- FULL-PAYMENT (007): the client sends ONE payment with pay_full=true
  -- and the server records it at the SERVER total. The client-side amount
  -- is only a pre-tax estimate (no tax, no deal) and must never be stored
  -- as the paid amount — that left every cash order "open" with Baaki.
  if p_pay_full then
    if jsonb_array_length(coalesce(p_payments, '[]'::jsonb)) < 1 then
      raise exception 'invalid_payment_amount';
    end if;
    pay := p_payments->0;
    if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
      raise exception 'invalid_payment_method';
    end if;
    insert into public.payments (order_id, method, amount, reference)
      values (order_id, pay->>'method', total, pay->>'reference');
    paid := total;
    if (pay->>'method') = 'udhaar' then udhaar_total := total; end if;
  else
    for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
      if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
        raise exception 'invalid_payment_method';
      end if;
      if (pay->>'amount')::numeric <= 0 then raise exception 'invalid_payment_amount'; end if;
      pay_amount := (pay->>'amount')::numeric;
      insert into public.payments (order_id, method, amount, reference)
        values (order_id, pay->>'method', pay_amount, pay->>'reference');
      paid := paid + pay_amount;
      if (pay->>'method') = 'udhaar' then udhaar_total := udhaar_total + pay_amount; end if;
    end loop;
  end if;
  if paid >= total then
    update public.orders set status = 'paid' where id = order_id;
  end if;

  -- Udhaar MUST belong to a customer: verify + write the ledger debit so
  -- the customer's balance shows what they owe for this order.
  if udhaar_total > 0 then
    if p_customer_id is null then
      raise exception 'udhaar_customer_required';
    end if;
    if not exists (select 1 from public.customers
                   where id = p_customer_id and business_id = p_business_id) then
      raise exception 'customer_not_found';
    end if;
    insert into public.customer_ledger (business_id, customer_id, order_id, kind, amount, note)
      values (p_business_id, p_customer_id, order_id, 'debit', udhaar_total,
              'Udhaar — Order #' || order_no);
  end if;

  -- KOT ticket for restaurant orders.
  if b.mode like 'restaurant%' then
    insert into public.kot_tickets (order_id) values (order_id);
  end if;

  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'order_placed',
      jsonb_build_object('order_id', order_id, 'total', total));

  return jsonb_build_object(
    'order_id', order_id, 'order_no', order_no,
    'subtotal', subtotal, 'discount', discount, 'tax', tax,
    'total', total, 'paid', paid,
    'status', case when paid >= total then 'paid' else 'open' end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. record_payment — Udhaar settle also needs a customer (same rule as
--    place_order): the ledger debit is written for the settled amount.
-- ---------------------------------------------------------------------------
create or replace function public.record_payment(
  p_order_id uuid, p_method text, p_amount numeric, p_reference text default null,
  p_customer_id uuid default null
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  o record;
  paid numeric;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not public.fn_is_owner(o.business_id) then
    raise exception 'Order not found in this business.';
  end if;
  if p_method not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
    raise exception 'invalid_payment_method';
  end if;
  if p_amount <= 0 then raise exception 'invalid_payment_amount'; end if;
  if p_method = 'udhaar' then
    if p_customer_id is null then
      raise exception 'udhaar_customer_required';
    end if;
    if not exists (select 1 from public.customers
                   where id = p_customer_id and business_id = o.business_id) then
      raise exception 'customer_not_found';
    end if;
  end if;
  insert into public.payments (order_id, method, amount, reference)
    values (p_order_id, p_method, p_amount, p_reference);
  if p_method = 'udhaar' then
    insert into public.customer_ledger (business_id, customer_id, order_id, kind, amount, note)
      values (o.business_id, p_customer_id, p_order_id, 'debit', p_amount,
              'Udhaar — Order #' || o.order_no);
  end if;
  select coalesce(sum(amount), 0) into paid from public.payments where order_id = p_order_id;
  if paid >= o.total then
    update public.orders set status = 'paid' where id = p_order_id;
  end if;
  return jsonb_build_object('paid_total', paid, 'order_total', o.total,
    'status', case when paid >= o.total then 'paid' else 'open' end);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. void_order — also reverses the Udhaar ledger entry for the order and
--    frees the table when no other open/paid order sits on it.
-- ---------------------------------------------------------------------------
create or replace function public.void_order(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  o record;
  li record;
  ing record;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not public.fn_is_owner(o.business_id) then
    raise exception 'Order not found in this business.';
  end if;
  if o.status = 'voided' then return false; end if;

  for li in select * from public.order_items where order_id = p_order_id loop
    update public.products set stock = stock + li.qty
      where id = li.product_id and track_stock;
    for ing in select * from public.recipes where product_id = li.product_id loop
      update public.products set stock = stock + ing.qty * li.qty
        where id = ing.ingredient_product_id and track_stock;
    end loop;
  end loop;
  -- A voided order never happened: reverse its Udhaar ledger entry too.
  delete from public.customer_ledger where order_id = p_order_id;
  update public.orders set status = 'voided' where id = p_order_id;
  -- Free the table when nothing else open/paid remains on it.
  if o.table_id is not null then
    update public.pos_tables set status = 'free', waiter_name = null
      where id = o.table_id
        and not exists (select 1 from public.orders
                        where table_id = o.table_id and status in ('open', 'paid')
                          and id <> p_order_id);
  end if;
  insert into public.activity_log (business_id, action, detail)
    values (o.business_id, 'order_voided', jsonb_build_object('order_id', p_order_id));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. pin_dashboard — voided orders must NOT count (the email dashboard
--    already excludes them; the PIN dashboard counted 11 orders / Rs
--    1,536.45 while the email dashboard showed 3 / Rs 531 for the same day).
-- ---------------------------------------------------------------------------
create or replace function public.pin_dashboard(p_pin_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_business_id uuid;
  b record;
begin
  select business_id into v_business_id from public.pin_sessions
    where token_hash = encode(digest(p_pin_token, 'sha256'), 'hex')
      and expires_at > now()
    limit 1;
  if v_business_id is null then raise exception 'pin_session_expired'; end if;
  select * into b from public.businesses where id = v_business_id;
  return jsonb_build_object(
    'business', jsonb_build_object('id', b.id, 'name', b.name, 'slug', b.slug, 'mode', b.mode),
    'today_sale', coalesce((
      select sum(total) from public.orders
      where business_id = v_business_id and created_at >= date_trunc('day', now())
        and status <> 'voided'
    ), 0),
    'orders_today', (
      select count(*) from public.orders
      where business_id = v_business_id and created_at >= date_trunc('day', now())
        and status <> 'voided'
    ),
    'low_stock', coalesce((
      select jsonb_agg(name) from (
        select name from public.products
        where business_id = v_business_id and stock <= low_stock_at
        order by name limit 5
      ) s
    ), '[]'::jsonb),
    'pending_orders', (
      select count(*) from public.orders
      where business_id = v_business_id and status = 'open'
    )
  );
end;
$$;

-- === DEMO RESTORE (idempotent) ===
-- The Pass 1 re-test (2026-12-01) left test data in Ali's Cafe. Restore the
-- demo to its pristine seed state. Guarded to the demo business id + the
-- exact test rows, so re-running is a no-op once clean.
do $$
declare
  v_cafe uuid := '11111111-1111-1111-1111-111111111111';
  v_school uuid := '22222222-2222-2222-2222-222222222222';
  v_ahmed uuid;
  o record;
  li record;
  ing record;
begin
  -- 1. Void open test orders #1 (Baaki 22.5) and #3 (Baaki 1.5) — and ANY
  --    other open/paid test order left behind — restoring stock exactly
  --    (items + recipe ingredients), reversing any ledger entry, deleting
  --    its test payments, freeing their tables. The seed has zero orders,
  --    so pristine means no open/paid order remains.
  for o in select * from public.orders
           where business_id = v_cafe and status in ('open', 'paid') loop
    for li in select * from public.order_items where order_id = o.id loop
      update public.products set stock = stock + li.qty
        where id = li.product_id and track_stock;
      for ing in select * from public.recipes where product_id = li.product_id loop
        update public.products set stock = stock + ing.qty * li.qty
          where id = ing.ingredient_product_id and track_stock;
      end loop;
    end loop;
    delete from public.customer_ledger where order_id = o.id;
    delete from public.payments where order_id = o.id;
    update public.orders set status = 'voided' where id = o.id;
  end loop;
  update public.pos_tables t set status = 'free', waiter_name = null
    where t.business_id = v_cafe
      and not exists (select 1 from public.orders ord
                      where ord.table_id = t.id and ord.status in ('open', 'paid'));

  -- 2. Delete test rows added by the Pass 1 test.
  delete from public.customer_ledger
    where customer_id in (select id from public.customers
                          where business_id = v_cafe and name = 'Test Ali');
  delete from public.customers where business_id = v_cafe and name = 'Test Ali';
  delete from public.products
    where business_id = v_cafe and name = 'Test Samosa'
      and not exists (select 1 from public.order_items where product_id = products.id);
  delete from public.staff where business_id = v_cafe and name = 'Test Chef';
  delete from public.deals where business_id = v_cafe and name = 'Test Deal 10%';
  -- Test admission submitted by the Pass 1 run (public form).
  delete from public.admissions
    where business_id = v_school and student_name like 'PASS1%';

  -- 3. Ahmed Raza udhaar back to the seed Rs 1,500: keep only the original
  --    seed debit, drop the Rs 500 test entry (and any other test rows).
  select id into v_ahmed from public.customers
    where business_id = v_cafe and name = 'Ahmed Raza';
  if v_ahmed is not null then
    delete from public.customer_ledger
      where customer_id = v_ahmed
        and not (kind = 'debit' and amount = 1500
                 and note = 'Udhaar — pending balance');
  end if;

  -- 4. Restore the business profile to the seed values (the test changed
  --    phone, address, NTN, receipt footer, invoice prefix, tax rate and
  --    the printer setting). School is untouched — the test never reached it.
  update public.businesses
    set phone = '03001234567',
        address = 'Main Bazaar, Faisalabad',
        ntn_strn = null,
        branding = '{"currency":"PKR","tax_rate":0.05}'::jsonb,
        settings = '{"features":{"billing":true,"kot":true,"tables":true,"inventory":true,"customers":true,"deals":true,"loyalty":true,"staff":true,"reports":true},"theme":"dark"}'::jsonb
    where id = v_cafe;

  -- 5. Explicit stock (belt & braces after the voids above).
  update public.products set stock = 24 where business_id = v_cafe and name = 'Zinger Burger';
  update public.products set stock = 100 where business_id = v_cafe and name = 'Naan';
end $$;
