// Shared pure helpers for the admin panel (split from Admin.jsx,
// 2026-12-02 — multi-page split: no single large Admin chunk).
import { MODES } from '../../lib/modes'
export const TOKEN_KEY = 'zyam_admin_token'
// A client counts as Online when its POS was seen within this window.
// The POS app heartbeats every 60s while open (business_heartbeat).
export const ONLINE_WINDOW_MS = 2 * 60 * 1000
export function modeLabel(key) {
  return MODES.find((m) => m.key === key)?.label || key || '—'
}
export function fmtDate(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
export function fmtDateTime(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
export function fmtRs(value) {
  const n = Number(value ?? 0)
  if (!Number.isFinite(n)) return 'Rs 0'
  return 'Rs ' + n.toLocaleString('en-US', { maximumFractionDigits: 2 })
}
export function statusBadge(status) {
  switch (status) {
    case 'trial':
      return 'bg-amber-100 text-amber-800 ring-amber-200'
    case 'active':
      return 'bg-emerald-100 text-emerald-800 ring-emerald-200'
    case 'frozen':
      return 'bg-sky-100 text-sky-800 ring-sky-200'
    case 'suspended':
      return 'bg-rose-100 text-rose-800 ring-rose-200'
    default:
      return 'bg-stone-100 text-stone-700 ring-stone-200'
  }
}
export function isSessionExpired(err) {
  const msg = String(err?.message || err || '').toLowerCase()
  return /admin session expired|invalid token|session expired/.test(msg)
}
export function flagLabel(flag) {
  return flag.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}
export function isOnline(lastSeenAt) {
  if (!lastSeenAt) return false
  const t = new Date(lastSeenAt).getTime()
  if (Number.isNaN(t)) return false
  return Date.now() - t <= ONLINE_WINDOW_MS
}
// "last seen 3m ago" / "just now" / "never" — driven by a ticking `now`.
export function relTime(iso, nowMs) {
  if (!iso) return 'never'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 'never'
  const s = Math.max(0, Math.floor((nowMs - t) / 1000))
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d}d ago`
  return fmtDate(iso)
}
export function initials(name) {
  return String(name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')
}
export const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'clients', label: 'Clients' },
  { key: 'reports', label: 'Reports' },
  { key: 'activity', label: 'Activity' },
  { key: 'settings', label: 'Settings' },
]
