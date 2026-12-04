// ZYAM POS v2 — money formatting ONLY. Never totals/pricing logic (server computes).
export { formatMoney, formatNumber, formatDate, formatTime } from './i18n/index.js'
export function formatRs(n) {
  return `Rs ${Number(n ?? 0).toLocaleString('en-US')}`
}
