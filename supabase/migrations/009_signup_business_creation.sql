-- ============================================================================
-- 009 — Signup creates the business server-side (2026-12-02)
-- BUG (reported by Zyam, 2026-12-02 ~17:48 PKT, his own test as a client):
-- "Start your free trial" (business "MIRZA", Restaurant POS — System One,
-- 1.zyaam@gmail.com) failed with "permission denied for table businesses"
-- and no account/business was created.
-- ROOT CAUSE: Signup.jsx called auth.signUp() and then immediately inserted
-- the businesses row from the browser. The project has email confirmation
-- ON, so signUp returns NO session — the insert ran as the anon role, which
-- has no grants on businesses by design (migration 006) -> Postgres 42501.
-- The Auth user WAS created (the failed insert does not roll it back), so a
-- retry of the same form fails with "User already registered".
--
-- FIX (two halves, each covers the other's gap):
-- (a) TRIGGER on auth.users — fn_create_business_on_signup() reads the
--     business name + mode from the new user's raw_user_meta_data (Signup.jsx
--     passes them via signUp options.data) and inserts the businesses row
--     server-side, in the same transaction as the signup. Works whether
--     email confirmation is ON or OFF. Dashboard/admin-created users carry
--     no metadata, so the trigger does nothing for them. The insert is
--     wrapped in an EXCEPTION handler that only warns — a business-row
--     failure can NEVER break an Auth signup (the Dec 1 lesson: a stray
--     trigger once broke ALL signups; this one is fail-safe by design).
--     The businesses row is created exactly once per owner (guarded).
-- (b) RPC ensure_business_for_owner(p_business_name, p_mode) — SECURITY
--     DEFINER, authenticated-only. Creates the business for the CALLER
--     (auth.uid()) if they have none; returns the existing one otherwise.
--     Used by the app's "Complete your setup" screen (Dashboard) and as a
--     Signup.jsx fallback when a session exists. This is the recovery path
--     for accounts created BEFORE this fix (e.g. Zyam's 1.zyaam@gmail.com
--     test account, whose Auth user has no metadata): they log in, complete
--     setup once, and the business appears.
-- Slug is derived from the business name and made unique with a -2/-3/...
-- suffix on collision. Mode is validated against the 19-mode list; the
-- fn_business_defaults trigger still forces status='trial' + 7-day trial.
-- All statements are idempotent (CREATE OR REPLACE / drop trigger if
-- exists) — safe to re-run. The same DDL is appended to schema.sql for
-- fresh deploys.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Shared helpers — mode list + slug derivation (used by both halves).
-- ---------------------------------------------------------------------------
create or replace function public.fn_signup_modes()
returns text[] language sql stable as $$
  select array[
    'perfume','quick_sale','restaurant_one','restaurant_two','hotel','grocery',
    'gym','clinic','laboratory','book_depot','garments','mobile','pharmacy',
    'hardware','distributor','auto_moto','small_business','school','academy'
  ];
$$;

create or replace function public.fn_slug_for_business(p_name text)
returns text language plpgsql stable set search_path = public, extensions as $$
declare
  v_base text;
  v_slug text;
  v_n int := 2;
begin
  -- Lower FIRST: regexp_replace [^a-z0-9] would otherwise eat every
  -- uppercase letter (e.g. "MIRZA" -> "-----" -> empty -> 'business').
  v_base := regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g');
  v_base := btrim(v_base, '-');
  if v_base = '' then v_base := 'business'; end if;
  v_slug := v_base;
  while exists (select 1 from public.businesses where slug = v_slug) loop
    v_slug := v_base || '-' || v_n;
    v_n := v_n + 1;
  end loop;
  return v_slug;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. (a) Trigger on auth.users — create the business at signup time.
-- ---------------------------------------------------------------------------
create or replace function public.fn_create_business_on_signup()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_name text;
  v_mode text;
  v_slug text;
begin
  -- Only signups that carry business details in user metadata.
  -- Dashboard / admin-created users have none -> nothing to do.
  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'business_name', '')), '');
  v_mode := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'mode', '')), '');
  if v_name is null or v_mode is null then return new; end if;
  if not (v_mode = any (public.fn_signup_modes())) then return new; end if;
  -- Exactly one business per owner.
  if exists (select 1 from public.businesses where owner_id = new.id) then return new; end if;
  v_slug := public.fn_slug_for_business(v_name);
  begin
    insert into public.businesses (owner_id, name, mode, slug, email)
    values (new.id, v_name, v_mode, v_slug, new.email);
  exception when others then
    -- NEVER break an Auth signup because of a business-row failure.
    -- The app offers "Complete your setup" after login instead.
    raise warning 'fn_create_business_on_signup failed for user %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists trg_create_business_on_signup on auth.users;
create trigger trg_create_business_on_signup
  after insert on auth.users
  for each row execute function public.fn_create_business_on_signup();

-- ---------------------------------------------------------------------------
-- 3. (b) RPC ensure_business_for_owner — authenticated-only recovery/setup.
--    Creates the caller's business if they have none; otherwise returns the
--    existing (oldest) one. Never creates a second business for one owner.
-- ---------------------------------------------------------------------------
create or replace function public.ensure_business_for_owner(
  p_business_name text, p_mode text
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_owner uuid := auth.uid();
  v_name text := nullif(btrim(coalesce(p_business_name, '')), '');
  v_mode text := nullif(btrim(coalesce(p_mode, '')), '');
  v_biz public.businesses%rowtype;
begin
  if v_owner is null then raise exception 'not_authenticated'; end if;
  -- Idempotent: the owner already has a business -> return it, create nothing.
  select * into v_biz from public.businesses
    where owner_id = v_owner order by created_at asc limit 1;
  if found then
    return jsonb_build_object(
      'ok', true, 'business_id', v_biz.id, 'slug', v_biz.slug,
      'name', v_biz.name, 'mode', v_biz.mode, 'created', false);
  end if;
  if v_name is null then raise exception 'invalid_name'; end if;
  if not (v_mode = any (public.fn_signup_modes())) then raise exception 'invalid_mode'; end if;
  insert into public.businesses (owner_id, name, mode, slug, email)
  values (v_owner, v_name, v_mode, public.fn_slug_for_business(v_name),
          (select email from auth.users where id = v_owner))
  returning * into v_biz;
  return jsonb_build_object(
    'ok', true, 'business_id', v_biz.id, 'slug', v_biz.slug,
    'name', v_biz.name, 'mode', v_biz.mode, 'created', true);
end;
$$;

-- The RPC must NOT be callable over the API by anon: only logged-in owners.
revoke execute on function public.ensure_business_for_owner(text, text) from public;
grant execute on function public.ensure_business_for_owner(text, text) to authenticated;
