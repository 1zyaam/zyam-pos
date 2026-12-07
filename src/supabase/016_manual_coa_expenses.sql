-- ============================================================================
-- Migration 016 — Manual Chart of Accounts + manual Expenses: account
-- balances RPC (2026-12-07). PENDING — NOT applied live.
--
-- fn_account_balances(p_business_id) → jsonb [{account_id, balance}] with
-- balance = sum(debit − credit) per account, from this business's journal
-- lines only. Same access pattern as post_journal_entry (008): SECURITY
-- DEFINER, fn_check_access + fn_is_owner, so a caller can only read their
-- own business's balances. Idempotent (CREATE OR REPLACE) — safe to re-run.
--
-- Why: chart_accounts has NO balance column, so real-mode Accounts P&L /
-- trial balance showed 0/undefined. The frontend (src/lib/coa.js
-- listAccountsWithBalances) calls this RPC first and falls back to deriving
-- balances from the last 100 journal entries (listJournal's limit) until
-- this migration lands — the fallback misses older entries, noted in
-- verification/BUILD-LOG.md.
--
-- Run in the Supabase SQL Editor (direct Postgres from the VM is blocked
-- by the egress proxy; no supabase CLI / psql on this VM). The same
-- function is appended to schema.sql so fresh deploys match.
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
