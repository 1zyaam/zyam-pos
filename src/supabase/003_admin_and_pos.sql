-- ---------------------------------------------------------------------------
-- 003 — Admin panel + PIN dashboard + fee collection + KOT status (2026-12-01).
-- Same as supabase/migrations/003_admin_and_pos.sql — kept here for fresh deploys.
-- Admin list/detail/settings/subscription/activity (token-verified, Zyam only),
-- PIN session tokens for the bookmarkable #/pin/<slug> dashboard, school fee
-- collection, and KOT ticket status. Run this file in Supabase SQL Editor
-- for the live project. (Same SQL is also appended to schema.sql.)
-- ---------------------------------------------------------------------------

-- PIN sessions: only the SHA-256 hash of the token is stored (same pattern
-- as admin_sessions). No RLS policies — access only via SECURITY DEFINER
-- functions below. IF NOT EXISTS on purpose: this migration is also embedded
-- in schema.sql, so running it after a fresh-deploy schema must stay clean.
create table if not exists public.pin_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.pin_sessions enable row level security;

-- OWNER QUICK-PIN LOGIN — same as 002, plus a PIN session token on success
-- (8-hour expiry) so the PIN dashboard opens without re-typing the PIN.
-- All 002 behaviour/returns are unchanged.
create or replace function public.business_pin_login(p_slug text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  b record;
  s record;
  token text;
begin
  select * into b from public.businesses where slug = p_slug limit 1;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_business'); end if;
  if public.fn_is_locked('pin', b.id::text) then raise exception 'pin_locked'; end if;
  select * into s from public.staff
    where business_id = b.id and role = 'owner' and active and pin_hash is not null
    limit 1;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_pin'); end if;
  if s.pin_hash = crypt(p_pin, s.pin_hash) then
    perform public.fn_record_attempt('pin', b.id::text, true);
    token := encode(gen_random_bytes(32), 'hex');
    insert into public.pin_sessions (business_id, token_hash, expires_at)
      values (b.id, encode(digest(token, 'sha256'), 'hex'), now() + interval '8 hours');
    return jsonb_build_object('ok', true, 'business_id', b.id, 'name', b.name, 'mode', b.mode, 'slug', b.slug, 'token', token);
  end if;
  perform public.fn_record_attempt('pin', b.id::text, false);
  return jsonb_build_object('ok', false, 'reason', 'wrong_pin');
end;
$$;

-- PIN DASHBOARD — KPIs for the bookmarkable PIN login (token-verified).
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
    ), 0),
    'orders_today', (
      select count(*) from public.orders
      where business_id = v_business_id and created_at >= date_trunc('day', now())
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

-- ADMIN: list every business with counts (token re-verified server-side).
-- email = the owner's Supabase Auth email (auth.users where id = owner_id);
-- null when the business has no linked owner yet (demo seed).
create or replace function public.admin_list_businesses(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  result jsonb;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'name', b.name, 'mode', b.mode,
    'email', u.email, 'phone', b.phone, 'status', b.status,
    'trial_ends_at', b.trial_ends_at, 'subscription_ends_at', b.subscription_ends_at,
    'created_at', b.created_at, 'is_demo', b.is_demo,
    'orders_count', (select count(*) from public.orders o where o.business_id = b.id),
    'products_count', (select count(*) from public.products p where p.business_id = b.id),
    'customers_count', (select count(*) from public.customers c where c.business_id = b.id),
    'staff_count', (select count(*) from public.staff s where s.business_id = b.id)
  ) order by b.created_at desc), '[]'::jsonb)
  into result
  from public.businesses b
  left join auth.users u on u.id = b.owner_id;
  return result;
end;
$$;

-- ADMIN: one business in full, with counts + last 20 activity rows.
create or replace function public.admin_business_detail(p_token text, p_business_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  b record;
  owner_email text;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  select * into b from public.businesses where id = p_business_id;
  if not found then raise exception 'business_not_found'; end if;
  select email into owner_email from auth.users where id = b.owner_id;
  return jsonb_build_object(
    'business', jsonb_build_object(
      'id', b.id, 'slug', b.slug, 'name', b.name, 'mode', b.mode,
      'email', owner_email, 'phone', b.phone, 'whatsapp', b.whatsapp,
      'address', b.address, 'status', b.status,
      'trial_ends_at', b.trial_ends_at, 'subscription_ends_at', b.subscription_ends_at,
      'branding', b.branding, 'settings', b.settings,
      'created_at', b.created_at, 'is_demo', b.is_demo
    ),
    'counts', jsonb_build_object(
      'orders', (select count(*) from public.orders where business_id = p_business_id),
      'products', (select count(*) from public.products where business_id = p_business_id),
      'customers', (select count(*) from public.customers where business_id = p_business_id),
      'staff', (select count(*) from public.staff where business_id = p_business_id),
      'students', (select count(*) from public.students where business_id = p_business_id)
    ),
    'recent_activity', coalesce((
      select jsonb_agg(jsonb_build_object(
        'action', a.action, 'detail', a.detail, 'created_at', a.created_at
      ) order by a.created_at desc)
      from (select * from public.activity_log
        where business_id = p_business_id order by created_at desc limit 20) a
    ), '[]'::jsonb)
  );
end;
$$;

-- ADMIN: update a business's settings JSON. Deep-merge: top-level keys from
-- p_settings replace, but a 'features' object merges with the existing one
-- instead of wiping it.
create or replace function public.admin_update_business_settings(
  p_token text, p_business_id uuid, p_settings jsonb
) returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  b record;
  merged jsonb;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'invalid_settings';
  end if;
  select * into b from public.businesses where id = p_business_id;
  if not found then raise exception 'business_not_found'; end if;
  merged := coalesce(b.settings, '{}'::jsonb) || p_settings;
  if (p_settings ? 'features') and jsonb_typeof(p_settings->'features') = 'object' then
    merged := jsonb_set(merged, '{features}',
      case when jsonb_typeof(coalesce(b.settings, '{}'::jsonb)->'features') = 'object'
        then (b.settings->'features') || (p_settings->'features')
        else (p_settings->'features') end);
  end if;
  update public.businesses set settings = merged where id = p_business_id;
  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'admin_settings_change',
      jsonb_build_object('admin_id', admin_id, 'settings', p_settings));
  return true;
