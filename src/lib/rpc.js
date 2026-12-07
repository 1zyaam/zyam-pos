// ZYAM POS v2 — typed RPC wrappers (parity §12.2). Timeouts: 20s client / 30s admin.
// The client never trusts its own prices/totals — the server re-prices, re-checks, re-computes.
import { supabase, withTimeout, RPC_TIMEOUT_MS, ADMIN_TIMEOUT_MS, BACKEND_CONFIGURED } from './supabase.js'

async function callRpc(name, args = {}, timeout = RPC_TIMEOUT_MS) {
  if (!BACKEND_CONFIGURED) throw new Error('backend_not_configured')
  const { data, error } = await withTimeout(supabase.rpc(name, args), timeout, `RPC ${name}`)
  if (error) throw error
  return data
}

export const rpc = {
  // place_order gains p_delivery_address in migration 017. Until 017
  // lands, the live server still runs the 10-arg signature and rejects
  // the 11-arg call with PGRST202 ("Could not find the function") —
  // retry once WITHOUT the address so checkout keeps working during
  // rollout, and never retry anything else (a real failure must surface).
  placeOrder: async (args) => {
    try { return await callRpc('place_order', args) }
    catch (e) {
      const msg = String(e?.message || '')
      const code = String(e?.code || '')
      if (args.p_delivery_address !== undefined && (code === 'PGRST202' || /Could not find the function/i.test(msg))) {
        const { p_delivery_address, ...rest } = args
        return callRpc('place_order', rest)
      }
      throw e
    }
  },
  voidOrder: (args) => callRpc('void_order', args),
  recordPayment: (args) => callRpc('record_payment', args),
  setKotStatus: (args) => callRpc('set_kot_status', args),
  businessSetPin: (args) => callRpc('business_set_pin', args),
  businessPinLogin: (args) => callRpc('business_pin_login', args),
  pinDashboard: (args) => callRpc('pin_dashboard', args),
  businessHeartbeat: (args) => callRpc('business_heartbeat', args),
  fnCheckAccess: (args) => callRpc('fn_check_access', args),
  ensureBusinessForOwner: (args) => callRpc('ensure_business_for_owner', args),
  recordFeeCollection: (args) => callRpc('record_fee_collection', args),
  postJournalEntry: (args) => callRpc('post_journal_entry', args),
  seedChartOfAccounts: (args) => callRpc('seed_chart_of_accounts', args),
  getPublicSchoolSite: (args) => callRpc('get_public_school_site', args),
  getPublicOrderSite: (args) => callRpc('get_public_order_site', args),
  placeCustomerOrder: (args) => callRpc('place_customer_order', args),
  markPaymentProofSent: (args) => callRpc('mark_payment_proof_sent', args),
  submitAdmissionBySlug: (args) => callRpc('submit_admission_by_slug', args),
  // Admin (30s timeout)
  adminLogin: (args) => callRpc('admin_login', args, ADMIN_TIMEOUT_MS),
  adminListBusinesses: (args) => callRpc('admin_list_businesses', args, ADMIN_TIMEOUT_MS),
  adminBusinessDetail: (args) => callRpc('admin_business_detail', args, ADMIN_TIMEOUT_MS),
  adminUpdateBusinessSettings: (args) => callRpc('admin_update_business_settings', args, ADMIN_TIMEOUT_MS),
  adminSetSubscription: (args) => callRpc('admin_set_subscription', args, ADMIN_TIMEOUT_MS),
  adminSetBusinessAccess: (args) => callRpc('admin_set_business_access', args, ADMIN_TIMEOUT_MS),
  adminListActivity: (args) => callRpc('admin_list_activity', args, ADMIN_TIMEOUT_MS),
  adminStats: (args) => callRpc('admin_stats', args, ADMIN_TIMEOUT_MS),
  adminSetClientPassword: (args) => callRpc('admin_set_client_password', args, ADMIN_TIMEOUT_MS),
  adminLoginAsClient: (args) => callRpc('admin_login_as_client', args, ADMIN_TIMEOUT_MS),
  adminSetPin: (args) => callRpc('admin_set_pin', args, ADMIN_TIMEOUT_MS),
  adminCreateBusiness: (args) => callRpc('admin_create_business', args, ADMIN_TIMEOUT_MS),
}
