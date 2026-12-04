// ZYAM POS v2 — input validation helpers (client-side mirror of server rules).
// Server is authoritative; these only stop obviously bad input before a round-trip.
// S2 negative cart: quantities >= 0 enforced here AND server-side. S4: no string-built SQL.
export function validQty(qty) {
  const n = Number(qty)
  return Number.isFinite(n) && n >= 0 && Number.isInteger(n)
}
export function validMoney(n) {
  const v = Number(n)
  return Number.isFinite(v) && v >= 0
}
export function cleanSearch(s, maxLen = 120) {
  return String(s ?? '').trim().slice(0, maxLen)
}
export function validPhone(phone) {
  return String(phone ?? '').replace(/\D/g, '').length >= 7
}
export function validPin(pin) {
  return /^\d{6}$/.test(String(pin ?? ''))
}
export function validPassword(pw) {
  return typeof pw === 'string' && pw.length >= 8
}
export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}
