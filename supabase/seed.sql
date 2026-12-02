-- ============================================================================
-- Zyam POS — demo seed (run AFTER supabase/schema.sql, same way)
-- Demo data so every screen works on first open. Same verified numbers as
-- the artifact: Ali's Cafe menu + Bright Future School.
--
-- owner_id is NULL on purpose: create the demo Auth user in the Supabase
-- dashboard first (Authentication -> Users -> Add user), then link it:
--   update public.businesses set owner_id = '<USER_UID>'
--   where slug in ('alis-cafe', 'bright-future-school');
-- Demo staff PIN is 1234 (same as the artifact demo) — change it after deploy.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Ali's Cafe — restaurant demo (Faisalabad)
-- ---------------------------------------------------------------------------
insert into public.businesses (id, slug, name, mode, restaurant_system, phone, whatsapp, email, address, ntn_strn, is_demo, branding, settings)
values (
  '11111111-1111-1111-1111-111111111111', 'alis-cafe', 'Ali''s Cafe',
  'restaurant_one', 'one', '03001234567', '923001234567', 'ali@cafe.pk',
  'Main Bazaar, Faisalabad', '1234567-8', true,
  '{"currency":"PKR","tax_rate":0.05,"receipt_footer":"Shukriya — phir tashreef layein!","invoice_prefix":"INV-"}'::jsonb,
  '{"features":{"billing":true,"kot":true,"tables":true,"inventory":true,"customers":true,"deals":true,"loyalty":true,"staff":true,"reports":true},"theme":"dark"}'::jsonb
);

insert into public.branches (id, business_id, name, is_main)
values ('11111111-1111-1111-1111-111111111112', '11111111-1111-1111-1111-111111111111', 'Main Branch', true);

insert into public.categories (id, business_id, name, sort_order) values
  ('11111111-1111-1111-1111-111111111121', '11111111-1111-1111-1111-111111111111', 'Burgers', 1),
  ('11111111-1111-1111-1111-111111111122', '11111111-1111-1111-1111-111111111111', 'Rice & Karahi', 2),
  ('11111111-1111-1111-1111-111111111123', '11111111-1111-1111-1111-111111111111', 'Drinks & Bread', 3);

