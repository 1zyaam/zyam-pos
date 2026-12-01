-- ---------------------------------------------------------------------------
-- 005 — Admin stats + live presence + admin-set client password/PIN +
-- login-as-client (2026-12-01).
-- Run this file in Supabase SQL Editor for the live project (after 003/004).
-- Same SQL is also appended to schema.sql for fresh deploys.
--
-- LIVE PRESENCE: businesses.last_seen_at is touched by business_heartbeat(),
-- called every 60s by the POS app (useBusiness hook) while a business
-- session is open. Admin treats last_seen within 2 minutes as Online.
--
-- AUTH ADMIN (password set + magic link): these two RPCs call the Supabase
-- Auth Admin API via pg_net with the SERVICE_ROLE key. The key lives ONLY
-- in Supabase Vault (secret name 'supabase_service_role_key') — it is NEVER
-- in this repo, never in frontend code, never in a migration file. Before
-- those two RPCs work, run once in the SQL Editor (do NOT commit this):
--   select vault.create_secret('<SERVICE_ROLE_KEY>', 'supabase_service_role_key');
-- Until the secret exists both RPCs raise 'service_key_not_configured'.
-- Existing passwords/PINs are bcrypt hashes and can NEVER be displayed:
-- admin SETS a new value (shown once) — it never reads the old one.
-- ---------------------------------------------------------------------------

-- Presence column (fresh deploys: also in the businesses table in schema.sql).
alter table public.businesses
  add column if not exists last_seen_at timestamptz;

-- Extensions for the Auth Admin calls. Guarded DO blocks: on Supabase they
-- enable pg_net + Vault when missing; in local PGlite validation (which has
-- neither) they are skipped silently and the harness stubs take over.
do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net not available here — skipping (local validation)';
end $$;
do $$
begin
  create extension if not exists "supabase_vault" with schema vault;
exception when others then
  raise notice 'supabase_vault not available here — skipping (local validation)';
end $$;

-- ---------------------------------------------------------------------------
-- HEARTBEAT — POS app calls this every 60s while a business session is open.
-- Accepts EITHER an Auth owner session (auth.uid() owns the business) OR a
-- valid Quick-PIN session token for that business. One tiny UPDATE, no
-- payload; throttled to at most one write per 30 seconds per business.
-- Returns false (never raises) when the caller cannot prove ownership.
-- ---------------------------------------------------------------------------
create or replace function public.business_heartbeat(
  p_business_id uuid, p_pin_token text default null
) returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  v_ok boolean := false;
begin
  if p_business_id is null then return false; end if;
  if exists (
    select 1 from public.businesses
    where id = p_business_id and owner_id = auth.uid()
  ) then
    v_ok := true;
  elsif p_pin_token is not null and p_pin_token <> '' then
    if exists (
      select 1 from public.pin_sessions
      where business_id = p_business_id
        and token_hash = encode(digest(p_pin_token, 'sha256'), 'hex')
        and expires_at > now()
    ) then
      v_ok := true;
    end if;
  end if;
  if not v_ok then return false; end if;
  update public.businesses set last_seen_at = now()
    where id = p_business_id
      and (last_seen_at is null or last_seen_at < now() - interval '30 seconds');
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- ADMIN: list every business — 005 adds last_seen_at (presence) to the 003
-- version. (Same replacement is applied to schema.sql's embedded copy.)
-- ---------------------------------------------------------------------------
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
    'last_seen_at', b.last_seen_at,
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

-- ---------------------------------------------------------------------------
-- ADMIN: one business in full — 005 adds last_seen_at to the 003 version.
-- ---------------------------------------------------------------------------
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
      'last_seen_at', b.last_seen_at,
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

-- ---------------------------------------------------------------------------
-- ADMIN: dashboard stats — totals, 6-month revenue/orders series, recent
-- payments, payment-method breakdown, trials ending in 14 days, revenue per
-- business, and whether the Auth Admin service key is configured.
-- All numbers are REAL (orders/payments tables) — no fake data anywhere.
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
        order by p.recorded_at desc limit 10
      ) x
    ), '[]'::jsonb),
    'method_breakdown', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'total', total) order by total desc)
      from (select method, sum(amount) as total from public.payments group by method) m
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

-- ---------------------------------------------------------------------------
-- ADMIN: set a client's 6-digit PIN (same bcrypt storage as business_set_pin).
-- The new PIN is returned once to the admin (show-once in the UI); the old
-- PIN hash can never be read back. PIN value is NEVER written to the log.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_pin(
  p_token text, p_business_id uuid, p_pin text
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  b record;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN must be exactly 6 digits';
  end if;
  select * into b from public.businesses where id = p_business_id;
  if not found then raise exception 'business_not_found'; end if;
  update public.staff set pin_hash = crypt(p_pin, gen_salt('bf')), active = true
    where business_id = p_business_id and role = 'owner';
  if not found then
    insert into public.staff (business_id, name, role, pin_hash, active)
      values (p_business_id, 'Owner', 'owner', crypt(p_pin, gen_salt('bf')), true);
  end if;
  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'admin_pin_set', jsonb_build_object('admin_id', admin_id));
  return jsonb_build_object('ok', true, 'slug', b.slug);
end;
$$;

