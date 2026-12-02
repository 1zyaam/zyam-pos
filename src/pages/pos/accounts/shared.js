// Shared helpers for the Accounts tabs (split from Accounts.jsx, 2026-12-02:
// each tab is its own lazy-loaded file so the Accounts page is no longer
// one 21 KB chunk — see Accounts.jsx).
export const TYPES = [
  { key: 'asset', label: 'Assets', base: 1000 },
  { key: 'liability', label: 'Liabilities', base: 2000 },
  { key: 'equity', label: 'Equity', base: 3000 },
  { key: 'income', label: 'Income', base: 4000 },
  { key: 'expense', label: 'Expenses', base: 5000 },
]
export const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.key, t.label]))

export function todayStr() {
  return new Date().toISOString().slice(0, 10)
}
export function firstOfMonthStr() {
  return todayStr().slice(0, 8) + '01'
}

export function nextCode(accounts, type, parentId) {
  const used = new Set((accounts || []).map((a) => a.code))
  if (parentId) {
    const parent = accounts.find((a) => a.id === parentId)
    let n = Number(parent?.code || 0) + 1
    while (used.has(String(n))) n += 1
    return String(n)
  }
  const base = TYPES.find((t) => t.key === type)?.base || 1000
  const inType = (accounts || [])
    .filter((a) => a.type === type)
    .map((a) => Number(a.code))
    .filter((n) => Number.isFinite(n))
  const max = inType.length ? Math.max(...inType) : base
  let n = Math.ceil((max + 1) / 10) * 10
  while (used.has(String(n))) n += 10
  return String(n)
}

export const EMPTY_LINE = () => ({ account_id: '', debit: '', credit: '' })

export const inputCls = 'rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-lime/60'
export const selectCls = 'rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none focus:border-lime/60'
