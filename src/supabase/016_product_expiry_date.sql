-- ============================================================================
-- Migration 016 — Product expiry date column (2026-12-04).
--
-- Finding (Hermes review): Worker C added expiry alerts (getExpiryAlerts in
-- src/lib/phoenix.js, Expiry tab in InventoryAdmin.jsx) and the product
-- create/edit forms now carry an expiry-date input, but existing databases
-- have no column to store it in — schema.sql already declares
-- `expiry_date date` on public.products (fresh deploys are fine), while
-- databases created from an older schema do not have it.
--
-- This migration is the backfill: one idempotent ALTER TABLE. No data is
-- touched — existing rows keep expiry_date NULL (no expiry), which the
-- alerts code already treats as "no expiry". No new functions, no grants,
-- no RLS changes. Run in the Supabase SQL Editor after 015.
-- All statements are idempotent (IF NOT EXISTS) and never touch live data.
-- ============================================================================

alter table public.products
  add column if not exists expiry_date date;
