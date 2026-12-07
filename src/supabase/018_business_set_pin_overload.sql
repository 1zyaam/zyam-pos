-- ============================================================================
-- Migration 018 — business_set_pin 2-arg overload (2026-12-07).
-- Finding (live verification 2026-12-07): the Dashboard "Set your quick
-- PIN" dialog calls business_set_pin({p_business_id, p_pin}) — TWO args —
-- but migration 002 only defines the 1-arg business_set_pin(p_pin text),
-- so PostgREST reports "Could not find the function
-- public.business_set_pin(p_business_id, p_pin) in the schema cache" and
-- no PIN can ever be set from the app. The 1-arg function may also be
-- missing live entirely (same error either way).
--
-- Fix: (re)create the 1-arg version from 002 verbatim, PLUS a 2-arg
-- overload that checks the caller owns the given business before setting
-- its owner PIN. Both are idempotent (CREATE OR REPLACE) — safe to re-run.
-- PIN stays exactly 6 digits; hash never leaves the server (bcrypt).
-- Run in the Supabase SQL Editor.
-- ============================================================================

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

create or replace function public.business_set_pin(p_business_id uuid, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  b record;
begin
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN must be exactly 6 digits';
  end if;
  select * into b from public.businesses where id = p_business_id limit 1;
  if not found then raise exception 'business_not_found'; end if;
  if b.owner_id <> auth.uid() then raise exception 'not_owner'; end if;
  update public.staff set pin_hash = crypt(p_pin, gen_salt('bf')), active = true
    where business_id = b.id and role = 'owner';
  if not found then
    insert into public.staff (business_id, name, role, pin_hash, active)
      values (b.id, 'Owner', 'owner', crypt(p_pin, gen_salt('bf')), true);
  end if;
  return jsonb_build_object('ok', true, 'slug', b.slug);
end;
$$;
