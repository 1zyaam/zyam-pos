// Zyam POS — API wrappers.
//
// RULE (14-hacks + 5 blockers): money/stock/ownership rules NEVER live in this
// file or in any component. They live in Postgres SECURITY DEFINER functions
// (supabase/schema.sql). These wrappers only CALL those functions and pass
// user input through — the server re-checks everything and ignores any
// client-sent price, cost, total or paid flag.
import { supabase } from './supabase'

// Every RPC races against a 20s timeout: on a slow connection a stalled
// Supabase call used to hang the UI forever with no error and no retry.
// A timeout rejects with a clear message; the server call itself is
// atomic, so a timed-out checkout may still have placed the order —
// Billing tells the user to check the Orders list before retrying.
const RPC_TIMEOUT_MS = 20000
export function withTimeout(promise, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out — connection slow hai, dobara try karein.`)),
      RPC_TIMEOUT_MS,
    )
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function callFn(name, args) {
  const { data, error } = await withTimeout(supabase.rpc(name, args), `Request ${name}`)
  if (error) throw new Error(error.message)
  return data
}

// Billing — server prices from its own products table, applies the best
// single deal in its day/time window, records real line costs.
export const placeOrder = (args) => callFn('place_order', args)

// Void — server restores stock exactly, incl. recipe ingredients.
export const voidOrder = (orderId) => callFn('void_order', { p_order_id: orderId })

// Record a payment — method must be in the whitelist; paid status is
// derived from payments rows, never from a client-sent flag.
export const recordPayment = (args) => callFn('record_payment', args)

// Staff PIN — verified server-side only; the PIN hash never leaves the server.
export const verifyStaffPin = (businessId, pin) =>
  callFn('verify_staff_pin', { p_business_id: businessId, p_pin: pin })

// Owner quick PIN — set after first email login (Dashboard); login from
// the bookmarkable link #/pin/<slug> with just the 6-digit PIN.
export const businessSetPin = (pin) => callFn('business_set_pin', { p_pin: pin })
export const businessPinLogin = (slug, pin) =>
  callFn('business_pin_login', { p_slug: slug, p_pin: pin })

// Presence heartbeat — POS app calls this every 60s while a business
// session is open (useBusiness hook). Owner Auth session or PIN token;
// returns false (never raises) when ownership cannot be proven.
export const businessHeartbeat = (businessId, pinToken = null) =>
  callFn('business_heartbeat', { p_business_id: businessId, p_pin_token: pinToken })
export const checkAccess = (businessId) => callFn('fn_check_access', { p_business_id: businessId })

// Quick-PIN session dashboard — real KPIs for a PIN-logged-in owner
// (migration 003). The token comes from business_pin_login.
export const pinDashboard = (token) => callFn('pin_dashboard', { p_pin_token: token })

// KOT — advance a ticket to the next status (migration 003).
export const setKotStatus = (ticketId, status) =>
  callFn('set_kot_status', { p_ticket_id: ticketId, p_status: status })

// Admin — token-based. The raw token is returned once at login; only its
// hash is stored server-side. Every admin call re-verifies the token.
export const adminLogin = (username, password) =>
  callFn('admin_login', { p_username: username, p_password: password })
export const adminSetBusinessAccess = (token, businessId, status) =>
  callFn('admin_set_business_access', { p_token: token, p_business_id: businessId, p_status: status })
export const adminListBusinesses = (token) =>
  callFn('admin_list_businesses', { p_token: token })
export const adminBusinessDetail = (token, businessId) =>
  callFn('admin_business_detail', { p_token: token, p_business_id: businessId })
export const adminUpdateBusinessSettings = (token, businessId, settings) =>
  callFn('admin_update_business_settings', { p_token: token, p_business_id: businessId, p_settings: settings })
export const adminSetSubscription = (token, businessId, endsAt, status = null) =>
  callFn('admin_set_subscription', { p_token: token, p_business_id: businessId, p_subscription_ends_at: endsAt, p_status: status })
export const adminListActivity = (token, businessId = null, limit = 50) =>
  callFn('admin_list_activity', { p_token: token, p_business_id: businessId, p_limit: limit })
// Admin dashboard stats — real totals, 6-month revenue/orders series,
// recent payments, method breakdown, trials ending, revenue per business.
// Returns nulls gracefully when migration 005 has not run live yet — the
// panel falls back to list-derived stats (see Admin.jsx).
export const adminStats = (token) => callFn('admin_stats', { p_token: token })
// Admin sets a client's Auth password directly (migration 005, Supabase
// Auth Admin API via Vault service key). The new value is shown ONCE to
// the admin; existing passwords can never be displayed.
export const adminSetClientPassword = (token, businessId, password) =>
  callFn('admin_set_client_password', { p_token: token, p_business_id: businessId, p_password: password })
// Admin login-as-client — returns a one-time magic link for the client's
// email (migration 005). Open it in a new tab to enter that client's POS.
export const adminLoginAsClient = (token, businessId) =>
  callFn('admin_login_as_client', { p_token: token, p_business_id: businessId })
// Admin sets a client's 6-digit owner PIN (migration 005, bcrypt-hashed
// server-side). The new PIN is shown ONCE; the old PIN can never be read.
export const adminSetPin = (token, businessId, pin) =>
  callFn('admin_set_pin', { p_token: token, p_business_id: businessId, p_pin: pin })
// Client password reset — Supabase Auth email reset (Auth passwords can NOT
// be changed from SQL; the admin panel sends the reset email, the client
// picks a new password from that link). No password is ever visible to admin.
export const adminResetClientPassword = (email) =>
  supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/#/login`,
  })

// Public school site — minimal endpoint (announcements, class names, counts
// only). No student/parent personal data ever reaches an unauthenticated browser.
export const getPublicSchoolSite = (slug) => callFn('get_public_school_site', { p_slug: slug })

// Public customer ordering web (migration 014) — no login. The server
// returns only public data (business, enabled payment accounts, active
// menu); prices are re-checked server-side on place, so a customer can
// never set a price or total from the browser.
export const getPublicOrderSite = (slug) => callFn('get_public_order_site', { p_slug: slug })
export const placeCustomerOrder = (args) => callFn('place_customer_order', args)
export const markPaymentProofSent = (orderId) => callFn('mark_payment_proof_sent', { p_order_id: orderId })

// Public online admission — creates a PENDING admission for the office to approve.
export const submitAdmission = (args) => callFn('submit_admission', args)

// Public online admission BY SLUG (migration 004) — same insert as
// submit_admission, but the server resolves the school slug itself, so an
// anonymous visitor never needs a business id.
export const submitAdmissionBySlug = (args) => callFn('submit_admission_by_slug', args)

// School fee collection (migration 003) — server validates the voucher,
// updates paid/balance/status and records the collection. Never trust a
// client-computed balance.
export const recordFeeCollection = (args) => callFn('record_fee_collection', args)

// Chart of accounts (migration 008) — double-entry journal. The server
// re-validates balance; the UI also checks debits = credits before saving.
export const postJournalEntry = (args) => callFn('post_journal_entry', args)
export const seedChartOfAccounts = (businessId) => callFn('seed_chart_of_accounts', { p_business_id: businessId })

// Signup business creation (migration 009) — creates the caller's business
// if they have none; returns the existing one otherwise. Used by Signup.jsx
// (session fallback) and the Dashboard "Complete your setup" screen
// (recovery for accounts created before 009, e.g. 1.zyaam@gmail.com).
export const ensureBusiness = (businessName, mode) =>
  callFn('ensure_business_for_owner', { p_business_name: businessName, p_mode: mode })
