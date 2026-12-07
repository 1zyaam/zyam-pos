-- ============================================================================
-- 012 — Admin: real client creation + revenue in the client list (2026-12-07).
--
-- WHY: the admin panel's "Add New Client" could only save a PENDING record in
-- live mode — no admin_create_business RPC existed, and a real business only
-- came into being via the signup trigger on auth.users. The panel now creates
-- a REAL client end to end (auth user + business row + trial + temp password
-- shown once). Also fixes the client list returning no per-business revenue
-- (the panel summed a `revenue` field the RPC never returned, so live
-- revenue was always Rs 0).
--
-- HOW IT WORKS: admin_create_business reuses the Vault service-role key +
-- admin_auth_api() plumbing from 005. It creates the auth user with
-- email_confirm=true and user_metadata {business_name, mode} — the
-- fn_create_business_on_signup trigger (009) then creates the business row
-- automatically. If the trigger did not create it (defensive fallback), the
-- function inserts the row itself with fn_slug_for_business(). The phone is
-- set on the row afterwards (the trigger does not carry it). The temporary
-- password is generated server-side, returned ONCE, and never logged.
--
-- REQUIRES: the Vault secret 'supabase_service_role_key' (same one 005
-- needs). Until it is set the RPC raises 'service_key_not_configured' and
-- the panel falls back to saving a pending record — it never fakes success.
-- Duplicate email -> Auth Admin API 422 -> 'auth_api_error_422' (the panel
-- shows "an account with this email already exists").
--
-- Run this file in Supabase SQL Editor for the live project (after 010).
-- Same SQL is also appended to schema.sql for fresh deploys.
-- Verify (needs a valid admin token — see TEST-CHECKLIST.md section K):
--   select public.admin_create_business('<token>', 'Test Cafe', 'Ali Raza',
--     'test-cafe-owner@example.com', 'restaurant', '0300 1234567');
-- then check auth.users + businesses + activity_log, and delete the test
-- user from Auth > Users (the business row cascades via owner link only
-- if you delete the business row first — see note in the function).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- ADMIN: create a REAL client — auth user + business + 7-day trial.
-- Returns the business row plus the temporary password (shown once).
-- ---------------------------------------------------------------------------
create or replace function public.admin_create_business(
  p_token text, p_business_name text, p_owner_name text, p_email text,
  p_mode text, p_phone text default null
) returns jsonb language plpgsql security definer set search_path = public, extensions, vault as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  v_name text := nullif(btrim(coalesce(p_business_name, '')), '');
  v_owner text := nullif(btrim(coalesce(p_owner_name, '')), '');
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_mode text := nullif(btrim(coalesce(p_mode, '')), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_temp text;
  v_resp jsonb;
  v_user_id uuid;
  v_biz public.businesses%rowtype;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  if v_name is null then raise exception 'invalid_name'; end if;
  if v_email is null or v_email !~ '^\S+@\S+\.\S+$' then raise exception 'invalid_email'; end if;
  if not (v_mode = any (public.fn_signup_modes())) then raise exception 'invalid_mode'; end if;

  -- Temporary password: 18 hex chars from a cryptographic RNG. Shown once
  -- to the admin; never stored, never logged.
  v_temp := encode(gen_random_bytes(9), 'hex');

  -- Create the auth user. email_confirm=true so the owner can log in
  -- immediately with the temp password (no confirmation-email round trip).
  -- user_metadata carries the business details for the signup trigger.
  v_resp := public.admin_auth_api(
    'POST', '/auth/v1/admin/users',
    jsonb_build_object(
      'email', v_email,
      'password', v_temp,
      'email_confirm', true,
      'user_metadata', jsonb_build_object(
        'business_name', v_name,
        'mode', v_mode,
        'owner_name', v_owner
      )
    ));
  v_user_id := (v_resp ->> 'id')::uuid;
  if v_user_id is null then raise exception 'auth_api_error_no_user_id'; end if;

  -- The signup trigger should have created the business row already.
  select * into v_biz from public.businesses where owner_id = v_user_id;
  if not found then
    -- Defensive fallback: trigger skipped (e.g. metadata mismatch) — the
    -- admin still gets a real business row instead of a half-created user.
    insert into public.businesses (owner_id, name, mode, slug, email, phone)
      values (v_user_id, v_name, v_mode, public.fn_slug_for_business(v_name), v_email, v_phone)
      returning * into v_biz;
  else
    -- Trigger-created row: add the phone the trigger does not carry.
    if v_phone is not null then
      update public.businesses set phone = v_phone, whatsapp = regexp_replace(v_phone, '\D', '', 'g')
        where id = v_biz.id returning * into v_biz;
    end if;
  end if;

  insert into public.activity_log (business_id, action, detail)
    values (v_biz.id, 'admin_client_created',
      jsonb_build_object('admin_id', admin_id, 'email', v_email, 'owner_name', v_owner));

  return jsonb_build_object(
    'ok', true,
    'business_id', v_biz.id, 'slug', v_biz.slug, 'name', v_biz.name,
    'mode', v_biz.mode, 'email', v_email, 'owner_name', v_owner,
    'phone', v_biz.phone, 'status', v_biz.status,
    'trial_ends_at', v_biz.trial_ends_at,
    'created_at', v_biz.created_at,
    'temp_password', v_temp
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- ADMIN: list every business — 012 adds per-business PAID revenue (the panel
-- dashboard/reports summed a `revenue` field this RPC never returned, so
-- live revenue always showed Rs 0). Same body as 010 otherwise.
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
    'revenue', coalesce((select sum(total) from public.orders o where o.business_id = b.id and o.status = 'paid'), 0),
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
