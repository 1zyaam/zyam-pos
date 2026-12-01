// Zyam POS — API wrappers.
//
// RULE (14-hacks + 5 blockers): money/stock/ownership rules NEVER live in this
// file or in any component. They live in Postgres SECURITY DEFINER functions
// (supabase/schema.sql). These wrappers only CALL those functions and pass
// user input through — the server re-checks everything and ignores any
// client-sent price, cost, total or paid flag.
import { supabase } from './supabase'

async function callFn(name, args) {
  const { data, error } = await supabase.rpc(name, args)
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

// Access gate — trial/frozen/suspended check, same rule as login + selling.
export const checkAccess = (businessId) => callFn('fn_check_access', { p_business_id: businessId })

// Admin — token-based. The raw token is returned once at login; only its
// hash is stored server-side. Every admin call re-verifies the token.
export const adminLogin = (username, password) =>
  callFn('admin_login', { p_username: username, p_password: password })
export const adminSetBusinessAccess = (token, businessId, status) =>
  callFn('admin_set_business_access', { p_token: token, p_business_id: businessId, p_status: status })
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

// Public online admission — creates a PENDING admission for the office to approve.
export const submitAdmission = (args) => callFn('submit_admission', args)
