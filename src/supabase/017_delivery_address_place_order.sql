-- ============================================================================
-- Migration 017 — Delivery address on in-POS orders (2026-12-07).
-- Finding: orders.delivery_address ALREADY exists (migration 014 added the
-- column for the customer web), and Billing already collects an address for
-- delivery orders — but place_order never accepted or stored it, so a
-- delivery address typed in the register was lost in real mode (it only
-- survived on the client-side receipt object). This migration re-applies
-- place_order (verbatim from 013 — the latest version, WITH its Points
-- verify/deduct + payments.customer_id logic — plus one parameter):
--   p_delivery_address text DEFAULT NULL — appended last with a default, so
--   every existing caller keeps working unchanged. The value is trimmed
--   and stored in orders.delivery_address; the RPC also returns it as
--   'delivery_address' in its jsonb result. The customer-web flow
--   (place_customer_order, 014) is untouched.
-- The old 10-arg overload is dropped first (same 013 note: CREATE OR
-- REPLACE cannot replace a different signature, or a call goes ambiguous
-- with 42725). All statements are idempotent — safe to re-run.
-- The same change is applied to schema.sql so fresh deploys match.
-- Frontend (same change): Billing send-to-kitchen + checkout and
-- data.js placeOrder() now pass p_delivery_address; rpc.placeOrder()
-- retries once WITHOUT it if the server still runs the old signature
-- (PGRST202), so the app keeps working until this migration lands.
-- Run in the Supabase SQL Editor (direct Postgres from the VM is blocked
-- by the egress proxy; no supabase CLI / psql on this VM).
-- ============================================================================

drop function if exists public.place_order(uuid, uuid, text, uuid, jsonb, jsonb, text, uuid, boolean, text);
create or replace function public.place_order(
  p_business_id uuid, p_branch_id uuid, p_type text, p_table_id uuid,
  p_items jsonb, p_payments jsonb, p_waiter text default null,
  p_customer_id uuid default null, p_pay_full boolean default false,
  p_delivery_boy text default null,
  p_delivery_address text default null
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
  -- 013: delivery boy name, stored in orders.rider_name (column predates 013).
  v_rider text := nullif(btrim(coalesce(p_delivery_boy, '')), '');
  -- 017: delivery address, stored in orders.delivery_address (column from 014).
  v_address text := nullif(btrim(coalesce(p_delivery_address, '')), '');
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

  select coalesce(max(orders.order_no), 0) + 1 into order_no
  from public.orders where business_id = p_business_id;

  insert into public.orders
    (business_id, branch_id, table_id, order_no, type, status,
     subtotal, discount, deal_id, tax, total, cost_total, waiter_name, rider_name, delivery_address, created_by)
  values
    (p_business_id, p_branch_id, p_table_id, order_no, p_type, 'open',
     subtotal, discount, (deal->>'deal_id')::uuid, tax, total, cost_total,
     p_waiter, v_rider, v_address, auth.uid())
  returning id into order_id;

  for it in select * from jsonb_array_elements(p_items) loop
    qty := (it->>'qty')::numeric;
    select * into prod from public.products
      where id = (it->>'product_id')::uuid and business_id = p_business_id;
    insert into public.order_items (order_id, product_id, qty, price, cost, line_total)
      values (order_id, prod.id, qty, prod.price, prod.cost, prod.price * qty);
    if prod.track_stock then
      update public.products set stock = stock - qty where id = prod.id;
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
  -- and the server records it at the SERVER total.
  if p_pay_full then
    if jsonb_array_length(coalesce(p_payments, '[]'::jsonb)) < 1 then
      raise exception 'invalid_payment_amount';
    end if;
    pay := p_payments->0;
    if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
      raise exception 'invalid_payment_method';
    end if;
    -- 011: Points pay from a real balance — verify + deduct first.
    if (pay->>'method') = 'points' then
      perform public.fn_deduct_loyalty_points(p_business_id, p_customer_id, total);
    end if;
    insert into public.payments (order_id, method, amount, reference, customer_id)
      values (order_id, pay->>'method', total, pay->>'reference',
              case when (pay->>'method') in ('udhaar', 'points') then p_customer_id end);
    paid := total;
    if (pay->>'method') = 'udhaar' then udhaar_total := total; end if;
  else
    for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
      if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
        raise exception 'invalid_payment_method';
      end if;
      if (pay->>'amount')::numeric <= 0 then raise exception 'invalid_payment_amount'; end if;
      pay_amount := (pay->>'amount')::numeric;
      -- 011: Points pay from a real balance — verify + deduct first.
      if (pay->>'method') = 'points' then
        perform public.fn_deduct_loyalty_points(p_business_id, p_customer_id, pay_amount);
      end if;
      insert into public.payments (order_id, method, amount, reference, customer_id)
        values (order_id, pay->>'method', pay_amount, pay->>'reference',
                case when (pay->>'method') in ('udhaar', 'points') then p_customer_id end);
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
    'total', total, 'paid', paid, 'rider_name', v_rider,
    'delivery_address', v_address,
    'status', case when paid >= total then 'paid' else 'open' end
  );
end;
$$;
