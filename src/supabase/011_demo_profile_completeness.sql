-- ============================================================================
-- 011 — Rebuild fixes (2026-12-02). Full audit (load path + money path +
-- school/public/admin) after Zyam's "poora system perfect karo" order.
--
-- (a) DEMO PROFILE COMPLETENESS — smoke Test 4 was only partial: the
--     receipt renders the business name + phone but NTN + footer were
--     missing, because the demo seed never set them. Billing.jsx renders
--     business.ntn_strn and branding->>'receipt_footer' / 'invoice_prefix'
--     only when present. Fills demo values for the two demo businesses
--     ONLY (slug + is_demo guard); no other business is touched.
--     seed.sql is updated to match so fresh deploys agree.
-- (b) DEMO TRIAL TIME-BOMB — fn_business_defaults forces trial_ends_at =
--     now() + 7 days on EVERY insert, so the demo businesses seeded
--     2026-12-01 would go trial_expired ~2026-12-08 and demo logins would
--     stop working. The trigger is NOT changed (it is the guard that stops
--     a client setting their own status/trial on insert); instead the two
--     demo businesses get a 1-year trial by UPDATE (insert trigger does
--     not fire on UPDATE). seed.sql carries the same UPDATE.
-- (c) LOYALTY POINTS — place_order/record_payment accepted 'points'
--     payments with NO balance check: points paid from nothing. Now
--     server-side verify + deduct (schema rule: Rs 100 spent = 1 point;
--     1 point = Rs 1; a payment of Rs X needs ceil(X) points) and void
--     refunds them. payments gains a nullable customer_id so void can
--     find whose points to refund. Earning is NOT implemented here: no
--     order flow attaches a customer to a real-money payment yet
--     (Billing shows the customer select only for Udhaar), so there is
--     nothing honest to credit from. Deliberate gap — see PLAN.md.
-- (d) VOID COMPLETENESS — void_order now also deletes the order's
--     payments + KOT tickets ("a voided order never happened", same
--     philosophy as the ledger reversal in 007) and record_payment frees
--     the table when the bill is fully paid and no other open/paid order
--     remains on it.
-- (e) STUDENT reg_no — add-student created reg_no-less rows (no default,
--     no trigger). fn_student_reg_no auto-assigns BFS-### per business
--     when the form leaves it blank. Count-based; a delete could reuse a
--     number at demo scale — acceptable, noted here.
-- (f) admin_set_business_access — add the existence check its siblings
--     have: updating a missing business returned true and then failed
--     confusingly on the activity_log FK.
-- (g) admin_stats — recent_payments + method_breakdown joined payments
--     with NO status filter, so a voided order's payment still showed as
--     recent revenue even though totals/revenue_months are paid-only.
--     Now both exclude voided orders (void also deletes the payment rows,
--     so this is defence in depth for any row that survives).
-- All statements are idempotent (CREATE OR REPLACE / IF NOT EXISTS /
-- guarded DML) — safe to re-run. The same DDL is appended to schema.sql
-- for fresh deploys.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. payments.customer_id — nullable, who paid (udhaar/points). Needed so
--    void_order can refund points to the right customer.
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists customer_id uuid references public.customers (id) on delete set null;

-- ---------------------------------------------------------------------------
-- 2. Loyalty helpers — verify + deduct / credit back.
--    Rule (from the loyalty_points table comment): Rs 100 spent = 1 point;
--    1 point = Rs 1, so a payment of Rs X needs ceil(X) whole points.
-- ---------------------------------------------------------------------------
create or replace function public.fn_deduct_loyalty_points(
  p_business_id uuid, p_customer_id uuid, p_amount numeric
) returns int language plpgsql security definer set search_path = public, extensions as $$
declare
  v_points int;
  v_need int;
begin
  if p_customer_id is null then
    raise exception 'points_customer_required';
  end if;
  if not exists (select 1 from public.customers
                 where id = p_customer_id and business_id = p_business_id) then
    raise exception 'customer_not_found';
  end if;
  v_need := ceil(p_amount)::int;
  if v_need <= 0 then return 0; end if;
  select points into v_points from public.loyalty_points
    where business_id = p_business_id and customer_id = p_customer_id;
  if coalesce(v_points, 0) < v_need then
    raise exception 'insufficient_points: %', v_need;
  end if;
  insert into public.loyalty_points (business_id, customer_id, points)
    values (p_business_id, p_customer_id, coalesce(v_points, 0) - v_need)
    on conflict (business_id, customer_id) do update
      set points = excluded.points, updated_at = now();
  return v_need;
end;
$$;

create or replace function public.fn_credit_loyalty_points(
  p_business_id uuid, p_customer_id uuid, p_points int
) returns int language plpgsql security definer set search_path = public, extensions as $$
declare
  v_new int;
