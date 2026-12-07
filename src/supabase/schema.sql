-- ============================================================================
-- Zyam POS — Supabase schema (single file, run once on a FRESH project)
-- ----------------------------------------------------------------------------
-- HOW TO RUN: Supabase Dashboard -> SQL Editor -> New query -> paste this
-- whole file -> Run. Then run supabase/seed.sql the same way.
-- Run once only: CREATE TABLE has no IF NOT EXISTS guard on purpose, so a
-- second run fails loudly instead of silently changing data.
--
-- PROJECT: a NEW Supabase project named `zyam-pos` in a NEW Supabase account
-- (zyam.techagency@gmail.com) — final decision 2026-11-30 ~18:37 PKT.
-- Zyam Web (project ref qiawyevztsvmujzvhuvi, Mumbai) stays on the OLD account,
-- untouched. POS data NEVER mixes with Zyam Web data.
-- REGION: South Asia (Mumbai).
-- FREE TIER: 2 free projects per account (Supabase docs) — POS is project #1
-- on the new account. Free projects pause after 7 days inactivity.
--
-- DESIGN (from the verified artifact v6 behaviour):
-- * Multi-tenant: every row carries business_id (except admin tables).
-- * Money/stock/ownership rules NEVER trust the client: they live in the
--   SECURITY DEFINER functions below (place_order, void_order, ...).
-- * Passwords: Supabase Auth (bcrypt) for clients; pgcrypto crypt() bcrypt
--   for admin password + staff PINs. PIN hashes never leave the server.
-- * Trial/freeze: fn_check_access() gates login AND selling, server-side.
-- ============================================================================

-- pgcrypto: install explicitly into the `extensions` schema (Supabase cloud
-- puts extensions there; `public` alone would hide digest()/crypt() from the
-- SECURITY DEFINER functions below, whose search_path is `public, extensions`).
-- Safe if already installed anywhere — the DO block skips creation then.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pgcrypto') then
    create extension "pgcrypto" with schema extensions;
  elsif exists (
    select 1 from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pgcrypto' and n.nspname <> 'extensions'
  ) then
    -- Already installed, but in another schema (e.g. public) — move it so
    -- every extensions.xxx call below resolves the same way on any project.
    alter extension "pgcrypto" set schema extensions;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Auto-update updated_at on tables that have it.
create or replace function public.fn_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Helpers (table-independent only — anything that references a table must be
-- defined AFTER that table is created; LANGUAGE SQL functions are validated
-- at CREATE time, so a forward reference fails the whole file).
-- Admin (Zyam only) — separate from Supabase Auth on purpose.
-- The admin password is set by Zyam himself after deploy (see README § Admin):
--   insert into public.admin_auth (username, password_hash)
--   values ('admin', crypt('YOUR_STRONG_PASSWORD', gen_salt('bf')));
-- Never put a real password in this file or in chat.
-- ---------------------------------------------------------------------------
create table public.admin_auth (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table public.admin_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.admin_auth (id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Brute-force lockout counters (client login / admin login / staff PIN).
create table public.auth_attempts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('client', 'admin', 'pin')),
  identifier text not null,
  attempts int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  unique (kind, identifier)
);

-- ---------------------------------------------------------------------------
-- Core: businesses (one row per client). Trial + freeze live here.
-- ---------------------------------------------------------------------------
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid, -- auth.users id; null until the owner links it (demo seed)
  slug text not null unique,
  name text not null,
  mode text not null check (mode in (
    'restaurant','cafe','fast_food','retail','pharmacy','grocery','bakery',
    'electronics','mobile_shop','clothing','shoes','cosmetics','hardware',
    'bookshop','school','academy','salon','laundry','services',
    'perfume','quick_sale','hotel','gym','clinic','laboratory',
    'distributor','auto_moto','small_business'
  )),
  restaurant_system text check (restaurant_system in ('one','two')),
  phone text,
  whatsapp text,
  email text,
  address text,
  ntn_strn text,
  status text not null default 'trial'
    check (status in ('trial','active','frozen','suspended')),
  trial_ends_at timestamptz,
  subscription_ends_at timestamptz,
  is_demo boolean not null default false,
  branding jsonb not null default '{}'::jsonb,
  -- branding: {logo_url, accent, receipt_footer, qr, wifi, socials,
  --   invoice_prefix, currency, tax_rate}
  settings jsonb not null default '{}'::jsonb,
  -- settings: {features:{billing:true,...}, theme:'dark'|'light',
  --   printer:{enabled, size:'80'|'58'}}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz -- touched every 60s by business_heartbeat() while the POS is open
);

-- Server sets trial dates — a client can NEVER set its own trial/status.
create or replace function public.fn_business_defaults()
returns trigger language plpgsql as $$
begin
  new.status := 'trial';
  new.trial_ends_at := now() + interval '7 days';
  return new;
end;
$$;
create trigger trg_business_defaults
  before insert on public.businesses
  for each row execute function public.fn_business_defaults();

-- 009 — signup creates the business server-side (2026-12-02). Signup.jsx
-- used to insert the businesses row from the browser right after signUp;
-- with email confirmation ON signUp returns NO session, so the insert ran
-- as anon -> 42501 "permission denied for table businesses". Now the
-- business is created by a trigger on auth.users (from signUp metadata) and
-- by the ensure_business_for_owner RPC (recovery / setup completion).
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

revoke execute on function public.ensure_business_for_owner(text, text) from public;
grant execute on function public.ensure_business_for_owner(text, text) to authenticated;

create trigger trg_business_touch
  before update on public.businesses
  for each row execute function public.fn_touch_updated_at();

-- Is the caller the owner of this business? (used inside RLS policies)
-- Owner = Supabase Auth user whose id is businesses.owner_id.
-- Defined HERE (after businesses) on purpose: LANGUAGE SQL functions are
-- validated at CREATE time, so this must come after the table exists.
create or replace function public.fn_is_owner(p_business_id uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.businesses b
    where b.id = p_business_id and b.owner_id = auth.uid()
  );
$$;

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  address text,
  is_main boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  role text not null check (role in ('owner','manager','cashier','kitchen')),
  pin_hash text, -- crypt(pin, gen_salt('bf')); NULL = no PIN login
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Catalogue / inventory
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  name text not null,
  price numeric(12,2) not null default 0, -- SERVER price (never client-sent)
  cost numeric(12,2) not null default 0,  -- SERVER cost (never client-sent)
  barcode text,
  stock numeric(12,2) not null default 0,
  track_stock boolean not null default true,
  low_stock_at numeric(12,2) not null default 0,
  expiry_date date,
  batch text,
  generic_name text,
  manufacturer text,
  pack_size text, -- P/Pcs
  location text,  -- shelf/counter, e.g. COUNTER, SURGICAL
  image_url text,
  is_recipe boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_products_touch
  before update on public.products
  for each row execute function public.fn_touch_updated_at();

-- Recipe: dish -> ingredients (sale deducts ingredients, void restores them).
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  ingredient_product_id uuid not null references public.products (id) on delete cascade,
  qty numeric(12,2) not null default 1,
  unique (product_id, ingredient_product_id)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  phone text,
  address text,
  created_at timestamptz not null default now()
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  supplier_id uuid references public.suppliers (id) on delete set null,
  grn_no text,
  godown text,
  total numeric(12,2) not null default 0,
  paid numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  qty numeric(12,2) not null default 0,
  bonus_qty numeric(12,2) not null default 0,
  unit_cost numeric(12,2) not null default 0
);

create table public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  supplier_id uuid references public.suppliers (id) on delete set null,
  amount numeric(12,2) not null default 0,
  method text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Customers / CRM
-- ---------------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  phone text,
  area text,
  notes text,
  is_patient boolean not null default false,
  reg_no text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Orders / billing — the money tables. price/cost are written ONLY by
-- place_order(); the client can never set them.
-- ---------------------------------------------------------------------------
create table public.pos_tables (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  branch_id uuid references public.branches (id) on delete set null,
  label text not null, -- T1..T8
  status text not null default 'free' check (status in ('free','occupied','reserved')),
  waiter_name text,
  current_order_id uuid,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  branch_id uuid references public.branches (id) on delete set null,
  table_id uuid references public.pos_tables (id) on delete set null,
  order_no int not null,
  type text not null default 'dinein'
    check (type in ('dinein','takeaway','delivery','whatsapp')),
  status text not null default 'open'
    check (status in ('open','paid','voided','refunded','held')),
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  deal_id uuid,
  tax numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  cost_total numeric(12,2) not null default 0, -- real costs, never 0
  waiter_name text,
  rider_name text, -- delivery boy name (place_order p_delivery_boy, migration 013)
  customer_name text, -- customer-web order (migration 014)
  customer_phone text, -- customer-web order (migration 014)
  delivery_address text, -- customer-web order (migration 014)
  payment_method text check (payment_method in ('jazzcash', 'easypaisa')), -- customer-web order (migration 014)
  payment_proof_status text not null default 'none'
    check (payment_proof_status in ('none', 'sent', 'received')), -- customer-web order (migration 014)
  payment_received boolean not null default false, -- customer-web order (migration 014)
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (business_id, order_no)
);

-- Udhaar ledger: every credit/debit keeps a running balance per customer.
create table public.customer_ledger (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  kind text not null check (kind in ('debit','credit')),
  amount numeric(12,2) not null default 0,
  note text,
  created_at timestamptz not null default now()
);

create table public.loyalty_points (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  points int not null default 0, -- Rs 100 spent = 1 point; 1 point = Rs 1
  updated_at timestamptz not null default now(),
  unique (business_id, customer_id)
);


create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  qty numeric(12,2) not null default 1,
  price numeric(12,2) not null default 0, -- server price at sale time
  cost numeric(12,2) not null default 0,  -- server cost at sale time
  line_total numeric(12,2) not null default 0
);

-- Paid status is DERIVED from these rows (sum >= total). Never a client flag.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  method text not null check (method in (
    'cash','card','easypaisa','jazzcash','raast','udhaar','points'
  )),
  amount numeric(12,2) not null default 0,
  reference text,
  recorded_at timestamptz not null default now()
);

