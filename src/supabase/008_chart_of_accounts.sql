-- ============================================================================
-- 008 — Pakistani Chart of Accounts (2026-12-02)
-- Zyam's order: "Pakistan ky hisab sy chart of accounts bhi proper add kro".
-- (a) chart_accounts — 5 categories (asset / liability / equity / income /
--     expense), 4-digit codes (1000s assets, 2000s liabilities, 3000s equity,
--     4000s income, 5000s expenses), parent_id for sub-heads, system-seeded
--     default Pakistani COA (33 heads, PKR). Unique (business_id, code).
-- (b) journal_entries + journal_lines — double-entry. Balance is enforced
--     TWICE: the post_journal_entry RPC validates before insert, AND a
--     DEFERRABLE constraint trigger on journal_lines re-checks at commit,
--     so no unbalanced entry can ever be written (direct inserts included).
--     Opening balances are a journal entry with is_opening = true.
-- (c) Owner-only RLS (migration 006 pattern): authenticated gets
--     select/insert/update on chart_accounts (accounts are managed from the
--     UI) and select on the journal tables (entries are posted ONLY through
--     the post_journal_entry RPC — a multi-line insert can never be atomic
--     through PostgREST). anon gets nothing.
-- (d) seed_chart_of_accounts() — idempotent RPC: any owner can load the
--     default Pakistani COA into their business (used by the Accounts page
--     for businesses created before 008, and by the migration DO block below
--     for the two demo businesses).
-- All statements are idempotent (CREATE TABLE IF NOT EXISTS / CREATE OR
-- REPLACE / drop policy/trigger if exists) — safe to re-run. The same DDL
-- is appended to schema.sql for fresh deploys (demo-seed DO block excluded:
-- businesses do not exist yet at schema load time).
-- ============================================================================

-- ---------------------------------------------------------------------------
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
    (p_business_id, '2010', 'Accounts Payable', 'liability', null, true),
    (p_business_id, '2020', 'GST / Sales Tax Payable', 'liability', null, true),
    (p_business_id, '2030', 'Withholding Tax Payable', 'liability', null, true),
    (p_business_id, '2040', 'Salaries Payable', 'liability', null, true),
    (p_business_id, '2050', 'Loans / Borrowings', 'liability', null, true),
    (p_business_id, '3010', 'Owner''s Capital', 'equity', null, true),
    (p_business_id, '3020', 'Drawings', 'equity', null, true),
    (p_business_id, '3030', 'Retained Earnings', 'equity', null, true),
    (p_business_id, '4010', 'Sales', 'income', null, true),
    (p_business_id, '4020', 'Sales Returns', 'income', null, true),
    (p_business_id, '4030', 'Service Income', 'income', null, true),
    (p_business_id, '4040', 'Other Income', 'income', null, true),
    (p_business_id, '5010', 'Purchases', 'expense', null, true),
    (p_business_id, '5020', 'Purchase Returns', 'expense', null, true),
    (p_business_id, '5030', 'Salaries & Wages', 'expense', null, true),
    (p_business_id, '5040', 'Rent', 'expense', null, true),
    (p_business_id, '5050', 'Utilities', 'expense', null, true),
    (p_business_id, '5060', 'Marketing & Advertising', 'expense', null, true),
    (p_business_id, '5070', 'Repairs & Maintenance', 'expense', null, true),
    (p_business_id, '5080', 'Miscellaneous Expenses', 'expense', null, true)
  on conflict (business_id, code) do nothing;

  -- Sub-heads (parent resolved by code, same business).
  insert into public.chart_accounts (business_id, code, name, type, parent_id, is_system)
  select p_business_id, v.code, v.name, v.type,
    (select id from public.chart_accounts where business_id = p_business_id and code = v.parent_code),
    true
  from (values
    ('1021', 'Bank — Current Account', 'asset', '1020'),
    ('1022', 'Bank — Savings Account', 'asset', '1020'),
    ('1061', 'Furniture & Fixtures', 'asset', '1060'),
    ('1062', 'Equipment', 'asset', '1060'),
    ('5051', 'Electricity', 'expense', '5050'),
    ('5052', 'Gas', 'expense', '5050'),
    ('5053', 'Water', 'expense', '5050')
  ) as v(code, name, type, parent_code)
  on conflict (business_id, code) do nothing;

  select count(*) into n from public.chart_accounts
    where business_id = p_business_id and is_system;
  return n;
end $$;

-- The internal seeder must NOT be callable over the API: only the public
-- wrapper (ownership-checked) and database-owner DO blocks may run it.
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

-- ---------------------------------------------------------------------------
-- 6. Seed the default Pakistani COA for the two demo businesses.
--    Runs as the database owner (SQL Editor / pg_net), so it calls the
--    internal seeder directly — the public wrapper would fail here because
--    auth.uid() is null outside a user session. Idempotent: re-running
--    inserts nothing (ON CONFLICT DO NOTHING).
-- ---------------------------------------------------------------------------
do $$
declare
  b record;
begin
  for b in select id from public.businesses
    where slug in ('alis-cafe', 'bright-future-school') loop
    perform public.seed_chart_of_accounts_for(b.id);
  end loop;
end $$;
