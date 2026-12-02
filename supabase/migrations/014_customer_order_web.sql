-- ============================================================================
-- Migration 014 — Customer ordering web + manual JazzCash/Easypaisa
-- payment (2026-12-02).
--
-- FLOW (no online payment gateway anywhere):
--   1. Client enables JazzCash / Easypaisa in Settings and saves their own
--      account number + account title into business.settings.payments.
--   2. Customer opens the public ordering web #/order/<slug> (no login),
--      browses the menu, adds to cart, enters name + phone + delivery
--      address, picks JazzCash or Easypaisa.
--   3. place_customer_order() creates the order (type 'whatsapp', status
--      'open', payment pending) and returns {order_id, order_no, total}.
--   4. Confirmation screen shows the client's payment details + order
--      number; the customer pays in their own JazzCash/Easypaisa app.
--   5. "Payment Done — Send Screenshot" opens wa.me/<client WhatsApp>
--      with order no + amount + name prefilled; tapping it calls
--      mark_payment_proof_sent() (best-effort, never blocks the link).
--   6. The order shows in the Orders tab under the "Payment pending"
--      filter; the client clicks "Payment Received", which calls the
--      EXISTING record_payment RPC — the 014 version of record_payment
--      below flips orders.payment_received / payment_proof_status when
--      the order is fully paid, so no extra confirm RPC is needed.
--
-- DESIGN DECISIONS (documented, see task):
--   a. place_order REUSE — NOT possible. place_order (migration 013)
--      requires public.fn_is_owner(p_business_id), i.e. auth.uid() must
--      be the business owner; an anonymous customer can never satisfy
--      it, and place_customer_order must never accept a client-supplied
--      business id (it resolves the business from the public slug).
--      place_customer_order is therefore a STANDALONE implementation
--      that mirrors place_order's pricing rules exactly: server-side
--      prices from products, tax from branding->>'tax_rate' (default
--      0.05), stock check + decrement (incl. recipe ingredients), KOT
--      ticket for restaurant modes, activity_log row. Differences are
--      deliberate: NO deal discount (deals are an in-POS offer — the
--      customer web charges list price + tax only), NO payments rows at
--      order time (payment is manual, recorded later by the client),
--      NO table / waiter / udhaar / loyalty handling.
--   b. record_payment FLAG — the smallest correct option: record_payment
--      is CREATE OR REPLACE'd (same signature) with one addition: when
--      the paid sum reaches the order total AND the order has a
--      payment_method set (i.e. it is a customer-web order), it also
--      sets payment_received = true and payment_proof_status =
--      'received'. Partial payments do NOT flip the flag. In-POS orders
--      (payment_method IS NULL) are unaffected. No new RPC is created.
--   c. whatsapp_orders table is NOT written: place_order doesn't write
--      it either, and customer-web orders already surface under the
--      Orders tab "Online" filter via orders.type = 'whatsapp'.
--   d. Public data: get_public_order_site returns ONLY what a customer
--      needs — business id/name/slug/mode, logo (branding.logo_url),
--      phone, whatsapp, address, tax rate, currency, the ENABLED
--      payment methods with their account title + number (these are
--      MEANT to be public to paying customers), and the active product
--      list (with stock, so the web can show sold-out honestly — no cost
--      data). Disabled methods expose {enabled:false} with NO account
--      details. No owner id/email, no full settings/branding.
--   e. Grants for anon callers are wrapped in a DO block that checks
--      pg_roles first, so this file also applies in local PGlite
--      validation where the anon/authenticated roles do not exist.
--
-- All statements are idempotent (IF NOT EXISTS / CREATE OR REPLACE) and
-- never touch live data. Run AFTER 013 in the Supabase SQL Editor.
-- ============================================================================

-- (a) New order columns: customer details + manual-payment tracking. ------
alter table public.orders
  add column if not exists customer_name text,
  add column if not exists customer_phone text,
  add column if not exists delivery_address text,
  add column if not exists payment_method text
    check (payment_method in ('jazzcash', 'easypaisa')),
  add column if not exists payment_proof_status text not null default 'none'
    check (payment_proof_status in ('none', 'sent', 'received')),
  add column if not exists payment_received boolean not null default false;

