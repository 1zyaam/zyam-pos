-- ---------------------------------------------------------------------------
-- 006 — Owner RLS policies + grants for the logged-in POS (2026-12-01).
-- ROOT CAUSE (Pass 1 live test, VERIFIED): RLS was enabled on every table
-- but there were NO policies and NO grants, so any direct query as an
-- authenticated owner failed with 42501 "permission denied for table
-- businesses". useBusiness() (businesses where owner_id = auth.uid()) could
-- never resolve the business, so EVERY POS page showed "login first" even
-- after a correct email login. The admin panel and PIN dashboard worked
-- only because they use SECURITY DEFINER RPCs (which bypass RLS).
-- This migration: GRANT the privileges each POS page needs to `authenticated`
-- and add owner-only policies (a client sees ONLY its own business rows).
-- No DELETE anywhere — the frontend never deletes, and freeze never deletes
-- data. `anon` gets NOTHING (public school pages use SECURITY DEFINER RPCs).
-- SECURITY DEFINER RPCs are untouched and still bypass RLS.
-- Same SQL is also appended to schema.sql for fresh deploys.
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
