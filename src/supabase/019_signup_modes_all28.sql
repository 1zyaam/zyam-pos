-- ============================================================================
-- Migration 019 — Signup modes = all 28 live modes (2026-12-07, ZYAM POS v4.1).
--
-- WHY: the live app (src/lib/modes.js) offers 28 selectable modes — the v3
-- 19 plus 9 new master-list modes (perfume, quick_sale, hotel, gym, clinic,
-- laboratory, distributor, auto_moto, small_business). But the database
-- still only allows the v3 19: the businesses.mode CHECK constraint
-- (schema.sql) and fn_signup_modes() (009) both list only those 19. So a
-- real client signing up as Gym/Perfume/etc. is rejected by the signup
-- trigger, and admin_create_business (012) raises 'invalid_mode' for them.
--
-- WHY NOT 015: migration 015_prompt_modes.sql does the OPPOSITE — it
-- remaps the 9 new modes away (perfume/quick_sale/distributor/
-- small_business -> retail; hotel/gym/clinic/laboratory/auto_moto ->
-- services) and locks the CHECK + fn_signup_modes() to the v3 19. It also
-- references mode keys that do not exist in the live app
-- (restaurant_one/two, book_depot, garments, mobile — live restaurant is
-- ONE key with a restaurant_system field). 015 must NEVER be applied
-- as-is: it would undo Zyam's decision to build the master-list 19 modes.
--
-- WHAT THIS DOES (additive only, safe to re-run, nothing remapped):
--   0. Data fix first: 2 existing rows (Ali's Cafe demo + ABC test) still
--      carry the dead key 'restaurant_one' — the live app never uses it
--      (app uses mode='restaurant' + restaurant_system 'one'/'two', see
--      src/lib/modes.js). Map them to 'restaurant' so the new CHECK can
--      be added; their restaurant_system value is untouched.
--   1. Replaces the businesses.mode CHECK with all 28 live keys
--      (a superset of the old 19, so no existing row can violate it).
--   2. Replaces fn_signup_modes() with the same 28 keys, so signup,
--      ensure_business_for_owner and admin_create_business accept them.
-- No business row is deleted. No mode is removed.
-- ============================================================================

-- 0. Dead-key cleanup (2026-12-07 15:34 PKT diagnostic: 2 rows with
--    mode='restaurant_one' blocked the CHECK — error 23514; and the
--    15:38 PKT retry proved the OLD constraint does NOT even allow
--    'restaurant', so the UPDATE must run AFTER the old constraint is
--    dropped, not before. Order: DROP constraint -> UPDATE rows -> ADD
--    new constraint. The app never uses restaurant_one (app uses
--    mode='restaurant' + restaurant_system 'one'/'two', src/lib/modes.js).
--    Map them to 'restaurant'; their restaurant_system value is untouched.
alter table public.businesses drop constraint if exists businesses_mode_check;

update public.businesses set mode = 'restaurant' where mode = 'restaurant_one';

alter table public.businesses add constraint businesses_mode_check check (mode in (
  'restaurant','cafe','fast_food','retail','pharmacy','grocery','bakery',
  'electronics','mobile_shop','clothing','shoes','cosmetics','hardware',
  'bookshop','school','academy','salon','laundry','services',
  'perfume','quick_sale','hotel','gym','clinic','laboratory',
  'distributor','auto_moto','small_business'
));

create or replace function public.fn_signup_modes()
returns text[] language sql stable as $$
  select array[
    'restaurant','cafe','fast_food','retail','pharmacy','grocery','bakery',
    'electronics','mobile_shop','clothing','shoes','cosmetics','hardware',
    'bookshop','school','academy','salon','laundry','services',
    'perfume','quick_sale','hotel','gym','clinic','laboratory',
    'distributor','auto_moto','small_business'
  ];
$$;

-- Verify (expect 28):
--   select array_length(public.fn_signup_modes(), 1);
--   select conname from pg_constraint where conrelid = 'public.businesses'::regclass and conname = 'businesses_mode_check';