-- (b) PUBLIC ORDER SITE — minimal public endpoint (no login). ---------------
create or replace function public.get_public_order_site(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  b record;
  pay jsonb;
  m text;
  cfg jsonb;
begin
  select * into b from public.businesses where slug = p_slug;
  if not found then raise exception 'business_not_found'; end if;

  -- Only ENABLED methods expose account title/number; a disabled method
  -- returns {enabled:false} and nothing else.
  pay := '{}'::jsonb;
  for m in select unnest(array['jazzcash', 'easypaisa']) loop
    cfg := coalesce(b.settings->'payments'->m, '{}'::jsonb);
    if coalesce((cfg->>'enabled')::boolean, false) then
      pay := pay || jsonb_build_object(m, jsonb_build_object(
        'enabled', true,
        'account_title', cfg->>'account_title',
        'account_number', cfg->>'account_number'
      ));
    else
      pay := pay || jsonb_build_object(m, jsonb_build_object('enabled', false));
    end if;
  end loop;

  return jsonb_build_object(
    'id', b.id,
    'name', b.name,
    'slug', b.slug,
    'mode', b.mode,
    'logo', b.branding->>'logo_url',
    'phone', b.phone,
    'whatsapp', coalesce(b.whatsapp, b.phone),
    'address', b.address,
    'tax_rate', coalesce((b.branding->>'tax_rate')::numeric, 0.05),
    'currency', coalesce(b.branding->>'currency', 'Rs'),
    'payments', pay,
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'price', p.price,
        'category', c.name, 'image', p.image_url,
        'stock', p.stock, 'track_stock', p.track_stock
      ) order by coalesce(c.sort_order, 0), c.name, p.name)
      from public.products p
      left join public.categories c on c.id = p.category_id
      where p.business_id = b.id and p.active
    ), '[]'::jsonb)
  );
end;
$$;

