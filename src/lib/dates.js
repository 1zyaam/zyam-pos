// ZYAM POS v2 — LOCAL dates, not UTC (today boundaries, reports default).
export function localToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function localDateDaysAgo(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function isToday(iso) {
  if (!iso) return false
  return String(iso).slice(0, 10) === localToday()
}
export function daysBetween(a, b) {
  return Math.floor((new Date(b) - new Date(a)) / 86400000)
}
export function addDays(iso, n) {
  const d = new Date(iso)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
