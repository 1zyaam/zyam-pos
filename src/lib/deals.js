// ZYAM POS — client-side best-deal preview + order totals.
// Exact mirror of public.fn_best_deal + place_order tax math (schema.sql).
//
// WHY THIS EXISTS (receipt-total bug, 2026-12-07): the till used to charge
// subtotal + GST with NO deal, while the server applies its best deal and
// stores the lower total — so the customer paid the till's figure but the
// receipt showed less (INV-1044: till Rs 126, receipt Rs 113, Rs 13 over).
// The till now previews the SAME deal the server would apply, shows the
// discount line, and charges the discounted total — so till == receipt.
//
// MIRROR RULES (must stay in sync with fn_best_deal):
// - Best SINGLE deal wins (never stacks); discount rounded to 2dp.
// - kinds: percent (subtotal * value/100), rupees (min(value, subtotal)),
//   bogo (floor(qty/2) * product price), combo (combo items' price sum
//   minus value, only when every combo item's required qty is present).
// - Day mask: Mon=1..Sun=64; a deal applies only when today's bit is set.
// - Time window: start_time / end_time compared against the current time.
// - Server clock is UTC (Supabase default): now()/localtime are UTC, so
//   the day bit and the time window are evaluated in UTC here too. (Seed
//   deals carry no time window, so this only matters for timed deals.)
// - GST: tax = round((subtotal - discount) * rate, 2); the till charges
//   whole rupees, so charge = round(total) — the same figure formatMoney
//   shows on the receipt, so the charged total always equals the receipt
//   total. (The demo store uses these same functions, so demo till ==
//   demo receipt by construction.)

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100
}

// Normalise a time value ('HH:MM' | 'HH:MM:SS' | null | '') to 'HH:MM:SS'.
function normTime(v) {
  if (v == null || v === '') return null
  const s = String(v).trim()
  if (/^\d{2}:\d{2}$/.test(s)) return `${s}:00`
  return s
}

/**
 * Best deal for a cart, mirroring fn_best_deal.
 * @param {Array} deals - deal rows ({active, day_mask, start_time, end_time, kind, value, product_id, combo_items})
 * @param {Array} items - cart lines ({product_id, qty})
 * @param {Function} priceById - (productId) => base price (server prices from the products table)
 * @param {Date} [now] - clock (UTC); defaults to the current time
 * @returns {{ dealId: string|null, dealName: string|null, discount: number }}
 */
export function bestDeal(deals, items, priceById, now = new Date()) {
  const list = Array.isArray(deals) ? deals : []
  const lines = Array.isArray(items) ? items : []
  const subtotal = lines.reduce((a, it) => a + (Number(priceById(it.product_id)) || 0) * (Number(it.qty) || 0), 0)
  const qtyOf = (pid) => lines.reduce((a, it) => (it.product_id === pid ? a + (Number(it.qty) || 0) : a), 0)
  // Postgres extract(dow): Sun=0..Sat=6. Server now() is UTC.
  const dow = now.getUTCDay()
  const bit = 1 << ((dow + 6) % 7)
  const hhmmss = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}:${String(now.getUTCSeconds()).padStart(2, '0')}`
  let best = 0
  let bestId = null
  let bestName = null
  for (const d of list) {
    if (!d || d.active === false) continue
    if ((Number(d.day_mask ?? 127) & bit) === 0) continue
    const start = normTime(d.start_time)
    const end = normTime(d.end_time)
    if (start && hhmmss < start) continue
    if (end && hhmmss > end) continue
    let disc = 0
    if (d.kind === 'percent') {
      disc = (subtotal * Number(d.value || 0)) / 100
    } else if (d.kind === 'rupees') {
      disc = Math.min(Number(d.value || 0), subtotal)
    } else if (d.kind === 'bogo') {
      const have = qtyOf(d.product_id)
      if (have >= 2) disc = Math.floor(have / 2) * (Number(priceById(d.product_id)) || 0)
    } else if (d.kind === 'combo') {
      let comboSum = 0
      for (const it of d.combo_items || []) {
        const have = qtyOf(it.product_id)
        if (have == null || have < Number(it.qty || 0)) { comboSum = -1; break }
        comboSum += Number(it.qty || 0) * (Number(priceById(it.product_id)) || 0)
      }
      if (comboSum > 0) disc = Math.max(comboSum - Number(d.value || 0), 0)
    }
    if (disc > best) { best = disc; bestId = d.id ?? null; bestName = d.name ?? null }
  }
  return { dealId: bestId, dealName: bestName, discount: round2(best) }
}

/**
 * Server tax/total math for a discounted subtotal.
 * @returns {{ tax: number, total: number, charge: number }} tax/total exact
 *   to 2dp like the server; charge is the whole-rupee amount the till takes.
 */
export function calcTotals(subtotal, discount, gstRate) {
  const rate = Number(gstRate ?? 0.05) || 0
  const tax = round2((subtotal - discount) * rate)
  const total = round2(subtotal - discount + tax)
  return { tax, total, charge: Math.round(total) }
}
