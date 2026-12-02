-- ============================================================================
-- Migration 012 — Chart of Accounts: Pakistan expansion (2026-12-02).
-- Zyam (voice call 2026-12-02 ~19:55 PKT): expand the COA with more
-- Pakistan-relevant heads for Pakistani businesses (restaurant / school /
-- shop). NO entertainment head — entertainment is dropped entirely.
--
-- 24 new heads (33 -> 57 per business). No duplicates with the existing 33,
-- no invented tax rates — heads only, no rates attached.
--   Assets (6):      1011 Petty Cash (sub of 1010),
--                    1070 Mobile Wallet — Easypaisa / JazzCash,
--                    1071 Easypaisa Wallet, 1072 JazzCash Wallet (subs of 1070),
--                    1080 Advances to Suppliers, 1090 Security Deposits.
--   Liabilities (5): 2021 Sales Tax on Services (PRA) Payable (sub of 2020),
--                    2060 EOBI Payable, 2070 Provident Fund Payable,
--                    2080 Advance from Customers, 2090 Income Tax Payable.
--   Income (1):      4050 Delivery Charges Income.
--   Expenses (12):   5090 Fuel & Transport, 5100 Bank Charges,
--                    5110 Internet & Telephone, 5120 Printing & Stationery,
--                    5130 Insurance, 5140 Depreciation,
--                    5150 Legal & Professional Fees, 5160 Donations & Zakat,
--                    5170 Bad Debts, 5180 Packaging, 5190 Staff Welfare,
--                    5200 EOBI — Employer Contribution.
-- New type totals per business: asset 16 / liability 10 / equity 3 /
-- income 5 / expense 23 = 57.
--
-- (1) Re-applies seed_chart_of_accounts_for() with the full 57-head list
--     (same two-step pattern as 008: top-level heads, then sub-heads with
--     parent resolved by code; ON CONFLICT DO NOTHING — idempotent).
-- (2) DO block seeds every existing business, so Ali's Cafe + Bright Future
--     School (and any other business) gain the 24 new heads; businesses
--     that already have them are untouched.
-- All statements are idempotent — safe to re-run. The same seeder is
-- updated in schema.sql for fresh deploys.
-- ============================================================================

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

-- Seed every existing business with the new heads (idempotent: heads that
-- already exist are skipped by ON CONFLICT DO NOTHING).
do $$
declare
  b record;
begin
  for b in select id from public.businesses loop
    perform public.seed_chart_of_accounts_for(b.id);
  end loop;
end $$;