end;
$$;

-- ADMIN: set a client's subscription end date, and optionally its status.
create or replace function public.admin_set_subscription(
  p_token text, p_business_id uuid, p_subscription_ends_at timestamptz, p_status text default null
) returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  if p_status is not null and p_status not in ('trial','active','frozen','suspended') then
    raise exception 'invalid_status';
  end if;
  if not exists (select 1 from public.businesses where id = p_business_id) then
    raise exception 'business_not_found';
  end if;
  update public.businesses set
    subscription_ends_at = p_subscription_ends_at,
    status = coalesce(p_status, status)
  where id = p_business_id;
  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'admin_subscription_change',
      jsonb_build_object('admin_id', admin_id,
        'subscription_ends_at', p_subscription_ends_at, 'status', p_status));
  return true;
end;
$$;

-- ADMIN: activity log across businesses (or one business), newest first.
create or replace function public.admin_list_activity(
  p_token text, p_business_id uuid default null, p_limit int default 50
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  result jsonb;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'business_id', a.business_id, 'business_name', b.name,
    'action', a.action, 'detail', a.detail, 'created_at', a.created_at
  ) order by a.created_at desc), '[]'::jsonb)
  into result
  from (
    select * from public.activity_log
    where (p_business_id is null or business_id = p_business_id)
    order by created_at desc limit v_limit
  ) a
  join public.businesses b on b.id = a.business_id;
  return result;
end;
$$;

-- RECORD FEE COLLECTION — owner only; voucher flips to 'paid' at zero balance.
-- p_head is a fee-head NAME within the business (may match nothing -> null).
create or replace function public.record_fee_collection(
  p_business_id uuid, p_voucher_id uuid, p_amount numeric, p_method text, p_head text default null
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v record;
  v_head_id uuid;
  v_paid numeric;
  v_balance numeric;
  v_status text;
begin
  if not public.fn_is_owner(p_business_id) then
    raise exception 'business_not_found';
  end if;
  select * into v from public.fee_vouchers
    where id = p_voucher_id and business_id = p_business_id;
  if not found then raise exception 'voucher_not_found'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > v.balance then
    raise exception 'invalid_amount';
  end if;
  if p_method not in ('cash','card','easypaisa','jazzcash','raast') then
    raise exception 'invalid_payment_method';
  end if;
  if p_head is not null then
    select id into v_head_id from public.fee_heads
      where business_id = p_business_id and name = p_head limit 1;
  end if;
  insert into public.fee_collections (voucher_id, head_id, amount, method, collected_at)
    values (p_voucher_id, v_head_id, p_amount, p_method, now());
  update public.fee_vouchers set
    paid = paid + p_amount,
    balance = balance - p_amount,
    status = case when balance - p_amount = 0 then 'paid' else 'partial' end
  where id = p_voucher_id
  returning paid, balance, status into v_paid, v_balance, v_status;
  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'fee_collected',
      jsonb_build_object('voucher_id', p_voucher_id, 'amount', p_amount, 'method', p_method));
  return jsonb_build_object('ok', true, 'voucher_id', p_voucher_id,
    'paid', v_paid, 'balance', v_balance, 'status', v_status);
end;
$$;

-- SET KOT STATUS — owner only; ticket -> order -> business.
create or replace function public.set_kot_status(p_ticket_id uuid, p_status text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  v_business_id uuid;
begin
  if p_status not in ('new','preparing','ready','served') then
    raise exception 'invalid_status';
  end if;
  select o.business_id into v_business_id
  from public.kot_tickets k
  join public.orders o on o.id = k.order_id
  where k.id = p_ticket_id;
  if not found or not public.fn_is_owner(v_business_id) then
    raise exception 'business_not_found';
  end if;
  update public.kot_tickets set status = p_status, updated_at = now()
    where id = p_ticket_id;
  return true;
end;
$$;
