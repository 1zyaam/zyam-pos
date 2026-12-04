// ZYAM POS v4 — Builder A1 shared helpers (admin money / reports / safety).
// Used ONLY by the 8 A1 pages. No store writes here except via the store API
// passed in by callers. Demo seed dates are 2026-12-02/03, so TODAY is fixed
// to the seed's latest day — using the real clock would make every report empty.
import { phxRecomputeRollups } from '../../lib/phoenix.js'

export const PHX_TODAY = '2026-12-03'
export const PHX_YESTERDAY = '2026-12-02'

export function isoOf(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
export function parseISO(s) {
  const [y, m, d] = String(s || '').split('-').map(Number)
  return new Date(y || 2026, (m || 1) - 1, d || 1)
}
export function addDaysISO(s, n) {
  const d = parseISO(s)
  d.setDate(d.getDate() + n)
  return isoOf(d)
}
export function eachDay(from, to) {
  const out = []
  let cur = from
  let guard = 0
  while (cur <= to && guard < 370) { out.push(cur); cur = addDaysISO(cur, 1); guard += 1 }
  return out
}
export function shortDayLabel(iso) {
  return iso.slice(5) // "12-03"
}
/** Resolve a period pill to a [from, to] range. `month` = current seed month. */
export function periodRange(period) {
  if (period === 'today') return [PHX_TODAY, PHX_TODAY]
  if (period === 'yesterday') return [PHX_YESTERDAY, PHX_YESTERDAY]
  if (period === '7d') return [addDaysISO(PHX_TODAY, -6), PHX_TODAY]
  if (period === '30d') return [addDaysISO(PHX_TODAY, -29), PHX_TODAY]
  if (period === '90d') return [addDaysISO(PHX_TODAY, -89), PHX_TODAY]
  if (period === 'month') return ['2026-12-01', PHX_TODAY]
  return [addDaysISO(PHX_TODAY, -6), PHX_TODAY]
}
export function inRange(date, from, to) { return date >= from && date <= to }
export function sum(rows, fn) { return rows.reduce((s, r) => s + (Number(fn(r)) || 0), 0) }

export function downloadCsv(filename, rows) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

/** Recipe cost per unit for a product (Rs), or null when it has no recipe. */
export function recipeCostPerUnit(productId, recipes, materials) {
  const r = recipes.find((x) => x.productId === productId)
  if (!r) return null
  if (typeof r.costPerUnit === 'number') return r.costPerUnit
  return r.lines.reduce((s, l) => {
    const m = materials.find((x) => x.id === l.materialId)
    return s + (m ? m.costPerUnit * l.qty : 0)
  }, 0)
}

/** Food cost of one order from recipes only.
 *  Returns { cost, uncovered } — uncovered = qty of items with no recipe. */
export function orderFoodCost(order, recipes, materials) {
  let cost = 0
  let uncovered = 0
  for (const line of order.items || []) {
    const rc = recipeCostPerUnit(line.productId, recipes, materials)
    if (rc == null) uncovered += line.qty
    else cost += rc * line.qty
  }
  return { cost: Math.round(cost), uncovered }
}

/** Salaries paid in a date range: payroll rows are month-level, so every
 *  payroll month that overlaps [from, to] contributes its `paid` total. */
export function salariesForPeriod(payroll, from, to) {
  const months = new Set(eachDay(from, to).map((d) => d.slice(0, 7)))
  return sum(payroll.filter((p) => months.has(String(p.month || '').slice(0, 7))), (p) => p.paid)
}

/** Recipe coverage of a list of orders, by item quantity. */
export function recipeCoverage(orders, recipes, materials) {
  let totalQty = 0
  let uncoveredQty = 0
  for (const o of orders || []) {
    for (const l of o.items || []) {
      totalQty += l.qty || 0
      if (recipeCostPerUnit(l.productId, recipes, materials) == null) uncoveredQty += l.qty || 0
    }
  }
  return { totalQty, uncoveredQty, withRecipeQty: totalQty - uncoveredQty }
}

/** THE canonical profit computation — the single source of truth used by
 *  Profit, Accounts and phxTodaySummary. Never compute profit inline:
 *  profit = sales − recipe food cost − expenses − salaries paid.
 *  Food cost counts ONLY items with a recipe (see recipeCoverage); items
 *  without a recipe contribute Rs 0 to food cost and are reported as
 *  `uncoveredQty`, never silently estimated. `payroll` is the list of
 *  payroll rows whose month falls in the period (or the month's rows for a
 *  monthly page); salaries = sum of `paid` on those rows. */
export function computeProfit({ store, orders, expenses, payroll }) {
  const sales = sum(orders, (o) => o.total)
  let foodCost = 0
  let uncoveredQty = 0
  for (const o of orders || []) {
    const fc = orderFoodCost(o, store.recipes, store.materials)
    foodCost += fc.cost
    uncoveredQty += fc.uncovered
  }
  const expenseTotal = sum(expenses, (e) => e.amount)
  const salaries = sum(payroll, (p) => p.paid)
  const gross = sales - foodCost
  const profit = gross - expenseTotal - salaries
  const totalQty = sum(orders, (o) => sum(o.items || [], (l) => l.qty))
  return {
    sales, foodCost, uncoveredQty, expenseTotal, salaries, gross, profit,
    totalQty, withRecipeQty: totalQty - uncoveredQty, orders: orders.length,
  }
}

/** Payment-method label key suffix used by pages (kept in i18n per page). */
export function methodName(m) {
  const map = { cash: 'Cash', bank: 'Bank', jazzcash: 'JazzCash', easypaisa: 'Easypaisa', card: 'Card', raast: 'Raast' }
  return map[m] || m || '—'
}

/** Activity-log sums for a filtered list. */
export function activitySums(log) {
  const by = (type) => log.filter((a) => a.type === type)
  return {
    deleted: by('bill-deleted'),
    voids: by('void'),
    discounts: by('discount'),
    refunds: by('refund'),
    drawer: by('drawer'),
    short: by('short'),
    priceChanges: by('price-change'),
    overrides: by('override'),
    system: log.filter((a) => a.type === 'login' || a.type === 'system' || a.type === 'support'),
  }
}

export { phxRecomputeRollups }