-- Prices verified from the artifact. Costs: 260/85/68 verified (Zinger/Fries/
-- Cold Drink); the rest are ~55% estimates — replace with real costs later.
insert into public.products (id, business_id, category_id, name, price, cost, stock, low_stock_at) values
  ('11111111-1111-1111-1111-111111111131', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111121', 'Zinger Burger', 450, 260, 24, 5),
  ('11111111-1111-1111-1111-111111111132', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111121', 'Chicken Burger', 350, 190, 30, 5),
  ('11111111-1111-1111-1111-111111111133', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111122', 'Chicken Biryani', 450, 240, 20, 5),
  ('11111111-1111-1111-1111-111111111134', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111122', 'Chicken Karahi', 1400, 800, 10, 2),
  ('11111111-1111-1111-1111-111111111135', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111121', 'Fries', 200, 85, 50, 10),
  ('11111111-1111-1111-1111-111111111136', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111123', 'Cold Drink', 100, 68, 79, 10),
  ('11111111-1111-1111-1111-111111111137', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111123', 'Kashmiri Chai', 180, 90, 40, 5),
  ('11111111-1111-1111-1111-111111111138', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111123', 'Naan', 30, 12, 100, 20),
  -- Recipe ingredients (not sold directly; stock verified from void tests).
  ('11111111-1111-1111-1111-111111111141', '11111111-1111-1111-1111-111111111111', null, 'Burger Buns', 0, 20, 5, 2),
  ('11111111-1111-1111-1111-111111111142', '11111111-1111-1111-1111-111111111111', null, 'Cheese Slices', 0, 15, 2, 1),
  ('11111111-1111-1111-1111-111111111143', '11111111-1111-1111-1111-111111111111', null, 'Chicken Breast', 0, 120, 13, 3);

insert into public.recipes (product_id, ingredient_product_id, qty) values
  ('11111111-1111-1111-1111-111111111131', '11111111-1111-1111-1111-111111111141', 1),
  ('11111111-1111-1111-1111-111111111131', '11111111-1111-1111-1111-111111111142', 1),
  ('11111111-1111-1111-1111-111111111131', '11111111-1111-1111-1111-111111111143', 1);

insert into public.pos_tables (business_id, label, status) values
  ('11111111-1111-1111-1111-111111111111', 'T1', 'free'),
  ('11111111-1111-1111-1111-111111111111', 'T2', 'free'),
  ('11111111-1111-1111-1111-111111111111', 'T3', 'free'),
  ('11111111-1111-1111-1111-111111111111', 'T4', 'free'),
  ('11111111-1111-1111-1111-111111111111', 'T5', 'free'),
  ('11111111-1111-1111-1111-111111111111', 'T6', 'free'),
  ('11111111-1111-1111-1111-111111111111', 'T7', 'free'),
  ('11111111-1111-1111-1111-111111111111', 'T8', 'free');

-- Zinger Combo: Zinger + Fries + Cold Drink = 750, bundle price 649 -> -101.
insert into public.deals (business_id, name, kind, value, combo_items, day_mask, active) values
  ('11111111-1111-1111-1111-111111111111', 'Zinger Combo', 'combo', 649,
   '[{"product_id":"11111111-1111-1111-1111-111111111131","qty":1},{"product_id":"11111111-1111-1111-1111-111111111135","qty":1},{"product_id":"11111111-1111-1111-1111-111111111136","qty":1}]'::jsonb,
   127, true),
  -- Weekend 15%: Sat (32) + Sun (64) = 96. Inactive on weekdays (verified).
  ('11111111-1111-1111-1111-111111111111', 'Weekend 15% Off', 'percent', 15, '[]'::jsonb, 96, true);

insert into public.staff (business_id, name, role, pin_hash) values
  ('11111111-1111-1111-1111-111111111111', 'Ali (Owner)', 'owner', extensions.crypt('1234', extensions.gen_salt('bf'))),
  ('11111111-1111-1111-1111-111111111111', 'Bilal (Cashier)', 'cashier', null);

insert into public.customers (id, business_id, name, phone, area) values
  ('11111111-1111-1111-1111-111111111151', '11111111-1111-1111-1111-111111111111', 'Ahmed Raza', '03001112222', 'Gulberg'),
  ('11111111-1111-1111-1111-111111111152', '11111111-1111-1111-1111-111111111111', 'Sara Khan', '03003334444', 'Madina Town');

insert into public.customer_ledger (business_id, customer_id, kind, amount, note) values
  ('11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111151', 'debit', 1500, 'Udhaar — pending balance');

-- ---------------------------------------------------------------------------
-- Bright Future School — school demo
-- ---------------------------------------------------------------------------
insert into public.businesses (id, slug, name, mode, phone, whatsapp, email, address, ntn_strn, is_demo, branding, settings)
values (
  '22222222-2222-2222-2222-222222222222', 'bright-future-school', 'Bright Future School',
  'school', '03005556666', '923005556666', 'info@brightfuture.edu.pk',
  'Jaranwala Road, Faisalabad', '7654321-0', true,
  '{"currency":"PKR","tax_rate":0,"receipt_footer":"Shukriya — Bright Future School","invoice_prefix":"BFS-"}'::jsonb,
  '{"features":{"billing":true,"reports":true},"theme":"dark"}'::jsonb
);

insert into public.families (id, business_id, family_name, father_name, phone) values
  ('22222222-2222-2222-2222-222222222221', '22222222-2222-2222-2222-222222222222', 'Khan Family', 'Imran Khan', '03007778888');

insert into public.students (id, business_id, family_id, reg_no, name, father_name, class, section, roll_no, dob, guardian_name, guardian_phone, emergency_contact, admission_date, session_year) values
  ('22222222-2222-2222-2222-222222222231', '22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222221', 'BFS-001', 'Ali Khan', 'Imran Khan', '6', 'A', '1', '2015-11-30', 'Imran Khan', '03007778888', '03009990000', '2024-04-01', '2026-27'),
  ('22222222-2222-2222-2222-222222222232', '22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222221', 'BFS-002', 'Ahmed Khan', 'Imran Khan', '8', 'B', '5', '2013-05-12', 'Imran Khan', '03007778888', '03009990000', '2024-04-01', '2026-27');

insert into public.teachers (id, business_id, name, cnic, qualification, joining_date, salary_monthly, subjects) values
  ('22222222-2222-2222-2222-222222222241', '22222222-2222-2222-2222-222222222222', 'Mr. Usman', '33102-1234567-1', 'M.Sc Mathematics', '2022-03-01', 45000, '["Maths"]'::jsonb),
  ('22222222-2222-2222-2222-222222222242', '22222222-2222-2222-2222-222222222222', 'Ms. Ayesha', '33102-7654321-2', 'M.A English', '2023-08-15', 42000, '["English"]'::jsonb);

insert into public.fee_heads (id, business_id, name, amount) values
  ('22222222-2222-2222-2222-222222222251', '22222222-2222-2222-2222-222222222222', 'Monthly Fee', 3000),
  ('22222222-2222-2222-2222-222222222252', '22222222-2222-2222-2222-222222222222', 'Admission Fee', 5000),
  ('22222222-2222-2222-2222-222222222253', '22222222-2222-2222-2222-222222222222', 'Computer Lab Fee', 500),
  ('22222222-2222-2222-2222-222222222254', '22222222-2222-2222-2222-222222222222', 'Student Extra Expense', 250);

-- 3 pending vouchers, Rs 21,000 total outstanding (verified in the artifact).
insert into public.fee_vouchers (business_id, student_id, family_id, month, particulars, total, paid, balance, status, due_date) values
  ('22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222231', '22222222-2222-2222-2222-222222222221', '2026-11',
   '[{"head":"Monthly Fee","amount":3000},{"head":"Computer Lab Fee","amount":500},{"head":"Student Extra Expense","amount":3500}]'::jsonb, 7000, 0, 7000, 'pending', '2026-12-10'),
  ('22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222232', '22222222-2222-2222-2222-222222222221', '2026-11',
   '[{"head":"Monthly Fee","amount":3000},{"head":"Computer Lab Fee","amount":500},{"head":"Student Extra Expense","amount":3500}]'::jsonb, 7000, 0, 7000, 'pending', '2026-12-10'),
  ('22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222231', '22222222-2222-2222-2222-222222222221', '2026-12',
   '[{"head":"Monthly Fee","amount":3000},{"head":"Computer Lab Fee","amount":500},{"head":"Student Extra Expense","amount":3500}]'::jsonb, 7000, 0, 7000, 'pending', '2027-01-10');

insert into public.rooms (business_id, name, capacity) values
  ('22222222-2222-2222-2222-222222222222', 'Room 1', 40),
  ('22222222-2222-2222-2222-222222222222', 'Room 2', 40),
  ('22222222-2222-2222-2222-222222222222', 'Room 3', 35),
  ('22222222-2222-2222-2222-222222222222', 'Room 4', 35),
  ('22222222-2222-2222-2222-222222222222', 'Room 5', 30),
  ('22222222-2222-2222-2222-222222222222', 'Room 6', 30);

insert into public.announcements (business_id, title, body, audience) values
  ('22222222-2222-2222-2222-222222222222', 'November fee due', 'November fee vouchers are due by 10 December 2026.', 'parents'),
  ('22222222-2222-2222-2222-222222222222', 'Annual function', 'Annual function rehearsals start next Monday.', 'all');

insert into public.timetable (business_id, class, day, period, subject, teacher_id) values
  ('22222222-2222-2222-2222-222222222222', '6', 'Mon', 1, 'Maths', '22222222-2222-2222-2222-222222222241'),
  ('22222222-2222-2222-2222-222222222222', '6', 'Mon', 2, 'English', '22222222-2222-2222-2222-222222222242'),
  ('22222222-2222-2222-2222-222222222222', '8', 'Mon', 1, 'Maths', '22222222-2222-2222-2222-222222222241');

-- Demo trials: 1 year from seed time. fn_business_defaults forces a 7-day
-- trial on every INSERT, so without this the demo logins would go
-- trial_expired a week after seeding. (Same UPDATE as migration 011 §8;
-- the insert trigger does not fire on UPDATE.)
update public.businesses
set trial_ends_at = now() + interval '1 year'
where slug in ('alis-cafe', 'bright-future-school') and is_demo = true;
