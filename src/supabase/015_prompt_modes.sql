-- ============================================================================
-- Migration 015 — Prompt modes (2026-12-03, ZYAM POS v3).
-- The final prompt §5 lists 19 modes: restaurant, cafe, fast_food, retail,
-- pharmacy, grocery, bakery, electronics, mobile_shop, clothing, shoes,
-- cosmetics, hardware, bookshop, school, academy, salon, laundry, services.
-- The old list (perfume, quick_sale, restaurant_one/two, hotel, gym, clinic,
-- laboratory, book_depot, garments, mobile, distributor, auto_moto,
-- small_business) is replaced. Existing rows are mapped to the nearest new
-- mode FIRST, so the new CHECK constraint validates. Idempotent — safe to
-- re-run. (Client modes.js + i18n were updated in the same change.)
-- ============================================================================

update public.businesses set mode = 'restaurant'
  where mode in ('restaurant_one', 'restaurant_two');
update public.businesses set mode = 'retail'
  where mode in ('perfume', 'quick_sale', 'distributor', 'small_business');
update public.businesses set mode = 'services'
  where mode in ('hotel', 'gym', 'clinic', 'laboratory', 'auto_moto');
update public.businesses set mode = 'bookshop' where mode = 'book_depot';
update public.businesses set mode = 'clothing' where mode = 'garments';
update public.businesses set mode = 'mobile_shop' where mode = 'mobile';

alter table public.businesses drop constraint if exists businesses_mode_check;
alter table public.businesses add constraint businesses_mode_check check (mode in (
  'restaurant','cafe','fast_food','retail','pharmacy','grocery','bakery',
  'electronics','mobile_shop','clothing','shoes','cosmetics','hardware',
  'bookshop','school','academy','salon','laundry','services'
));

create or replace function public.fn_signup_modes()
returns text[] language sql stable as $$
  select array[
    'restaurant','cafe','fast_food','retail','pharmacy','grocery','bakery',
    'electronics','mobile_shop','clothing','shoes','cosmetics','hardware',
    'bookshop','school','academy','salon','laundry','services'
  ];
$$;