-- ---------------------------------------------------------------------------
-- AUTH ADMIN plumbing (service_role key in Vault). These two helpers are
-- REVOKED from PUBLIC — only SECURITY DEFINER functions owned by postgres
-- (i.e. the admin RPCs below, after their token check) can call them. An
-- anonymous caller can never reach the Auth Admin API through them.
-- ---------------------------------------------------------------------------
create or replace function public.admin_service_role_key()
returns text language plpgsql stable security definer set search_path = public, extensions, vault as $$
declare
  v_key text;
begin
  -- PL/pgSQL (not LANGUAGE SQL): the vault view is resolved lazily at first
  -- execution, so creating this function never fails when Vault is absent —
  -- it simply returns null and the caller raises service_key_not_configured.
  begin
    select decrypted_secret into v_key from vault.decrypted_secrets
      where name = 'supabase_service_role_key' limit 1;
  exception when others then
    return null;
  end;
  return v_key;
end;
$$;
revoke execute on function public.admin_service_role_key() from public;

create or replace function public.admin_auth_api(
  p_method text, p_path text, p_body jsonb
) returns jsonb language plpgsql security definer set search_path = public, extensions, vault as $$
declare
  v_key text := public.admin_service_role_key();
  v_req bigint;
  v_status int;
  v_content text;
  v_out jsonb;
begin
  if v_key is null or v_key = '' then raise exception 'service_key_not_configured'; end if;
  if p_method = 'PUT' then
    v_req := net.http_put(
      'https://uxjpxzsyiyvdwwhhmezg.supabase.co' || p_path, p_body,
      jsonb_build_object(
        'apikey', v_key,
        'Authorization', 'Bearer ' || v_key,
        'Content-Type', 'application/json'
      ), 15000);
  elsif p_method = 'POST' then
    v_req := net.http_post(
      'https://uxjpxzsyiyvdwwhhmezg.supabase.co' || p_path, p_body,
      jsonb_build_object(
        'apikey', v_key,
        'Authorization', 'Bearer ' || v_key,
        'Content-Type', 'application/json'
      ), 15000);
  else
    raise exception 'invalid_method';
  end if;
  select status_code, content into v_status, v_content
    from net.http_collect_response(v_req, false) limit 1;
  if v_status is null then raise exception 'auth_api_no_response'; end if;
  if v_status < 200 or v_status >= 300 then
    raise exception 'auth_api_error_%', v_status;
  end if;
  begin
    v_out := v_content::jsonb;
  exception when others then
    v_out := jsonb_build_object('raw', v_content);
  end;
  return v_out;
end;
$$;
revoke execute on function public.admin_auth_api(text, text, jsonb) from public;

-- ---------------------------------------------------------------------------
-- ADMIN: set a client's Auth password directly (Supabase Auth Admin API).
-- The new password is returned once to the admin (show-once in the UI).
-- Existing passwords are bcrypt hashes and can NEVER be displayed.
-- Requires the Vault service-role secret; raises 'service_key_not_configured'
-- until it is added (see header note). Password is NEVER written to the log.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_client_password(
  p_token text, p_business_id uuid, p_password text
) returns jsonb language plpgsql security definer set search_path = public, extensions, vault as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  b record;
  v_email text;
  v_resp jsonb;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  if p_password is null or length(p_password) < 8 then
    raise exception 'password_too_short';
  end if;
  select * into b from public.businesses where id = p_business_id;
  if not found then raise exception 'business_not_found'; end if;
  if b.owner_id is null then raise exception 'no_owner_linked'; end if;
  select email into v_email from auth.users where id = b.owner_id;
  if v_email is null then raise exception 'no_owner_linked'; end if;
  v_resp := public.admin_auth_api(
    'PUT', '/auth/v1/admin/users/' || b.owner_id::text,
    jsonb_build_object('password', p_password));
  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'admin_password_set',
      jsonb_build_object('admin_id', admin_id, 'email', v_email));
  return jsonb_build_object('ok', true, 'email', v_email);
end;
$$;

-- ---------------------------------------------------------------------------
-- ADMIN: login as a client — generates a Supabase Auth Admin magic link for
-- the client's email and returns it (single use; opening it signs the admin
-- in as that client). One click, no password needed. The link itself is
-- returned to the admin session only; it is NEVER stored or logged.
-- Requires the Vault service-role secret (see header note).
-- ---------------------------------------------------------------------------
create or replace function public.admin_login_as_client(
  p_token text, p_business_id uuid
) returns jsonb language plpgsql security definer set search_path = public, extensions, vault as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  b record;
  v_email text;
  v_resp jsonb;
  v_link text;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  select * into b from public.businesses where id = p_business_id;
  if not found then raise exception 'business_not_found'; end if;
  if b.owner_id is null then raise exception 'no_owner_linked'; end if;
  select email into v_email from auth.users where id = b.owner_id;
  if v_email is null then raise exception 'no_owner_linked'; end if;
  v_resp := public.admin_auth_api(
    'POST', '/auth/v1/admin/generate_link',
    jsonb_build_object('type', 'magiclink', 'email', v_email));
  v_link := v_resp ->> 'action_link';
  if v_link is null or v_link = '' then raise exception 'magic_link_failed'; end if;
  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'admin_login_as_client',
      jsonb_build_object('admin_id', admin_id, 'email', v_email));
  return jsonb_build_object('ok', true, 'email', v_email, 'action_link', v_link);
end;
$$;