begin
  if p_customer_id is null or p_points is null or p_points <= 0 then return 0; end if;
  insert into public.loyalty_points (business_id, customer_id, points)
    values (p_business_id, p_customer_id, p_points)
    on conflict (business_id, customer_id) do update
      set points = public.loyalty_points.points + excluded.points, updated_at = now()
    returning public.loyalty_points.points into v_new;
  if v_new is null then
    select points into v_new from public.loyalty_points
      where business_id = p_business_id and customer_id = p_customer_id;
  end if;
  return coalesce(v_new, 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. place_order — 007 version + Points verify/deduct.
--    (Same body as 007; only the two payment branches change: a 'points'
--    payment deducts ceil(amount) points from the customer's balance
--    BEFORE the payment row is written, and the payment row records the
--    customer_id for udhaar/points so void can reverse it.)
-- ---------------------------------------------------------------------------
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
    'total', total, 'paid', paid,
    'status', case when paid >= total then 'paid' else 'open' end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. record_payment — 007 version + Points verify/deduct + free the table
--    on full payment (when no other open/paid order remains on it).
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
  -- 011: Points pay from a real balance — verify + deduct first.
  if p_method = 'points' then
    perform public.fn_deduct_loyalty_points(o.business_id, p_customer_id, p_amount);
  end if;
  insert into public.payments (order_id, method, amount, reference, customer_id)
    values (p_order_id, p_method, p_amount, p_reference,
            case when p_method in ('udhaar', 'points') then p_customer_id end);
  if p_method = 'udhaar' then
    insert into public.customer_ledger (business_id, customer_id, order_id, kind, amount, note)
      values (o.business_id, p_customer_id, p_order_id, 'debit', p_amount,
              'Udhaar — Order #' || o.order_no);
  end if;
  select coalesce(sum(amount), 0) into paid from public.payments where order_id = p_order_id;
  if paid >= o.total then
    update public.orders set status = 'paid' where id = p_order_id;
    -- 011: the table turns over once the bill is fully paid.
    if o.table_id is not null then
      update public.pos_tables set status = 'free', waiter_name = null
        where id = o.table_id
          and not exists (select 1 from public.orders
                          where table_id = o.table_id and status in ('open', 'paid')
                            and id <> p_order_id);
    end if;
  end if;
  return jsonb_build_object('paid_total', paid, 'order_total', o.total,
    'status', case when paid >= o.total then 'paid' else 'open' end);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. void_order — 007 version + refund Points + delete the order's
--    payments + KOT tickets (a voided order never happened).
-- ---------------------------------------------------------------------------
create or replace function public.void_order(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  o record;
  li record;
  ing record;
  pay record;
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
  -- A voided order never happened: reverse its Udhaar ledger entry, refund
  -- any Points spent on it, and delete its payments + KOT tickets.
  delete from public.customer_ledger where order_id = p_order_id;
  for pay in select * from public.payments
             where order_id = p_order_id and method = 'points' and customer_id is not null loop
    perform public.fn_credit_loyalty_points(o.business_id, pay.customer_id, ceil(pay.amount)::int);
  end loop;
  delete from public.payments where order_id = p_order_id;
  delete from public.kot_tickets where order_id = p_order_id;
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
-- 6. Student reg_no — auto-assign BFS-### per business when the add form
--    leaves it blank (the UI now also has a reg_no field for explicit
--    values). Count-based; a delete could reuse a number at demo scale.
-- ---------------------------------------------------------------------------
create or replace function public.fn_student_reg_no() returns trigger language plpgsql as $$
declare
  v_n int;
begin
  if new.reg_no is null or new.reg_no = '' then
    select count(*) + 1 into v_n from public.students where business_id = new.business_id;
    new.reg_no := 'BFS-' || lpad(v_n::text, 3, '0');
  end if;
  return new;
end;
$$;
drop trigger if exists trg_student_reg_no on public.students;
create trigger trg_student_reg_no before insert on public.students
  for each row execute function public.fn_student_reg_no();

-- ---------------------------------------------------------------------------
-- 7. admin_set_business_access — same as schema.sql + the existence check
--    its sibling functions have (a missing business returned true and then
--    failed confusingly on the activity_log FK).
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_business_access(
  p_token text, p_business_id uuid, p_status text
) returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  if p_status not in ('trial','active','frozen','suspended') then
    raise exception 'invalid_status';
  end if;
  if not exists (select 1 from public.businesses where id = p_business_id) then
    raise exception 'business_not_found';
  end if;
  update public.businesses set status = p_status where id = p_business_id;
  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'admin_access_change',
      jsonb_build_object('status', p_status, 'admin_id', admin_id));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Demo profile completeness + demo trial extension (live data only).
--    Demo values only (slug + is_demo guard); no other business touched.
--    The || merge keeps the existing tax_rate / currency in branding.
-- ---------------------------------------------------------------------------
update public.businesses
set ntn_strn = '1234567-8',
    branding = coalesce(branding, '{}'::jsonb)
      || '{"receipt_footer": "Shukriya — phir tashreef layein!", "invoice_prefix": "INV-"}'::jsonb
where slug = 'alis-cafe' and is_demo = true;

update public.businesses
set ntn_strn = '7654321-0',
    branding = coalesce(branding, '{}'::jsonb)
      || '{"receipt_footer": "Shukriya — Bright Future School", "invoice_prefix": "BFS-"}'::jsonb
where slug = 'bright-future-school' and is_demo = true;

-- Demo trials: 1 year from now, so the demo logins never hit the 7-day
-- trial expiry (fn_business_defaults only fires on INSERT).
update public.businesses
set trial_ends_at = now() + interval '1 year'
where slug in ('alis-cafe', 'bright-future-school') and is_demo = true;

-- ---------------------------------------------------------------------------
-- 9. admin_stats — 005 version + voided exclusion in recent_payments and
--    method_breakdown (see (g) above). Everything else is verbatim 005.
-- ---------------------------------------------------------------------------
create or replace function public.admin_stats(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions, vault as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  v_auth_configured boolean := false;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  begin
    select exists (
      select 1 from vault.decrypted_secrets
      where name = 'supabase_service_role_key'
    ) into v_auth_configured;
  exception when others then
    v_auth_configured := false;
  end;
  return jsonb_build_object(
    'totals', jsonb_build_object(
      'total_clients', (select count(*) from public.businesses),
      'trial', (select count(*) from public.businesses where status = 'trial'),
      'active', (select count(*) from public.businesses where status = 'active'),
      'frozen', (select count(*) from public.businesses where status in ('frozen', 'suspended')),
      'online_now', (select count(*) from public.businesses
        where last_seen_at is not null and last_seen_at > now() - interval '2 minutes'),
      'total_orders', (select count(*) from public.orders),
      'total_revenue', coalesce((select sum(total) from public.orders where status = 'paid'), 0),
      'revenue_this_month', coalesce((select sum(total) from public.orders
        where status = 'paid' and created_at >= date_trunc('month', now())), 0),
      'new_clients_30d', (select count(*) from public.businesses
        where created_at >= now() - interval '30 days')
    ),
    'revenue_months', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', to_char(months.m, 'Mon'), 'label', to_char(months.m, 'Mon YYYY'),
        'revenue', coalesce(o.sum_total, 0), 'orders', coalesce(o.cnt, 0)
      ) order by months.m)
      from (
        select date_trunc('month', now()) - interval '5 months'
          + (n || ' months')::interval as m
        from generate_series(0, 5) n
      ) months
      left join (
        select date_trunc('month', created_at) as m, sum(total) as sum_total, count(*) as cnt
        from public.orders where status = 'paid' group by 1
      ) o on o.m = months.m
    ), '[]'::jsonb),
    'recent_payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'business_name', x.business_name, 'order_no', x.order_no,
        'method', x.method, 'amount', x.amount, 'created_at', x.recorded_at
      ) order by x.recorded_at desc)
      from (
        select b.name as business_name, o.order_no, p.method, p.amount, p.recorded_at
        from public.payments p
        join public.orders o on o.id = p.order_id
        join public.businesses b on b.id = o.business_id
        where o.status <> 'voided'
        order by p.recorded_at desc limit 10
      ) x
    ), '[]'::jsonb),
    'method_breakdown', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'total', total) order by total desc)
      from (
        select p.method, sum(p.amount) as total
        from public.payments p
        join public.orders o on o.id = p.order_id
        where o.status <> 'voided'
        group by p.method
      ) m
    ), '[]'::jsonb),
    'trial_ending', coalesce((
      select jsonb_agg(jsonb_build_object(
        'business_name', name, 'slug', slug, 'trial_ends_at', trial_ends_at,
        'last_seen_at', last_seen_at
      ) order by trial_ends_at asc)
      from (
        select name, slug, trial_ends_at, last_seen_at from public.businesses
        where status = 'trial' and trial_ends_at is not null
          and trial_ends_at >= now() and trial_ends_at <= now() + interval '14 days'
        order by trial_ends_at asc limit 5
      ) t
    ), '[]'::jsonb),
    'revenue_by_business', coalesce((
      select jsonb_agg(jsonb_build_object(
        'business_name', x.name, 'mode', x.mode, 'total', x.total,
        'orders', x.orders, 'last_seen_at', x.last_seen_at
      ) order by x.total desc)
      from (
        select b.name, b.mode, b.last_seen_at,
          coalesce(sum(o.total), 0) as total, count(o.id) as orders
        from public.businesses b
        left join public.orders o on o.business_id = b.id and o.status = 'paid'
        group by b.id, b.name, b.mode, b.last_seen_at
        order by total desc limit 8
      ) x
    ), '[]'::jsonb),
    'auth_admin_configured', v_auth_configured
  );
end;
$$;