create table public.kot_tickets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  status text not null default 'new'
    check (status in ('new','preparing','ready','served')),
  fired_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Deals engine: one BEST deal per order, inside its day/time window.
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('combo','percent','rupees','bogo')),
  value numeric(12,2) not null default 0, -- % / Rs / combo bundle price
  product_id uuid references public.products (id) on delete set null,
  combo_items jsonb not null default '[]'::jsonb, -- [{product_id, qty}] for combo
  day_mask int not null default 127, -- bitmask Mon=1..Sun=64; 127 = every day
  start_time time,
  end_time time,
  channels jsonb not null default '["counter"]'::jsonb,
  order_types jsonb not null default '["dinein","takeaway","delivery"]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid references public.staff (id) on delete set null,
  drawer_open numeric(12,2) not null default 0,
  drawer_expected numeric(12,2) not null default 0,
  drawer_close numeric(12,2),
  status text not null default 'open' check (status in ('open','closed')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);

-- Theft radar input: voids/discounts/refunds/drawer opens per staff.
create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid references public.staff (id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Business systems: clinic / lab / leads / WhatsApp orders / deliveries
-- ---------------------------------------------------------------------------
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  patient_id uuid references public.customers (id) on delete set null,
  doctor_name text,
  starts_at timestamptz not null,
  status text not null default 'confirmed'
    check (status in ('confirmed','done','cancelled','no_show')),
  reminder_24h_sent boolean not null default false,
  reminder_1h_sent boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create table public.lab_tests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  price numeric(12,2) not null default 0,
  category text, -- blood / urine / x-ray / ultrasound
  created_at timestamptz not null default now()
);

create table public.lab_reports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  patient_id uuid references public.customers (id) on delete set null,
  test_id uuid references public.lab_tests (id) on delete set null,
  status text not null default 'collected'
    check (status in ('collected','processing','ready')),
  doctor_referral text,
  commission numeric(12,2) not null default 0,
  home_collection boolean not null default false,
  result_url text,
  created_at timestamptz not null default now()
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  phone text,
  source text,
  assigned_staff_id uuid references public.staff (id) on delete set null,
  status text not null default 'new' check (status in ('new','contacted','won','lost')),
  follow_up_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.whatsapp_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  tracking_no text not null unique,
  customer_phone text,
  status text not null default 'new'
    check (status in ('new','packed','shipped','delivered')),
  created_at timestamptz not null default now()
);

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  rider_name text,
  status text not null default 'waiting'
    check (status in ('waiting','on_the_way','finished')),
  eta_minutes int,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- School / Academy (mode = 'school' | 'academy')
-- From the School Markaz video analysis + school poster (2026-11-30).
-- ---------------------------------------------------------------------------
create table public.families (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  family_name text not null,
  father_name text,
  phone text,
  created_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  family_id uuid references public.families (id) on delete set null,
  reg_no text,
  name text not null,
  father_name text,
  class text not null,
  section text,
  roll_no text,
  photo_url text,
  dob date,
  guardian_name text,
  guardian_phone text,
  emergency_contact text,
  address text,
  admission_date date,
  session_year text,
  status text not null default 'active' check (status in ('active','left')),
  created_at timestamptz not null default now()
);

create table public.fee_heads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null, -- Monthly Fee / Admission Fee / Computer Lab Fee / Extra
  amount numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table public.fee_plans (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  class text not null,
  heads jsonb not null default '[]'::jsonb, -- [{head_id, amount}]
  created_at timestamptz not null default now()
);

-- Fee voucher: Student Copy + School Copy, PENDING / PARTIAL / PAID.
create table public.fee_vouchers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  student_id uuid references public.students (id) on delete cascade,
  family_id uuid references public.families (id) on delete set null,
  month text not null,
  particulars jsonb not null default '[]'::jsonb, -- [{head, amount}]
  total numeric(12,2) not null default 0,
  paid numeric(12,2) not null default 0,
  balance numeric(12,2) not null default 0,
  status text not null default 'pending'
    check (status in ('pending','partial','paid')),
  due_date date,
  created_at timestamptz not null default now()
);

-- One collection can split across several fee heads.
create table public.fee_collections (
  id uuid primary key default gen_random_uuid(),
  voucher_id uuid not null references public.fee_vouchers (id) on delete cascade,
  head_id uuid references public.fee_heads (id) on delete set null,
  amount numeric(12,2) not null default 0,
  method text,
  collected_at timestamptz not null default now()
);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  class text,
  date_sheet jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table public.exam_results (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  subject text not null,
  marks numeric(6,2) not null default 0,
  total numeric(6,2) not null default 100,
  unique (exam_id, student_id, subject)
);

-- Attendance: pending rows are NEVER treated as absent.
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  class text not null,
  date date not null,
  student_id uuid references public.students (id) on delete cascade,
  teacher_id uuid,
  status text not null check (status in ('present','absent','leave')),
  marked_by uuid,
  created_at timestamptz not null default now(),
  unique (business_id, class, date, student_id)
);

create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  cnic text,
  qualification text,
  joining_date date,
  salary_monthly numeric(12,2) not null default 0,
  subjects jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table public.school_ledger (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('income','expense','bad_debt')),
  category text,
  amount numeric(12,2) not null default 0,
  note text,
  created_at timestamptz not null default now()
);

create table public.stationery (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  item text not null,
  stock numeric(12,2) not null default 0,
  price numeric(12,2) not null default 0,
  udhaar_qty numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null,
  body text,
  audience text not null default 'all'
    check (audience in ('all','parents','teachers','students')),
  created_at timestamptz not null default now()
);

create table public.homework (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  class text not null,
  subject text,
  title text not null,
  due_date date,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  audience text not null check (audience in ('parents','teachers','students')),
  title text not null,
  body text,
  read_by jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Public online admission form -> PENDING, office approves/rejects.
create table public.admissions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  student_name text not null,
  father_name text,
  class text,
  phone text,
  email text,
  address text,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  capacity int,
  created_at timestamptz not null default now()
);

create table public.timetable (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  class text not null,
  day text not null check (day in ('Mon','Tue','Wed','Thu','Fri','Sat','Sun')),
  period int not null,
  subject text,
  teacher_id uuid references public.teachers (id) on delete set null,
  room_id uuid references public.rooms (id) on delete set null,
  unique (business_id, class, day, period)
);

-- ---------------------------------------------------------------------------
-- Views (read-only, computed)
-- ---------------------------------------------------------------------------

-- Fee outstanding per student AFTER partial payments (dashboard must use this).
create view public.v_fee_outstanding as
select
  v.business_id, v.student_id, v.family_id,
  sum(v.total) as total_due, sum(v.paid) as total_paid,
  sum(v.balance) as outstanding
from public.fee_vouchers v group by v.business_id, v.student_id, v.family_id;

-- Merit list: % + grade per student per exam (verified: 365/400=91.3% A+).
create view public.v_merit_list as
select
  e.business_id, e.id as exam_id, r.student_id,
  sum(r.marks) as obtained, sum(r.total) as total,
  round(sum(r.marks) * 100.0 / nullif(sum(r.total), 0), 1) as pct,
  case
    when sum(r.marks) * 100.0 / nullif(sum(r.total), 0) >= 90 then 'A+'
    when sum(r.marks) * 100.0 / nullif(sum(r.total), 0) >= 80 then 'A'
    when sum(r.marks) * 100.0 / nullif(sum(r.total), 0) >= 70 then 'B'
    when sum(r.marks) * 100.0 / nullif(sum(r.total), 0) >= 60 then 'C'
    else 'D'
  end as grade
from public.exam_results r
join public.exams e on e.id = r.exam_id
group by e.business_id, e.id, r.student_id;

-- School growth score (verified formula: recovery 45% + attendance 25% + retention 30%).
-- Recovery% = collected / due; attendance% = present / marked; retention% = active / all.
create view public.v_school_growth as
select
  b.id as business_id,
  round(
    coalesce((select sum(paid) * 1.0 / nullif(sum(total), 0) from public.fee_vouchers v where v.business_id = b.id), 0) * 45
    + coalesce((select count(*) filter (where status = 'present') * 1.0 / nullif(count(*), 0) from public.attendance a where a.business_id = b.id), 0) * 25
    + coalesce((select count(*) filter (where status = 'active') * 1.0 / nullif(count(*), 0) from public.students s where s.business_id = b.id), 0) * 30
  ) as growth_score
from public.businesses b;

-- ---------------------------------------------------------------------------
-- SECURITY DEFINER functions — the "server". Money/stock/ownership rules
-- live ONLY here. The frontend calls these via supabase.rpc() and the
-- functions re-check everything; client-sent prices/costs/totals are ignored.
-- ---------------------------------------------------------------------------