-- (c) PLACE CUSTOMER ORDER — anonymous-safe, server-priced. ---------------
create or replace function public.place_customer_order(
  p_slug text, p_items jsonb, p_customer_name text, p_customer_phone text,
  p_delivery_address text, p_payment_method text
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  acc jsonb;
  b record;
  cfg jsonb;
  it jsonb;
  prod record;
  qty numeric;
  subtotal numeric := 0;
  cost_total numeric := 0;
  tax_rate numeric := 0.05;
  tax numeric := 0;
  total numeric := 0;
  order_id uuid;
  order_no int;
  ing record;
  v_name text := nullif(btrim(coalesce(p_customer_name, '')), '');
  v_phone text := regexp_replace(coalesce(p_customer_phone, ''), '[^0-9+]', '', 'g');
  v_address text := nullif(btrim(coalesce(p_delivery_address, '')), '');
begin
  -- Business resolves from the public slug only — never from a client id.
  select * into b from public.businesses where slug = p_slug;
  if not found then raise exception 'business_not_found'; end if;

  acc := public.fn_check_access(b.id);
  if not (acc->>'allowed')::boolean then
    raise exception 'access_denied: %', acc->>'reason';
  end if;

  if p_payment_method not in ('jazzcash', 'easypaisa') then
    raise exception 'invalid_payment_method';
  end if;
  cfg := coalesce(b.settings->'payments'->p_payment_method, '{}'::jsonb);
  if not coalesce((cfg->>'enabled')::boolean, false) then
    raise exception 'payment_method_not_enabled';
  end if;
  if nullif(cfg->>'account_number', '') is null then
    raise exception 'payment_method_not_enabled';
  end if;

  if v_name is null or length(v_name) < 2 then raise exception 'invalid_customer_name'; end if;
  if length(regexp_replace(v_phone, '[^0-9]', '', 'g')) < 7 then raise exception 'invalid_customer_phone'; end if;
  if v_address is null or length(v_address) < 5 then raise exception 'invalid_delivery_address'; end if;

  if p_items is null or not jsonb_typeof(p_items) = 'array'
    or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid_items';
  end if;

  tax_rate := coalesce((b.branding->>'tax_rate')::numeric, 0.05);

  -- Price every line from OUR products table — client sends product_id +
  -- qty only; any client-sent price/total is ignored (there is no such arg).
  for it in select * from jsonb_array_elements(p_items) loop
    qty := (it->>'qty')::numeric;
    if qty < 1 or qty > 99 or qty <> trunc(qty) then raise exception 'invalid_qty'; end if;
    select * into prod from public.products
      where id = (it->>'product_id')::uuid and business_id = b.id and active;
    if not found then raise exception 'product_not_found'; end if;
    if prod.track_stock and prod.stock < qty then
      raise exception 'insufficient_stock: %', prod.name;
    end if;
    subtotal := subtotal + prod.price * qty;
    cost_total := cost_total + prod.cost * qty;
  end loop;

  tax := round(subtotal * tax_rate, 2);
  total := subtotal + tax;
  if total <= 0 then raise exception 'invalid_total'; end if;

  select coalesce(max(orders.order_no), 0) + 1 into order_no
  from public.orders where business_id = b.id;

  insert into public.orders
    (business_id, order_no, type, status,
     subtotal, discount, tax, total, cost_total,
     customer_name, customer_phone, delivery_address,
     payment_method, payment_proof_status, payment_received, created_by)
  values
    (b.id, order_no, 'whatsapp', 'open',
     subtotal, 0, tax, total, cost_total,
     v_name, v_phone, v_address,
     p_payment_method, 'none', false, null)
  returning id into order_id;

  for it in select * from jsonb_array_elements(p_items) loop
    qty := (it->>'qty')::numeric;
    select * into prod from public.products
      where id = (it->>'product_id')::uuid and business_id = b.id;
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

  -- KOT ticket for restaurant orders (same rule as place_order).
  if b.mode like 'restaurant%' then
    insert into public.kot_tickets (order_id) values (order_id);
  end if;

  insert into public.activity_log (business_id, action, detail)
    values (b.id, 'customer_order_placed',
      jsonb_build_object('order_id', order_id, 'order_no', order_no,
        'total', total, 'payment_method', p_payment_method));

  return jsonb_build_object(
    'order_id', order_id, 'order_no', order_no,
    'subtotal', subtotal, 'discount', 0, 'tax', tax,
    'total', total, 'paid', 0, 'status', 'open',
    'payment_method', p_payment_method
  );
end;
$$;

-- (d) MARK PAYMENT PROOF SENT — anon-safe, 'none' -> 'sent' only. ---------
create or replace function public.mark_payment_proof_sent(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  o record;
begin
  select * into o from public.orders where id = p_order_id;
  if not found then raise exception 'order_not_found'; end if;
  if o.payment_method is null then raise exception 'not_a_customer_order'; end if;
  if o.payment_received then
    return jsonb_build_object('ok', true, 'payment_proof_status', o.payment_proof_status);
  end if;
  update public.orders set payment_proof_status = 'sent'
    where id = p_order_id and payment_proof_status = 'none' and not payment_received;
  select payment_proof_status into o from public.orders where id = p_order_id;
  return jsonb_build_object('ok', true, 'payment_proof_status', o.payment_proof_status);
end;
$$;

-- (e) record_payment — SAME signature as the 013 version, plus one rule:
-- when a customer-web order (payment_method set) becomes fully paid, also
-- flip payment_received = true and payment_proof_status = 'received', so
-- the Orders tab "Payment pending" filter clears and no extra confirm RPC
-- is needed. In-POS orders (payment_method IS NULL) are unaffected, and
-- partial payments never flip the flag.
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
    -- 014: a fully-paid customer-web order is confirmed as received.
    if o.payment_method is not null then
      update public.orders
        set payment_received = true, payment_proof_status = 'received'
        where id = p_order_id;
    end if;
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

-- Anon callers may use the three public RPCs; the owner-only
-- record_payment keeps its existing grants (authenticated only).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.get_public_order_site(text) to anon;
    grant execute on function public.place_customer_order(text, jsonb, text, text, text, text) to anon;
    grant execute on function public.mark_payment_proof_sent(uuid) to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.get_public_order_site(text) to authenticated;
    grant execute on function public.place_customer_order(text, jsonb, text, text, text, text) to authenticated;
    grant execute on function public.mark_payment_proof_sent(uuid) to authenticated;
  end if;
end;
$$;
