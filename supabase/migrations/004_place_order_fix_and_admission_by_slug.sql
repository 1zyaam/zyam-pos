-- ============================================================================
-- 004 — place_order ambiguous-column fix + public admission by slug
-- (2026-12-01). Run in Supabase SQL Editor AFTER migration 003.
-- ----------------------------------------------------------------------------
-- 1. place_order FIX: the original function declared a variable `order_no`
--    and then ran `select coalesce(max(order_no),0)+1 into order_no ...` —
--    PL/pgSQL raises error 42702 "column reference order_no is ambiguous" on
--    EVERY call, so NO order could ever be placed live. This CREATE OR REPLACE
--    is byte-identical to the schema.sql version except the aggregate is
--    qualified: max(orders.order_no). No behaviour change — it now does what
--    the code clearly intended. (The same one-line fix is also applied in
--    schema.sql so fresh deploys get it.)
-- 2. submit_admission_by_slug: anonymous visitors cannot read the businesses
--    table (RLS: owner select only), so the public admission form
--    (#/apply/<slug>) cannot resolve a slug to a business id. This function
--    resolves the slug server-side and performs the same insert as
--    submit_admission (school/academy only, same validation).
-- ============================================================================

create or replace function public.place_order(
  p_business_id uuid, p_branch_id uuid, p_type text, p_table_id uuid,
  p_items jsonb, p_payments jsonb, p_waiter text default null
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
  ing record;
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

  -- Payments: whitelist only; paid status derives from these rows.
  for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
      raise exception 'invalid_payment_method';
    end if;
    if (pay->>'amount')::numeric <= 0 then raise exception 'invalid_payment_amount'; end if;
    insert into public.payments (order_id, method, amount, reference)
      values (order_id, pay->>'method', (pay->>'amount')::numeric, pay->>'reference');
    paid := paid + (pay->>'amount')::numeric;
  end loop;
  if paid >= total then
    update public.orders set status = 'paid' where id = order_id;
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

-- PUBLIC ONLINE ADMISSION BY SLUG — same insert as submit_admission, but
-- resolves the school from its public slug server-side (anon visitors cannot
-- read the businesses table, so the form cannot pass a business id itself).
create or replace function public.submit_admission_by_slug(
  p_slug text, p_student_name text, p_father_name text, p_class text,
  p_phone text, p_email text, p_address text
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  b record;
  id uuid;
begin
  select * into b from public.businesses
    where slug = p_slug and mode in ('school','academy');
  if not found then raise exception 'school_not_found'; end if;
  if length(trim(coalesce(p_student_name, ''))) < 2 then
    raise exception 'invalid_name';
  end if;
  if p_class is null or length(trim(p_class)) = 0 then
    raise exception 'invalid_class';
  end if;
  insert into public.admissions
    (business_id, student_name, father_name, class, phone, email, address)
    values (b.id, p_student_name, p_father_name, p_class, p_phone, p_email, p_address)
    returning admissions.id into id;
  return jsonb_build_object('ok', true, 'admission_id', id);
end;
$$;