-- Access gate: trial / frozen / suspended. Used by login AND by place_order.
create or replace function public.fn_check_access(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  b record;
begin
  select status, trial_ends_at into b from public.businesses where id = p_business_id;
  if not found then
    return jsonb_build_object('allowed', false, 'reason', 'business_not_found');
  end if;
  if b.status = 'frozen' then
    return jsonb_build_object('allowed', false, 'reason', 'frozen');
  end if;
  if b.status = 'suspended' then
    return jsonb_build_object('allowed', false, 'reason', 'suspended');
  end if;
  if b.status = 'trial' and b.trial_ends_at is not null and b.trial_ends_at < now() then
    return jsonb_build_object('allowed', false, 'reason', 'trial_expired');
  end if;
  return jsonb_build_object('allowed', true, 'reason', 'ok');
end;
$$;

-- Brute-force lockout helpers: 5 wrong attempts -> 15 minute lock.
create or replace function public.fn_is_locked(p_kind text, p_identifier text)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (
    select 1 from public.auth_attempts
    where kind = p_kind and identifier = p_identifier
      and locked_until is not null and locked_until > now()
  );
$$;

create or replace function public.fn_record_attempt(p_kind text, p_identifier text, p_ok boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_ok then
    delete from public.auth_attempts where kind = p_kind and identifier = p_identifier;
    return;
  end if;
  insert into public.auth_attempts (kind, identifier, attempts, locked_until)
  values (p_kind, p_identifier, 1, null)
  on conflict (kind, identifier) do update set
    attempts = public.auth_attempts.attempts + 1,
    locked_until = case
      when public.auth_attempts.attempts + 1 >= 5 then now() + interval '15 minutes'
      else public.auth_attempts.locked_until end,
    updated_at = now();
end;
$$;

-- Best single deal for an order (never stacks). Day mask: Mon=1..Sun=64.
create or replace function public.fn_best_deal(
  p_business_id uuid, p_items jsonb, p_subtotal numeric
) returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  d record;
  best_discount numeric := 0;
  best_id uuid := null;
  dow int := extract(dow from now());
  bit int := 1 << ((dow + 6) % 7);
  disc numeric;
  it jsonb;
  need_qty numeric; have_qty numeric;
  combo_sum numeric;
begin
  for d in
    select * from public.deals
    where business_id = p_business_id and active
      and (day_mask & bit) <> 0
      and (start_time is null or localtime >= start_time)
      and (end_time is null or localtime <= end_time)
  loop
    disc := 0;
    if d.kind = 'percent' then
      disc := p_subtotal * d.value / 100;
    elsif d.kind = 'rupees' then
      disc := least(d.value, p_subtotal);
    elsif d.kind = 'bogo' then
      select sum((x->>'qty')::numeric) into have_qty
      from jsonb_array_elements(p_items) x
      where (x->>'product_id')::uuid = d.product_id;
      if have_qty is not null and have_qty >= 2 then
        select price into disc from public.products where id = d.product_id;
        disc := floor(have_qty / 2) * coalesce(disc, 0);
      end if;
    elsif d.kind = 'combo' then
      combo_sum := 0;
      for it in select * from jsonb_array_elements(d.combo_items) loop
        select sum((x->>'qty')::numeric) into have_qty
        from jsonb_array_elements(p_items) x
        where (x->>'product_id')::uuid = (it->>'product_id')::uuid;
        need_qty := (it->>'qty')::numeric;
        if have_qty is null or have_qty < need_qty then combo_sum := -1; exit; end if;
        combo_sum := combo_sum + need_qty * (
          select price from public.products where id = (it->>'product_id')::uuid
        );
      end loop;
      if combo_sum > 0 then disc := greatest(combo_sum - d.value, 0); end if;
    end if;
    if disc > best_discount then best_discount := disc; best_id := d.id; end if;
  end loop;
  return jsonb_build_object('deal_id', best_id, 'discount', round(best_discount, 2));
end;
$$;

-- PLACE ORDER — server prices, server costs, best deal, tax, stock, KOT.
-- p_items: [{product_id, qty}]  p_payments: [{method, amount, reference?}]
-- Client-sent prices/totals are NOT accepted (no such parameters exist).
create or replace function public.place_order(
  p_business_id uuid, p_branch_id uuid, p_type text, p_table_id uuid,
  p_items jsonb, p_payments jsonb, p_waiter text default null,
  p_customer_id uuid default null, p_pay_full boolean default false,
  p_delivery_boy text default null,
  p_delivery_address text default null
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
  pay_amount numeric;
  ing record;
  udhaar_total numeric := 0;
  -- 013: delivery boy name, stored in orders.rider_name (column predates 013).
  v_rider text := nullif(btrim(coalesce(p_delivery_boy, '')), '');
  v_address text := nullif(btrim(coalesce(p_delivery_address, '')), '');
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
     subtotal, discount, deal_id, tax, total, cost_total, waiter_name, rider_name, delivery_address, created_by)
  values
    (p_business_id, p_branch_id, p_table_id, order_no, p_type, 'open',
     subtotal, discount, (deal->>'deal_id')::uuid, tax, total, cost_total,
     p_waiter, v_rider, v_address, auth.uid())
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

  -- Table is occupied from now on (waiter recorded with it).
  if p_table_id is not null then
    update public.pos_tables set status = 'occupied',
      waiter_name = coalesce(p_waiter, waiter_name)
      where id = p_table_id and business_id = p_business_id;
  end if;

  -- Payments: whitelist only; paid status derives from these rows.
  -- FULL-PAYMENT (007): the client sends ONE payment with pay_full=true
  -- and the server records it at the SERVER total. The client-side amount
  -- is only a pre-tax estimate (no tax, no deal) and must never be stored
  -- as the paid amount — that left every cash order "open" with Baaki.
  if p_pay_full then
    if jsonb_array_length(coalesce(p_payments, '[]'::jsonb)) < 1 then
      raise exception 'invalid_payment_amount';
    end if;
    pay := p_payments->0;
    if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
      raise exception 'invalid_payment_method';
    end if;
    insert into public.payments (order_id, method, amount, reference)
      values (order_id, pay->>'method', total, pay->>'reference');
    paid := total;
    if (pay->>'method') = 'udhaar' then udhaar_total := total; end if;
  else
    for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
      if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
        raise exception 'invalid_payment_method';
      end if;
      if (pay->>'amount')::numeric <= 0 then raise exception 'invalid_payment_amount'; end if;
      pay_amount := (pay->>'amount')::numeric;
      insert into public.payments (order_id, method, amount, reference)
        values (order_id, pay->>'method', pay_amount, pay->>'reference');
      paid := paid + pay_amount;
      if (pay->>'method') = 'udhaar' then udhaar_total := udhaar_total + pay_amount; end if;
    end loop;
  end if;
  if paid >= total then
    update public.orders set status = 'paid' where id = order_id;
  end if;

  -- Udhaar MUST belong to a customer: verify + write the ledger debit so
  -- the customer's balance shows what they owe for this order.
  if udhaar_total > 0 then
    if p_customer_id is null then
      raise exception 'udhaar_customer_required';
    end if;
    if not exists (select 1 from public.customers
                   where id = p_customer_id and business_id = p_business_id) then
      raise exception 'customer_not_found';
    end if;
    insert into public.customer_ledger (business_id, customer_id, order_id, kind, amount, note)
      values (p_business_id, p_customer_id, order_id, 'debit', udhaar_total,
              'Udhaar — Order #' || order_no);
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
    'total', total, 'paid', paid, 'rider_name', v_rider,
    'delivery_address', v_address,
    'status', case when paid >= total then 'paid' else 'open' end
  );
end;
$$;

-- VOID ORDER — restores stock EXACTLY (items + recipe ingredients).
create or replace function public.void_order(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  o record;
  li record;
  ing record;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not public.fn_is_owner(o.business_id) then
    raise exception 'Order not found in this business.';
  end if;
  if o.status = 'voided' then return false; end if;

  for li in select * from public.order_items where order_id = p_order_id loop
    update public.products set stock = stock + li.qty
      where id = li.product_id and track_stock;
    for ing in select * from public.recipes where product_id = li.product_id loop
      update public.products set stock = stock + ing.qty * li.qty
        where id = ing.ingredient_product_id and track_stock;
    end loop;
  end loop;
  -- A voided order never happened: reverse its Udhaar ledger entry too.
  delete from public.customer_ledger where order_id = p_order_id;
  update public.orders set status = 'voided' where id = p_order_id;
  -- Free the table when nothing else open/paid remains on it.
  if o.table_id is not null then
    update public.pos_tables set status = 'free', waiter_name = null
      where id = o.table_id
        and not exists (select 1 from public.orders
                        where table_id = o.table_id and status in ('open', 'paid')
                          and id <> p_order_id);
  end if;
  insert into public.activity_log (business_id, action, detail)
    values (o.business_id, 'order_voided', jsonb_build_object('order_id', p_order_id));
  return true;
end;
$$;

-- RECORD PAYMENT — whitelist method; order flips to paid only from real rows.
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
  insert into public.payments (order_id, method, amount, reference)
    values (p_order_id, p_method, p_amount, p_reference);
  if p_method = 'udhaar' then
    insert into public.customer_ledger (business_id, customer_id, order_id, kind, amount, note)
      values (o.business_id, p_customer_id, p_order_id, 'debit', p_amount,
              'Udhaar — Order #' || o.order_no);
  end if;
  select coalesce(sum(amount), 0) into paid from public.payments where order_id = p_order_id;
  if paid >= o.total then
    update public.orders set status = 'paid' where id = p_order_id;
  end if;
  return jsonb_build_object('paid_total', paid, 'order_total', o.total,
    'status', case when paid >= o.total then 'paid' else 'open' end);
end;
$$;

-- STAFF PIN — verified server-side only; the hash never leaves the server.
create or replace function public.verify_staff_pin(p_business_id uuid, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  s record;
begin
  if public.fn_is_locked('pin', p_business_id::text) then
    raise exception 'pin_locked';
  end if;
  select * into s from public.staff
    where business_id = p_business_id and active and pin_hash is not null;
  -- NOTE: one PIN per business in this scaffold (owner/manager PIN).
  -- Per-staff PINs: pass p_staff_id too (Phase 2).
  if found and s.pin_hash = crypt(p_pin, s.pin_hash) then
    perform public.fn_record_attempt('pin', p_business_id::text, true);
    return jsonb_build_object('ok', true, 'staff_id', s.id, 'role', s.role);
  end if;
  perform public.fn_record_attempt('pin', p_business_id::text, false);
  return jsonb_build_object('ok', false);
end;
$$;

-- ADMIN LOGIN — issues a random token; only its SHA-256 hash is stored.
create or replace function public.admin_login(p_username text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  a record;
  token text;
begin
  if public.fn_is_locked('admin', p_username) then
    raise exception 'admin_locked';
  end if;
  select * into a from public.admin_auth where username = p_username;
  if found and a.password_hash = crypt(p_password, a.password_hash) then
    perform public.fn_record_attempt('admin', p_username, true);
    token := encode(gen_random_bytes(32), 'hex');
    insert into public.admin_sessions (admin_id, token_hash, expires_at)
      values (a.id, encode(digest(token, 'sha256'), 'hex'), now() + interval '8 hours');
    return jsonb_build_object('ok', true, 'token', token);
  end if;
  perform public.fn_record_attempt('admin', p_username, false);
  return jsonb_build_object('ok', false);
end;
$$;

create or replace function public.admin_verify_token(p_token text)
returns uuid language sql stable security definer set search_path = public, extensions as $$
  select admin_id from public.admin_sessions
  where token_hash = encode(digest(p_token, 'sha256'), 'hex')
    and expires_at > now()
  limit 1;
$$;

-- ADMIN: freeze / unfreeze / suspend a client (token re-verified server-side).
create or replace function public.admin_set_business_access(
  p_token text, p_business_id uuid, p_status text
) returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  if p_status not in ('trial','active','frozen','suspended') then
    raise exception 'invalid_status';
  end if;
  update public.businesses set status = p_status where id = p_business_id;
  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'admin_access_change',
      jsonb_build_object('status', p_status, 'admin_id', admin_id));
  return true;
end;
$$;

-- PUBLIC SCHOOL SITE — minimal endpoint only (announcements, class names,
-- counts). No student/parent personal data reaches an unauthenticated browser.
create or replace function public.get_public_school_site(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  b record;
begin
  select * into b from public.businesses
    where slug = p_slug and mode in ('school','academy');
  if not found then raise exception 'school_not_found'; end if;
  return jsonb_build_object(
    'name', b.name,
    'announcements', coalesce((
      select jsonb_agg(jsonb_build_object('title', title, 'body', body, 'created_at', created_at))
      from (select * from public.announcements
        where business_id = b.id order by created_at desc limit 10) a
    ), '[]'::jsonb),
    'classes', coalesce((
      select jsonb_agg(distinct class) from public.students where business_id = b.id
    ), '[]'::jsonb),
    'counts', jsonb_build_object(
      'students', (select count(*) from public.students where business_id = b.id),
      'teachers', (select count(*) from public.teachers where business_id = b.id),
      'rooms', (select count(*) from public.rooms where business_id = b.id)
    )
  );
end;
$$;

-- PUBLIC ONLINE ADMISSION — creates a PENDING admission for the office.
create or replace function public.submit_admission(
  p_business_id uuid, p_student_name text, p_father_name text, p_class text,
  p_phone text, p_email text, p_address text
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  id uuid;
begin
  if length(trim(coalesce(p_student_name, ''))) < 2 then
    raise exception 'invalid_name';
  end if;
  if p_class is null or length(trim(p_class)) = 0 then
    raise exception 'invalid_class';
  end if;
  insert into public.admissions
    (business_id, student_name, father_name, class, phone, email, address)
    values (p_business_id, p_student_name, p_father_name, p_class, p_phone, p_email, p_address)
    returning admissions.id into id;
  return jsonb_build_object('ok', true, 'admission_id', id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security — ON for every table. Default: deny.
-- Owner access = the Auth user who owns the business. Admin access happens
-- ONLY inside SECURITY DEFINER functions (token-verified) — there are no
-- direct admin policies, so no client can ever read admin_auth/sessions.
-- Public data (school website, admissions) goes through the functions above,
-- never through direct table reads.
-- ---------------------------------------------------------------------------
alter table public.admin_auth enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.auth_attempts enable row level security;
alter table public.businesses enable row level security;
alter table public.branches enable row level security;
alter table public.staff enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.recipes enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.supplier_payments enable row level security;
alter table public.customers enable row level security;
alter table public.customer_ledger enable row level security;
alter table public.loyalty_points enable row level security;
alter table public.pos_tables enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.kot_tickets enable row level security;
alter table public.deals enable row level security;
alter table public.shifts enable row level security;
alter table public.activity_log enable row level security;
alter table public.appointments enable row level security;
alter table public.lab_tests enable row level security;
alter table public.lab_reports enable row level security;
alter table public.leads enable row level security;
alter table public.whatsapp_orders enable row level security;
alter table public.deliveries enable row level security;
alter table public.families enable row level security;
alter table public.students enable row level security;
alter table public.fee_heads enable row level security;
alter table public.fee_plans enable row level security;
alter table public.fee_vouchers enable row level security;
alter table public.fee_collections enable row level security;
alter table public.exams enable row level security;
alter table public.exam_results enable row level security;
alter table public.attendance enable row level security;
alter table public.teachers enable row level security;
alter table public.school_ledger enable row level security;
alter table public.stationery enable row level security;
alter table public.announcements enable row level security;
alter table public.homework enable row level security;
alter table public.notifications enable row level security;
alter table public.admissions enable row level security;
alter table public.rooms enable row level security;
alter table public.timetable enable row level security;

-- Businesses: owner reads/updates own row; inserts only as self (the
-- fn_business_defaults trigger forces status='trial' + 7-day trial).
create policy "businesses: owner select" on public.businesses
  for select using (owner_id = auth.uid());
create policy "businesses: owner insert" on public.businesses
  for insert with check (owner_id = auth.uid());
create policy "businesses: owner update" on public.businesses
  for update using (owner_id = auth.uid());

-- Generic owner policies for every table that carries business_id.
-- (One block per table — explicit beats clever here; a missing policy = deny.)
create policy "branches: owner" on public.branches
  for all using (public.fn_is_owner(business_id));
create policy "staff: owner" on public.staff
  for all using (public.fn_is_owner(business_id));
create policy "categories: owner" on public.categories
  for all using (public.fn_is_owner(business_id));
create policy "products: owner" on public.products
  for all using (public.fn_is_owner(business_id));
create policy "recipes: owner" on public.recipes
  for all using (public.fn_is_owner((select business_id from public.products p where p.id = recipes.product_id)));
create policy "suppliers: owner" on public.suppliers
  for all using (public.fn_is_owner(business_id));
create policy "purchases: owner" on public.purchases
  for all using (public.fn_is_owner(business_id));
create policy "supplier_payments: owner" on public.supplier_payments
  for all using (public.fn_is_owner(business_id));
create policy "customers: owner" on public.customers
  for all using (public.fn_is_owner(business_id));
create policy "customer_ledger: owner" on public.customer_ledger
  for all using (public.fn_is_owner(business_id));
create policy "loyalty_points: owner" on public.loyalty_points
  for all using (public.fn_is_owner(business_id));
create policy "pos_tables: owner" on public.pos_tables
  for all using (public.fn_is_owner(business_id));
create policy "orders: owner" on public.orders
  for all using (public.fn_is_owner(business_id));
-- Payments / KOT are written ONLY by the server functions (place_order,
-- record_payment) — the client may read its own rows but never insert them,
-- so a fake "paid" row can never be created from the browser.
create policy "payments: owner read" on public.payments
  for select using (exists (
    select 1 from public.orders o
    where o.id = payments.order_id and public.fn_is_owner(o.business_id)));
create policy "kot_tickets: owner read" on public.kot_tickets
  for select using (exists (
    select 1 from public.orders o
    where o.id = kot_tickets.order_id and public.fn_is_owner(o.business_id)));
create policy "deals: owner" on public.deals
  for all using (public.fn_is_owner(business_id));
create policy "shifts: owner" on public.shifts
  for all using (public.fn_is_owner(business_id));
create policy "activity_log: owner read" on public.activity_log
  for select using (public.fn_is_owner(business_id));
create policy "appointments: owner" on public.appointments
  for all using (public.fn_is_owner(business_id));
create policy "lab_tests: owner" on public.lab_tests
  for all using (public.fn_is_owner(business_id));
create policy "lab_reports: owner" on public.lab_reports
  for all using (public.fn_is_owner(business_id));
create policy "leads: owner" on public.leads
  for all using (public.fn_is_owner(business_id));
create policy "whatsapp_orders: owner" on public.whatsapp_orders
  for all using (public.fn_is_owner(business_id));
create policy "deliveries: owner" on public.deliveries
  for all using (public.fn_is_owner(business_id));

-- Nested rows are reached through their parent (no direct client writes):
-- order_items + purchase_items + fee_collections + exam_results.
create policy "order_items: owner" on public.order_items
  for select using (exists (
    select 1 from public.orders o
    where o.id = order_items.order_id and public.fn_is_owner(o.business_id)));
create policy "purchase_items: owner" on public.purchase_items
  for select using (exists (
    select 1 from public.purchases p
    where p.id = purchase_items.purchase_id and public.fn_is_owner(p.business_id)));
create policy "fee_collections: owner" on public.fee_collections
  for select using (exists (
    select 1 from public.fee_vouchers v
    where v.id = fee_collections.voucher_id and public.fn_is_owner(v.business_id)));
create policy "exam_results: owner" on public.exam_results
  for select using (exists (
    select 1 from public.exams e
    where e.id = exam_results.exam_id and public.fn_is_owner(e.business_id)));

-- School tables.
create policy "families: owner" on public.families
  for all using (public.fn_is_owner(business_id));
create policy "students: owner" on public.students
  for all using (public.fn_is_owner(business_id));
create policy "fee_heads: owner" on public.fee_heads
  for all using (public.fn_is_owner(business_id));
create policy "fee_plans: owner" on public.fee_plans
  for all using (public.fn_is_owner(business_id));
create policy "fee_vouchers: owner" on public.fee_vouchers
  for all using (public.fn_is_owner(business_id));
create policy "exams: owner" on public.exams
  for all using (public.fn_is_owner(business_id));
create policy "attendance: owner" on public.attendance
  for all using (public.fn_is_owner(business_id));
create policy "teachers: owner" on public.teachers
  for all using (public.fn_is_owner(business_id));
create policy "school_ledger: owner" on public.school_ledger
  for all using (public.fn_is_owner(business_id));
create policy "stationery: owner" on public.stationery
  for all using (public.fn_is_owner(business_id));
create policy "announcements: owner" on public.announcements
  for all using (public.fn_is_owner(business_id));
create policy "homework: owner" on public.homework
  for all using (public.fn_is_owner(business_id));
create policy "notifications: owner" on public.notifications
  for all using (public.fn_is_owner(business_id));
create policy "admissions: owner" on public.admissions
  for all using (public.fn_is_owner(business_id));
create policy "rooms: owner" on public.rooms
  for all using (public.fn_is_owner(business_id));
create policy "timetable: owner" on public.timetable
  for all using (public.fn_is_owner(business_id));

-- Views must respect RLS (security_invoker) — otherwise a direct view read
-- would bypass the table policies above.
alter view public.v_fee_outstanding set (security_invoker = true);
alter view public.v_merit_list set (security_invoker = true);
alter view public.v_school_growth set (security_invoker = true);

-- ---------------------------------------------------------------------------
-- Storage: business logos — images only, public bucket `logos`.
-- If this block errors in the SQL editor, create the bucket by hand:
-- Storage -> New bucket -> name `logos`, Public ON — then re-run this block.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('logos', 'logos', true)
on conflict (id) do nothing;

create policy "logos: public read" on storage.objects
  for select using (bucket_id = 'logos');

create policy "logos: owner upload images only" on storage.objects
  for insert with check (
    bucket_id = 'logos'
    and auth.role() = 'authenticated'
    and storage.extension(name) in ('jpg', 'jpeg', 'png', 'webp')
  );

-- ---------------------------------------------------------------------------
-- DONE. Next: run supabase/seed.sql, then set up the admin login (README § Admin):
--   insert into public.admin_auth (username, password_hash)
--   values ('admin', crypt('CHOOSE_A_STRONG_PASSWORD_HERE', gen_salt('bf')));
-- Type YOUR OWN password in the SQL editor — never in chat, never in a file.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 002 — Owner quick-PIN login (2026-12-01). Same as
-- supabase/migrations/002_owner_quick_pin.sql — kept here for fresh deploys.
-- Flow: signup -> first email login -> set 6-digit PIN on Dashboard ->
-- bookmarkable link #/pin/<slug> asks ONLY for the PIN.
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
        and status <> 'voided'
    ), 0),
    'orders_today', (
      select count(*) from public.orders
      where business_id = v_business_id and created_at >= date_trunc('day', now())
        and status <> 'voided'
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

-- ---------------------------------------------------------------------------
-- 004 — place_order ambiguous-column fix + public admission by slug
-- (2026-12-01). Same as supabase/migrations/004_place_order_fix_and_admission_by_slug.sql
-- — kept here for fresh deploys.
-- ---------------------------------------------------------------------------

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
  p_items jsonb, p_payments jsonb, p_waiter text default null,
  p_customer_id uuid default null, p_pay_full boolean default false,
  p_delivery_boy text default null,
  p_delivery_address text default null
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
  pay_amount numeric;
  ing record;
  udhaar_total numeric := 0;
  -- 013: delivery boy name, stored in orders.rider_name (column predates 013).
  v_rider text := nullif(btrim(coalesce(p_delivery_boy, '')), '');
  v_address text := nullif(btrim(coalesce(p_delivery_address, '')), '');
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
     subtotal, discount, deal_id, tax, total, cost_total, waiter_name, rider_name, delivery_address, created_by)
  values
    (p_business_id, p_branch_id, p_table_id, order_no, p_type, 'open',
     subtotal, discount, (deal->>'deal_id')::uuid, tax, total, cost_total,
     p_waiter, v_rider, v_address, auth.uid())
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

  -- Table is occupied from now on (waiter recorded with it).
  if p_table_id is not null then
    update public.pos_tables set status = 'occupied',
      waiter_name = coalesce(p_waiter, waiter_name)
      where id = p_table_id and business_id = p_business_id;
  end if;

  -- Payments: whitelist only; paid status derives from these rows.
  -- FULL-PAYMENT (007): the client sends ONE payment with pay_full=true
  -- and the server records it at the SERVER total. The client-side amount
  -- is only a pre-tax estimate (no tax, no deal) and must never be stored
  -- as the paid amount — that left every cash order "open" with Baaki.
  if p_pay_full then
    if jsonb_array_length(coalesce(p_payments, '[]'::jsonb)) < 1 then
      raise exception 'invalid_payment_amount';
    end if;
    pay := p_payments->0;
    if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
      raise exception 'invalid_payment_method';
    end if;
    insert into public.payments (order_id, method, amount, reference)
      values (order_id, pay->>'method', total, pay->>'reference');
    paid := total;
    if (pay->>'method') = 'udhaar' then udhaar_total := total; end if;
  else
    for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
      if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
        raise exception 'invalid_payment_method';
      end if;
      if (pay->>'amount')::numeric <= 0 then raise exception 'invalid_payment_amount'; end if;
      pay_amount := (pay->>'amount')::numeric;
      insert into public.payments (order_id, method, amount, reference)
        values (order_id, pay->>'method', pay_amount, pay->>'reference');
      paid := paid + pay_amount;
      if (pay->>'method') = 'udhaar' then udhaar_total := udhaar_total + pay_amount; end if;
    end loop;
  end if;
  if paid >= total then
    update public.orders set status = 'paid' where id = order_id;
  end if;

  -- Udhaar MUST belong to a customer: verify + write the ledger debit so
  -- the customer's balance shows what they owe for this order.
  if udhaar_total > 0 then
    if p_customer_id is null then
      raise exception 'udhaar_customer_required';
    end if;
    if not exists (select 1 from public.customers
                   where id = p_customer_id and business_id = p_business_id) then
      raise exception 'customer_not_found';
    end if;
    insert into public.customer_ledger (business_id, customer_id, order_id, kind, amount, note)
      values (p_business_id, p_customer_id, order_id, 'debit', udhaar_total,
              'Udhaar — Order #' || order_no);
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
    'total', total, 'paid', paid, 'rider_name', v_rider,
    'delivery_address', v_address,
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

-- ---------------------------------------------------------------------------
-- 005 — Admin stats + live presence + admin-set client password/PIN +
-- login-as-client (2026-12-01). Same as supabase/migrations/005_admin_stats_and_client_access.sql
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 006 — Owner RLS policies + grants for the logged-in POS (2026-12-01).
-- Same as supabase/migrations/006_owner_rls_policies.sql
-- ---------------------------------------------------------------------------
-- ---------------------------------------------------------------------------

-- Grants to `authenticated` (anon: none — public pages use RPCs).
grant select, insert, update on public.businesses to authenticated;
grant select on public.branches to authenticated;
grant select, insert, update on public.staff to authenticated;
grant select on public.categories to authenticated;
grant select, insert, update on public.products to authenticated;
grant select on public.suppliers to authenticated;
grant select on public.purchases to authenticated;
grant select on public.supplier_payments to authenticated;
grant select, insert on public.customers to authenticated;
grant select on public.pos_tables to authenticated;
grant select on public.orders to authenticated;
grant select, insert on public.customer_ledger to authenticated;
grant select on public.loyalty_points to authenticated;
grant select, insert, update on public.deals to authenticated;
grant select on public.shifts to authenticated;
grant select on public.activity_log to authenticated;
grant select on public.appointments to authenticated;
grant select on public.lab_tests to authenticated;
grant select on public.lab_reports to authenticated;
grant select on public.leads to authenticated;
grant select on public.whatsapp_orders to authenticated;
grant select on public.deliveries to authenticated;
grant select on public.families to authenticated;
grant select, insert on public.students to authenticated;
grant select, insert on public.fee_heads to authenticated;
grant select on public.fee_plans to authenticated;
grant select on public.fee_vouchers to authenticated;
grant select on public.exams to authenticated;
grant select on public.attendance to authenticated;
grant select, insert on public.teachers to authenticated;
grant select on public.school_ledger to authenticated;
grant select on public.stationery to authenticated;
grant select on public.announcements to authenticated;
grant select on public.homework to authenticated;
grant select on public.notifications to authenticated;
grant select on public.admissions to authenticated;
grant select on public.rooms to authenticated;
grant select on public.timetable to authenticated;
grant select on public.order_items to authenticated;
grant select on public.payments to authenticated;
grant select on public.kot_tickets to authenticated;
grant select on public.purchase_items to authenticated;
grant select on public.fee_collections to authenticated;
grant select on public.exam_results to authenticated;
grant select on public.recipes to authenticated;

-- Owner-only policies. `drop policy if exists` first: this file is
-- also embedded in schema.sql, so re-running must stay clean.
-- businesses
drop policy if exists "owner_read" on public.businesses;
create policy "owner_read" on public.businesses for select to authenticated using (owner_id = auth.uid());
drop policy if exists "owner_insert" on public.businesses;
create policy "owner_insert" on public.businesses for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "owner_update" on public.businesses;
create policy "owner_update" on public.businesses for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- branches
drop policy if exists "owner_read" on public.branches;
create policy "owner_read" on public.branches for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- staff
drop policy if exists "owner_read" on public.staff;
create policy "owner_read" on public.staff for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_insert" on public.staff;
create policy "owner_insert" on public.staff for insert to authenticated with check (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_update" on public.staff;
create policy "owner_update" on public.staff for update to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid())) with check (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- categories
drop policy if exists "owner_read" on public.categories;
create policy "owner_read" on public.categories for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- products
drop policy if exists "owner_read" on public.products;
create policy "owner_read" on public.products for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_insert" on public.products;
create policy "owner_insert" on public.products for insert to authenticated with check (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_update" on public.products;
create policy "owner_update" on public.products for update to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid())) with check (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- suppliers
drop policy if exists "owner_read" on public.suppliers;
create policy "owner_read" on public.suppliers for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- purchases
drop policy if exists "owner_read" on public.purchases;
create policy "owner_read" on public.purchases for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- supplier_payments
drop policy if exists "owner_read" on public.supplier_payments;
create policy "owner_read" on public.supplier_payments for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- customers
drop policy if exists "owner_read" on public.customers;
create policy "owner_read" on public.customers for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_insert" on public.customers;
create policy "owner_insert" on public.customers for insert to authenticated with check (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- pos_tables
drop policy if exists "owner_read" on public.pos_tables;
create policy "owner_read" on public.pos_tables for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- orders
drop policy if exists "owner_read" on public.orders;
create policy "owner_read" on public.orders for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- customer_ledger
drop policy if exists "owner_read" on public.customer_ledger;
create policy "owner_read" on public.customer_ledger for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_insert" on public.customer_ledger;
create policy "owner_insert" on public.customer_ledger for insert to authenticated with check (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- loyalty_points
drop policy if exists "owner_read" on public.loyalty_points;
create policy "owner_read" on public.loyalty_points for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- deals
drop policy if exists "owner_read" on public.deals;
create policy "owner_read" on public.deals for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_insert" on public.deals;
create policy "owner_insert" on public.deals for insert to authenticated with check (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_update" on public.deals;
create policy "owner_update" on public.deals for update to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid())) with check (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- shifts
drop policy if exists "owner_read" on public.shifts;
create policy "owner_read" on public.shifts for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- activity_log
drop policy if exists "owner_read" on public.activity_log;
create policy "owner_read" on public.activity_log for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- appointments
drop policy if exists "owner_read" on public.appointments;
create policy "owner_read" on public.appointments for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- lab_tests
drop policy if exists "owner_read" on public.lab_tests;
create policy "owner_read" on public.lab_tests for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- lab_reports
drop policy if exists "owner_read" on public.lab_reports;
create policy "owner_read" on public.lab_reports for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- leads
drop policy if exists "owner_read" on public.leads;
create policy "owner_read" on public.leads for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- whatsapp_orders
drop policy if exists "owner_read" on public.whatsapp_orders;
create policy "owner_read" on public.whatsapp_orders for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- deliveries
drop policy if exists "owner_read" on public.deliveries;
create policy "owner_read" on public.deliveries for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- families
drop policy if exists "owner_read" on public.families;
create policy "owner_read" on public.families for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- students
drop policy if exists "owner_read" on public.students;
create policy "owner_read" on public.students for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_insert" on public.students;
create policy "owner_insert" on public.students for insert to authenticated with check (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- fee_heads
drop policy if exists "owner_read" on public.fee_heads;
create policy "owner_read" on public.fee_heads for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_insert" on public.fee_heads;
create policy "owner_insert" on public.fee_heads for insert to authenticated with check (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- fee_plans
drop policy if exists "owner_read" on public.fee_plans;
create policy "owner_read" on public.fee_plans for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- fee_vouchers
drop policy if exists "owner_read" on public.fee_vouchers;
create policy "owner_read" on public.fee_vouchers for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- exams
drop policy if exists "owner_read" on public.exams;
create policy "owner_read" on public.exams for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- attendance
drop policy if exists "owner_read" on public.attendance;
create policy "owner_read" on public.attendance for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- teachers
drop policy if exists "owner_read" on public.teachers;
create policy "owner_read" on public.teachers for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_insert" on public.teachers;
create policy "owner_insert" on public.teachers for insert to authenticated with check (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- school_ledger
drop policy if exists "owner_read" on public.school_ledger;
create policy "owner_read" on public.school_ledger for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- stationery
drop policy if exists "owner_read" on public.stationery;
create policy "owner_read" on public.stationery for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- announcements
drop policy if exists "owner_read" on public.announcements;
create policy "owner_read" on public.announcements for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- homework
drop policy if exists "owner_read" on public.homework;
create policy "owner_read" on public.homework for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- notifications
drop policy if exists "owner_read" on public.notifications;
create policy "owner_read" on public.notifications for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- admissions
drop policy if exists "owner_read" on public.admissions;
create policy "owner_read" on public.admissions for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- rooms
drop policy if exists "owner_read" on public.rooms;
create policy "owner_read" on public.rooms for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- timetable
drop policy if exists "owner_read" on public.timetable;
create policy "owner_read" on public.timetable for select to authenticated using (business_id in (select id from public.businesses where owner_id = auth.uid()));

-- order_items
drop policy if exists "owner_read" on public.order_items;
create policy "owner_read" on public.order_items for select to authenticated using (order_id in (select id from public.orders where business_id in (select id from public.businesses where owner_id = auth.uid())));

-- payments
drop policy if exists "owner_read" on public.payments;
create policy "owner_read" on public.payments for select to authenticated using (order_id in (select id from public.orders where business_id in (select id from public.businesses where owner_id = auth.uid())));

-- kot_tickets
drop policy if exists "owner_read" on public.kot_tickets;
create policy "owner_read" on public.kot_tickets for select to authenticated using (order_id in (select id from public.orders where business_id in (select id from public.businesses where owner_id = auth.uid())));

-- purchase_items
drop policy if exists "owner_read" on public.purchase_items;
create policy "owner_read" on public.purchase_items for select to authenticated using (purchase_id in (select id from public.purchases where business_id in (select id from public.businesses where owner_id = auth.uid())));

-- fee_collections
drop policy if exists "owner_read" on public.fee_collections;
create policy "owner_read" on public.fee_collections for select to authenticated using (voucher_id in (select id from public.fee_vouchers where business_id in (select id from public.businesses where owner_id = auth.uid())));

-- exam_results
drop policy if exists "owner_read" on public.exam_results;
create policy "owner_read" on public.exam_results for select to authenticated using (exam_id in (select id from public.exams where business_id in (select id from public.businesses where owner_id = auth.uid())));

-- recipes
drop policy if exists "owner_read" on public.recipes;
create policy "owner_read" on public.recipes for select to authenticated using (product_id in (select id from public.products where business_id in (select id from public.businesses where owner_id = auth.uid())));

-- ============================================================================
-- 008 — Pakistani Chart of Accounts (2026-12-02).
-- Same as supabase/migrations/008_chart_of_accounts.sql (sections 1-5).
-- The demo-seed DO block is NOT here: businesses do not exist yet at
-- schema load time — migration 008 seeds alis-cafe + bright-future-school.
-- ============================================================================
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.chart_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  code text not null,
  name text not null,
  type text not null check (type in ('asset', 'liability', 'equity', 'income', 'expense')),
  parent_id uuid references public.chart_accounts (id) on delete set null,
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, code)
);

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  entry_no int not null,
  entry_date date not null default current_date,
  narration text,
  is_opening boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (business_id, entry_no)
);

create table if not exists public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.journal_entries (id) on delete cascade,
  account_id uuid not null references public.chart_accounts (id) on delete restrict,
  debit numeric(14, 2) not null default 0 check (debit >= 0),
  credit numeric(14, 2) not null default 0 check (credit >= 0),
  check (debit = 0 or credit = 0),
  check (debit > 0 or credit > 0)
);

create index if not exists journal_entries_business_date_idx
  on public.journal_entries (business_id, entry_date);
create index if not exists journal_lines_entry_idx
  on public.journal_lines (entry_id);
create index if not exists journal_lines_account_idx
  on public.journal_lines (account_id);

-- ---------------------------------------------------------------------------
-- 2. Balance enforcement — DEFERRABLE constraint trigger.
-- Fires at transaction commit, so the RPC (which inserts the entry + ALL
-- its lines in one transaction) passes, while any direct single-line insert
-- that leaves an entry unbalanced fails. Deleting the whole entry cascades
-- its lines away, leaving zero rows for that entry (0 = 0, passes).
-- ---------------------------------------------------------------------------
create or replace function public.fn_journal_lines_balanced()
returns trigger language plpgsql set search_path = public, extensions as $$
declare
  eid uuid;
  d numeric;
  c numeric;
begin
  eid := coalesce(new.entry_id, old.entry_id);
  select coalesce(sum(debit), 0), coalesce(sum(credit), 0) into d, c
    from public.journal_lines where entry_id = eid;
  if d <> c then
    raise exception 'unbalanced_entry: debits % credits %', d, c;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists trg_journal_lines_balanced on public.journal_lines;
create constraint trigger trg_journal_lines_balanced
  after insert or update or delete on public.journal_lines
  deferrable initially deferred
  for each row execute function public.fn_journal_lines_balanced();

-- ---------------------------------------------------------------------------
-- 3. Default Pakistani COA — internal seeder (no ownership check: it is
--    called by the migration DO block as the database owner) + public RPC
--    wrapper (ownership-checked, for the Accounts page).
--    33 heads: Assets 1010–1062, Liabilities 2010–2050, Equity 3010–3030,
--    Income 4010–4040, Expenses 5010–5080. No tax rates are invented here —
--    GST lives in businesses.branding.tax_rate (see place_order).
-- ---------------------------------------------------------------------------
create or replace function public.seed_chart_of_accounts_for(p_business_id uuid)
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  n int;
begin
  -- Top-level heads first (parents must exist before sub-heads resolve them).
  insert into public.chart_accounts (business_id, code, name, type, parent_id, is_system)
  values
    (p_business_id, '1010', 'Cash in Hand', 'asset', null, true),
    (p_business_id, '1020', 'Cash at Bank', 'asset', null, true),
    (p_business_id, '1030', 'Accounts Receivable / Udhaar', 'asset', null, true),
    (p_business_id, '1040', 'Inventory / Stock', 'asset', null, true),
    (p_business_id, '1050', 'Prepaid Expenses', 'asset', null, true),
    (p_business_id, '1060', 'Fixed Assets', 'asset', null, true),
    (p_business_id, '1070', 'Mobile Wallet — Easypaisa / JazzCash', 'asset', null, true),
    (p_business_id, '1080', 'Advances to Suppliers', 'asset', null, true),
    (p_business_id, '1090', 'Security Deposits', 'asset', null, true),
    (p_business_id, '2010', 'Accounts Payable', 'liability', null, true),
    (p_business_id, '2020', 'GST / Sales Tax Payable', 'liability', null, true),
    (p_business_id, '2030', 'Withholding Tax Payable', 'liability', null, true),
    (p_business_id, '2040', 'Salaries Payable', 'liability', null, true),
    (p_business_id, '2050', 'Loans / Borrowings', 'liability', null, true),
    (p_business_id, '2060', 'EOBI Payable', 'liability', null, true),
    (p_business_id, '2070', 'Provident Fund Payable', 'liability', null, true),
    (p_business_id, '2080', 'Advance from Customers', 'liability', null, true),
    (p_business_id, '2090', 'Income Tax Payable', 'liability', null, true),
    (p_business_id, '3010', 'Owner''s Capital', 'equity', null, true),
    (p_business_id, '3020', 'Drawings', 'equity', null, true),
    (p_business_id, '3030', 'Retained Earnings', 'equity', null, true),
    (p_business_id, '4010', 'Sales', 'income', null, true),
    (p_business_id, '4020', 'Sales Returns', 'income', null, true),
    (p_business_id, '4030', 'Service Income', 'income', null, true),
    (p_business_id, '4040', 'Other Income', 'income', null, true),
    (p_business_id, '4050', 'Delivery Charges Income', 'income', null, true),
    (p_business_id, '5010', 'Purchases', 'expense', null, true),
    (p_business_id, '5020', 'Purchase Returns', 'expense', null, true),
    (p_business_id, '5030', 'Salaries & Wages', 'expense', null, true),
    (p_business_id, '5040', 'Rent', 'expense', null, true),
    (p_business_id, '5050', 'Utilities', 'expense', null, true),
    (p_business_id, '5060', 'Marketing & Advertising', 'expense', null, true),
    (p_business_id, '5070', 'Repairs & Maintenance', 'expense', null, true),
    (p_business_id, '5080', 'Miscellaneous Expenses', 'expense', null, true),
    (p_business_id, '5090', 'Fuel & Transport', 'expense', null, true),
    (p_business_id, '5100', 'Bank Charges', 'expense', null, true),
    (p_business_id, '5110', 'Internet & Telephone', 'expense', null, true),
    (p_business_id, '5120', 'Printing & Stationery', 'expense', null, true),
    (p_business_id, '5130', 'Insurance', 'expense', null, true),
    (p_business_id, '5140', 'Depreciation', 'expense', null, true),
    (p_business_id, '5150', 'Legal & Professional Fees', 'expense', null, true),
    (p_business_id, '5160', 'Donations & Zakat', 'expense', null, true),
    (p_business_id, '5170', 'Bad Debts', 'expense', null, true),
    (p_business_id, '5180', 'Packaging', 'expense', null, true),
    (p_business_id, '5190', 'Staff Welfare', 'expense', null, true),
    (p_business_id, '5200', 'EOBI — Employer Contribution', 'expense', null, true)
  on conflict (business_id, code) do nothing;

  -- Sub-heads (parent resolved by code, same business).
  insert into public.chart_accounts (business_id, code, name, type, parent_id, is_system)
  select p_business_id, v.code, v.name, v.type,
    (select id from public.chart_accounts where business_id = p_business_id and code = v.parent_code),
    true
  from (values
    ('1011', 'Petty Cash', 'asset', '1010'),
    ('1021', 'Bank — Current Account', 'asset', '1020'),
    ('1022', 'Bank — Savings Account', 'asset', '1020'),
    ('1061', 'Furniture & Fixtures', 'asset', '1060'),
    ('1062', 'Equipment', 'asset', '1060'),
    ('1071', 'Easypaisa Wallet', 'asset', '1070'),
    ('1072', 'JazzCash Wallet', 'asset', '1070'),
    ('2021', 'Sales Tax on Services (PRA) Payable', 'liability', '2020'),
    ('5051', 'Electricity', 'expense', '5050'),
    ('5052', 'Gas', 'expense', '5050'),
    ('5053', 'Water', 'expense', '5050')
  ) as v(code, name, type, parent_code)
  on conflict (business_id, code) do nothing;

  select count(*) into n from public.chart_accounts
    where business_id = p_business_id and is_system;
  return n;
end $$;

revoke execute on function public.seed_chart_of_accounts_for(uuid) from public;

create or replace function public.seed_chart_of_accounts(p_business_id uuid)
returns integer language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.fn_is_owner(p_business_id) then
    raise exception 'business_not_found';
  end if;
  return public.seed_chart_of_accounts_for(p_business_id);
end $$;

-- ---------------------------------------------------------------------------
-- 4. post_journal_entry — the ONLY way to write a journal entry.
--    Validates everything first (access, ownership, line shape, account
--    belongs to this business and is active, debits = credits, total > 0),
--    then inserts the entry + all lines in one transaction. entry_no is
--    per-business sequential (same pattern as place_order's order_no).
--    p_lines: [{ "account_id": "<uuid>", "debit": 0, "credit": 0 }, ...]
-- ---------------------------------------------------------------------------
create or replace function public.post_journal_entry(
  p_business_id uuid, p_entry_date date, p_narration text, p_lines jsonb,
  p_is_opening boolean default false
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  acc jsonb := public.fn_check_access(p_business_id);
  entry_id uuid;
  entry_no int;
  ln jsonb;
  acct record;
  d numeric;
  c numeric;
  total_d numeric := 0;
  total_c numeric := 0;
  n int := 0;
begin
  if not (acc->>'allowed')::boolean then
    raise exception 'access_denied: %', acc->>'reason';
  end if;
  if not public.fn_is_owner(p_business_id) then
    raise exception 'business_not_found';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'invalid_lines';
  end if;

  for ln in select * from jsonb_array_elements(p_lines) loop
    n := n + 1;
    d := coalesce((ln->>'debit')::numeric, 0);
    c := coalesce((ln->>'credit')::numeric, 0);
    if d < 0 or c < 0 then raise exception 'negative_amount'; end if;
    if (d > 0 and c > 0) or (d = 0 and c = 0) then
      raise exception 'invalid_line_amount';
    end if;
    select * into acct from public.chart_accounts
      where id = (ln->>'account_id')::uuid
        and business_id = p_business_id and is_active;
    if not found then raise exception 'account_not_found'; end if;
    total_d := total_d + d;
    total_c := total_c + c;
  end loop;

  if n < 2 then raise exception 'min_two_lines'; end if;
  if total_d <> total_c or total_d = 0 then
    raise exception 'unbalanced_entry';
  end if;

  select coalesce(max(journal_entries.entry_no), 0) + 1 into entry_no
    from public.journal_entries where business_id = p_business_id;

  insert into public.journal_entries
    (business_id, entry_no, entry_date, narration, is_opening, created_by)
  values
    (p_business_id, entry_no, coalesce(p_entry_date, current_date),
     nullif(p_narration, ''), p_is_opening, auth.uid())
  returning id into entry_id;

  for ln in select * from jsonb_array_elements(p_lines) loop
    insert into public.journal_lines (entry_id, account_id, debit, credit)
    values (entry_id, (ln->>'account_id')::uuid,
      coalesce((ln->>'debit')::numeric, 0),
      coalesce((ln->>'credit')::numeric, 0));
  end loop;

  return jsonb_build_object(
    'ok', true, 'entry_id', entry_id, 'entry_no', entry_no, 'total', total_d);
end $$;

-- ---------------------------------------------------------------------------
-- 5. RLS + grants (migration 006 pattern).
--    chart_accounts: the UI manages accounts directly (add / rename /
--    deactivate) — select + insert + update, owner-only, no DELETE.
--    journal_entries / journal_lines: select only — writes go through the
--    post_journal_entry RPC (SECURITY DEFINER, bypasses RLS).
--    anon: nothing.
-- ---------------------------------------------------------------------------
alter table public.chart_accounts enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;

grant select, insert, update on public.chart_accounts to authenticated;
grant select on public.journal_entries to authenticated;
grant select on public.journal_lines to authenticated;

drop policy if exists "owner_read" on public.chart_accounts;
create policy "owner_read" on public.chart_accounts for select to authenticated
  using (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_insert" on public.chart_accounts;
create policy "owner_insert" on public.chart_accounts for insert to authenticated
  with check (business_id in (select id from public.businesses where owner_id = auth.uid()));
drop policy if exists "owner_update" on public.chart_accounts;
create policy "owner_update" on public.chart_accounts for update to authenticated
  using (business_id in (select id from public.businesses where owner_id = auth.uid()))
  with check (business_id in (select id from public.businesses where owner_id = auth.uid()));

drop policy if exists "owner_read" on public.journal_entries;
create policy "owner_read" on public.journal_entries for select to authenticated
  using (business_id in (select id from public.businesses where owner_id = auth.uid()));

drop policy if exists "owner_read" on public.journal_lines;
create policy "owner_read" on public.journal_lines for select to authenticated
  using (entry_id in (select id from public.journal_entries
    where business_id in (select id from public.businesses where owner_id = auth.uid())));


-- ============================================================================
-- 011 — Rebuild fixes (2026-12-02).
-- Same as supabase/migrations/011_demo_profile_completeness.sql (§1-7 +
-- §9: payments.customer_id, loyalty helpers, place_order / record_payment /
-- void_order re-applies, student reg_no trigger, admin_set_business_access
-- existence check, admin_stats voided exclusion). The demo-data UPDATEs
-- (§8) are NOT here: businesses do not exist yet at schema load time —
-- migration 011 applies them live and seed.sql carries the matching values.
-- ============================================================================

alter table public.payments
  add column if not exists customer_id uuid references public.customers (id) on delete set null;

create or replace function public.fn_deduct_loyalty_points(
  p_business_id uuid, p_customer_id uuid, p_amount numeric
) returns int language plpgsql security definer set search_path = public, extensions as $$
declare
  v_points int;
  v_need int;
begin
  if p_customer_id is null then
    raise exception 'points_customer_required';
  end if;
  if not exists (select 1 from public.customers
                 where id = p_customer_id and business_id = p_business_id) then
    raise exception 'customer_not_found';
  end if;
  v_need := ceil(p_amount)::int;
  if v_need <= 0 then return 0; end if;
  select points into v_points from public.loyalty_points
    where business_id = p_business_id and customer_id = p_customer_id;
  if coalesce(v_points, 0) < v_need then
    raise exception 'insufficient_points: %', v_need;
  end if;
  insert into public.loyalty_points (business_id, customer_id, points)
    values (p_business_id, p_customer_id, coalesce(v_points, 0) - v_need)
    on conflict (business_id, customer_id) do update
      set points = excluded.points, updated_at = now();
  return v_need;
end;
$$;

create or replace function public.fn_credit_loyalty_points(
  p_business_id uuid, p_customer_id uuid, p_points int
) returns int language plpgsql security definer set search_path = public, extensions as $$
declare
  v_new int;
begin
  if p_customer_id is null or p_points is null or p_points <= 0 then return 0; end if;
  insert into public.loyalty_points (business_id, customer_id, points)
    values (p_business_id, p_customer_id, p_points)
    on conflict (business_id, customer_id) do update
      set points = public.loyalty_points.points + excluded.points, updated_at = now()
    returning public.loyalty_points.points into v_new;
  if v_new is null then
    select points into v_new from public.loyalty_points
      where business_id = p_business_id and customer_id = p_customer_id;
  end if;
  return coalesce(v_new, 0);
end;
$$;

create or replace function public.place_order(
  p_business_id uuid, p_branch_id uuid, p_type text, p_table_id uuid,
  p_items jsonb, p_payments jsonb, p_waiter text default null,
  p_customer_id uuid default null, p_pay_full boolean default false,
  p_delivery_boy text default null,
  p_delivery_address text default null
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
  pay_amount numeric;
  ing record;
  udhaar_total numeric := 0;
  -- 013: delivery boy name, stored in orders.rider_name (column predates 013).
  v_rider text := nullif(btrim(coalesce(p_delivery_boy, '')), '');
  v_address text := nullif(btrim(coalesce(p_delivery_address, '')), '');
begin
  if not (acc->>'allowed')::boolean then
    raise exception 'access_denied: %', acc->>'reason';
  end if;
  if not public.fn_is_owner(p_business_id) then
    raise exception 'business_not_found';
  end if;
  select mode, branding into b from public.businesses where id = p_business_id;
  tax_rate := coalesce((b.branding->>'tax_rate')::numeric, 0.05);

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

  select coalesce(max(orders.order_no), 0) + 1 into order_no
  from public.orders where business_id = p_business_id;

  insert into public.orders
    (business_id, branch_id, table_id, order_no, type, status,
     subtotal, discount, deal_id, tax, total, cost_total, waiter_name, rider_name, delivery_address, created_by)
  values
    (p_business_id, p_branch_id, p_table_id, order_no, p_type, 'open',
     subtotal, discount, (deal->>'deal_id')::uuid, tax, total, cost_total,
     p_waiter, v_rider, v_address, auth.uid())
  returning id into order_id;

  for it in select * from jsonb_array_elements(p_items) loop
    qty := (it->>'qty')::numeric;
    select * into prod from public.products
      where id = (it->>'product_id')::uuid and business_id = p_business_id;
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

  if p_table_id is not null then
    update public.pos_tables set status = 'occupied',
      waiter_name = coalesce(p_waiter, waiter_name)
      where id = p_table_id and business_id = p_business_id;
  end if;

  if p_pay_full then
    if jsonb_array_length(coalesce(p_payments, '[]'::jsonb)) < 1 then
      raise exception 'invalid_payment_amount';
    end if;
    pay := p_payments->0;
    if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
      raise exception 'invalid_payment_method';
    end if;
    if (pay->>'method') = 'points' then
      perform public.fn_deduct_loyalty_points(p_business_id, p_customer_id, total);
    end if;
    insert into public.payments (order_id, method, amount, reference, customer_id)
      values (order_id, pay->>'method', total, pay->>'reference',
              case when (pay->>'method') in ('udhaar', 'points') then p_customer_id end);
    paid := total;
    if (pay->>'method') = 'udhaar' then udhaar_total := total; end if;
  else
    for pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
      if (pay->>'method') not in ('cash','card','easypaisa','jazzcash','raast','udhaar','points') then
        raise exception 'invalid_payment_method';
      end if;
      if (pay->>'amount')::numeric <= 0 then raise exception 'invalid_payment_amount'; end if;
      pay_amount := (pay->>'amount')::numeric;
      if (pay->>'method') = 'points' then
        perform public.fn_deduct_loyalty_points(p_business_id, p_customer_id, pay_amount);
      end if;
      insert into public.payments (order_id, method, amount, reference, customer_id)
        values (order_id, pay->>'method', pay_amount, pay->>'reference',
                case when (pay->>'method') in ('udhaar', 'points') then p_customer_id end);
      paid := paid + pay_amount;
      if (pay->>'method') = 'udhaar' then udhaar_total := udhaar_total + pay_amount; end if;
    end loop;
  end if;
  if paid >= total then
    update public.orders set status = 'paid' where id = order_id;
  end if;

  if udhaar_total > 0 then
    if p_customer_id is null then
      raise exception 'udhaar_customer_required';
    end if;
    if not exists (select 1 from public.customers
                   where id = p_customer_id and business_id = p_business_id) then
      raise exception 'customer_not_found';
    end if;
    insert into public.customer_ledger (business_id, customer_id, order_id, kind, amount, note)
      values (p_business_id, p_customer_id, order_id, 'debit', udhaar_total,
              'Udhaar — Order #' || order_no);
  end if;

  if b.mode like 'restaurant%' then
    insert into public.kot_tickets (order_id) values (order_id);
  end if;

  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'order_placed',
      jsonb_build_object('order_id', order_id, 'total', total));

  return jsonb_build_object(
    'order_id', order_id, 'order_no', order_no,
    'subtotal', subtotal, 'discount', discount, 'tax', tax,
    'total', total, 'paid', paid, 'rider_name', v_rider,
    'delivery_address', v_address,
    'status', case when paid >= total then 'paid' else 'open' end
  );
end;
$$;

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

create or replace function public.void_order(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  o record;
  li record;
  ing record;
  pay record;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or not public.fn_is_owner(o.business_id) then
    raise exception 'Order not found in this business.';
  end if;
  if o.status = 'voided' then return false; end if;

  for li in select * from public.order_items where order_id = p_order_id loop
    update public.products set stock = stock + li.qty
      where id = li.product_id and track_stock;
    for ing in select * from public.recipes where product_id = li.product_id loop
      update public.products set stock = stock + ing.qty * li.qty
        where id = ing.ingredient_product_id and track_stock;
    end loop;
  end loop;
  delete from public.customer_ledger where order_id = p_order_id;
  for pay in select * from public.payments
             where order_id = p_order_id and method = 'points' and customer_id is not null loop
    perform public.fn_credit_loyalty_points(o.business_id, pay.customer_id, ceil(pay.amount)::int);
  end loop;
  delete from public.payments where order_id = p_order_id;
  delete from public.kot_tickets where order_id = p_order_id;
  update public.orders set status = 'voided' where id = p_order_id;
  if o.table_id is not null then
    update public.pos_tables set status = 'free', waiter_name = null
      where id = o.table_id
        and not exists (select 1 from public.orders
                        where table_id = o.table_id and status in ('open', 'paid')
                          and id <> p_order_id);
  end if;
  insert into public.activity_log (business_id, action, detail)
    values (o.business_id, 'order_voided', jsonb_build_object('order_id', p_order_id));
  return true;
end;
$$;

create or replace function public.fn_student_reg_no() returns trigger language plpgsql as $$
declare
  v_n int;
begin
  if new.reg_no is null or new.reg_no = '' then
    select count(*) + 1 into v_n from public.students where business_id = new.business_id;
    new.reg_no := 'BFS-' || lpad(v_n::text, 3, '0');
  end if;
  return new;
end;
$$;
drop trigger if exists trg_student_reg_no on public.students;
create trigger trg_student_reg_no before insert on public.students
  for each row execute function public.fn_student_reg_no();

create or replace function public.admin_set_business_access(
  p_token text, p_business_id uuid, p_status text
) returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  if p_status not in ('trial','active','frozen','suspended') then
    raise exception 'invalid_status';
  end if;
  if not exists (select 1 from public.businesses where id = p_business_id) then
    raise exception 'business_not_found';
  end if;
  update public.businesses set status = p_status where id = p_business_id;
  insert into public.activity_log (business_id, action, detail)
    values (p_business_id, 'admin_access_change',
      jsonb_build_object('status', p_status, 'admin_id', admin_id));
  return true;
end;
$$;
-- 9. admin_stats — 005 version + voided exclusion in recent_payments and
--    method_breakdown (see (g) above). Everything else is verbatim 005.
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
        where o.status <> 'voided'
        order by p.recorded_at desc limit 10
      ) x
    ), '[]'::jsonb),
    'method_breakdown', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'total', total) order by total desc)
      from (
        select p.method, sum(p.amount) as total
        from public.payments p
        join public.orders o on o.id = p.order_id
        where o.status <> 'voided'
        group by p.method
      ) m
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

-- ============================================================================
-- §10: Migration 014 — customer ordering web + manual JazzCash/Easypaisa
-- payment (2026-12-02). Same body as supabase/migrations/014_customer_order_web.sql
-- (public RPCs get_public_order_site / place_customer_order /
-- mark_payment_proof_sent, orders customer + payment columns, record_payment
-- flips payment_received when a customer-web order is fully paid).
-- NOTE: place_order is NOT reused by place_customer_order — it requires
-- fn_is_owner (owner session), which an anonymous customer can never
-- satisfy; see the migration header for the full documented reasoning.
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

-- ============================================================================
-- 016 — Manual Chart of Accounts + manual Expenses: fn_account_balances
-- (2026-12-07). PENDING live — see src/supabase/016_manual_coa_expenses.sql.
-- ============================================================================
create or replace function public.fn_account_balances(p_business_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  acc jsonb := public.fn_check_access(p_business_id);
begin
  if not (acc->>'allowed')::boolean then
    raise exception 'access_denied: %', acc->>'reason';
  end if;
  if not public.fn_is_owner(p_business_id) then
    raise exception 'business_not_found';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('account_id', account_id, 'balance', balance))
    from (
      select jl.account_id, sum(jl.debit - jl.credit) as balance
      from public.journal_lines jl
      join public.journal_entries je on je.id = jl.entry_id
      where je.business_id = p_business_id
      group by jl.account_id
    ) s
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.fn_account_balances(uuid) from public;
grant execute on function public.fn_account_balances(uuid) to authenticated;
