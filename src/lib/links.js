// Business links — one place that builds every shareable link for a
// business, so Signup / Dashboard / Settings never hard-code a route.
// - Owner dashboard link: #/pin/<slug> — quick PIN login, opens the owner
//   dashboard with just the 6-digit PIN.
// - Customer link: the public page for this business mode. School and
//   academy get the public school site #/s/<slug>; every other mode gets
//   the customer ordering web #/order/<slug>.
// - Cashier link: direct deep link to the billing screen #/pos/billing.
//   Billing needs an email login, so a cashier who is not logged in sees
//   the login card there and logs in with the business email.
// `origin` is a parameter (window.location.origin in the app) so the
// helper stays pure and unit-testable — no window access here.
export function getBusinessLinks(origin, mode, slug) {
  const base = String(origin || '').replace(/\/+$/, '')
  const s = String(slug || '').trim()
  const customerPath = mode === 'school' || mode === 'academy' ? `#/s/${s}` : `#/order/${s}`
  return {
    owner: `${base}/#/pin/${s}`,
    customer: `${base}/${customerPath}`,
    cashier: `${base}/#/pos/billing`,
  }
}

// Pending-PIN bridge (signup -> email confirmation -> first login).
// When a client registers while email confirmation is ON, there is no
// session yet, so business_set_pin() cannot run (it resolves the business
// from auth.uid()). The PIN they set in the signup popup is kept here
// (localStorage, same device — email confirmation usually opens in a new
// tab, so sessionStorage would not survive it) and applied once by the
// Dashboard after the first login. Value: { email, pin, at }.
// Cleared on successful apply; entries older than 7 days are ignored.
// The PIN alone is useless without the account, and the server locks the
// PIN after 5 wrong tries — same as any other PIN entry.
export const PENDING_PIN_KEY = 'zyam_pending_pin'
export const PENDING_PIN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
