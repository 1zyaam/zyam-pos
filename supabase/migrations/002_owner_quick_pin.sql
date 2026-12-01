-- ---------------------------------------------------------------------------
-- 002 — Owner quick-PIN login (2026-12-01).
-- Client flow: signup (email+password) -> first login -> set 6-digit PIN on
-- the Dashboard -> bookmarkable link #/pin/<slug> asks ONLY for the PIN.
-- The PIN hash never leaves the server; verify via business_pin_login().
-- Brute force: 5 wrong -> 15 min lock (auth_attempts kind 'pin'), same as
-- the staff PIN. Run this file in Supabase SQL Editor for the live project.
-- (Same functions are also appended to schema.sql for fresh deploys.)
-- ---------------------------------------------------------------------------

create or replace function public.business_set_pin(p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  b record;
begin
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN must be exactly 6 digits';
  end if;
  select * into b from public.businesses where owner_id = auth.uid() limit 1;
  if not found then raise exception 'No business for this user'; end if;
  update public.staff set pin_hash = crypt(p_pin, gen_salt('bf')), active = true
    where business_id = b.id and role = 'owner';
  if not found then
    insert into public.staff (business_id, name, role, pin_hash, active)
      values (b.id, 'Owner', 'owner', crypt(p_pin, gen_salt('bf')), true);
  end if;
  return jsonb_build_object('ok', true, 'slug', b.slug);
end;
$$;

create or replace function public.business_pin_login(p_slug text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  b record;
  s record;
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
    return jsonb_build_object('ok', true, 'business_id', b.id, 'name', b.name, 'mode', b.mode, 'slug', b.slug);
  end if;
  perform public.fn_record_attempt('pin', b.id::text, false);
  return jsonb_build_object('ok', false, 'reason', 'wrong_pin');
end;
$$;
