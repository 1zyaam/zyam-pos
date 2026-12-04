// ZYAM POS v4 — Studio shared helpers (Builder S only).
// Small building blocks used by the 17 Studio pages: order math, the
// order card, pill toggles, steppers and the single place-order path so
// every page keeps the store consistent (totals from product prices,
// khata balance from unpaid orders, stock decremented on counter sales).
import { useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { phxSnapshot, phxRecomputeRollups, logStockMovement } from '../../lib/phoenix.js'
import { Button, Toggle } from '../../components/Button.jsx'
import { Icon } from '../../components/icons.jsx'
import { StatusPill } from '../../components/Table.jsx'
import { CountUp } from '../../components/feedback.jsx'

export const TODAY = '2026-12-03'
export const YESTERDAY = '2026-12-02'

export function money(n) { return formatMoney(Math.round(Number(n || 0))) }

/** Last 7 days ending TODAY, with per-day sales + order counts. */
export function last7Days(orders) {
  const out = []
  const base = new Date(`${TODAY}T12:00:00`)
  for (let i = 6; i >= 0; i--) {
    const d = new Date(base)
    d.setDate(base.getDate() - i)
    const iso = d.toISOString().slice(0, 10)
    const day = orders.filter((o) => o.date === iso)
    out.push({
      date: iso,
      label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
      full: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
      sales: day.reduce((s, o) => s + o.total, 0),
      count: day.length,
    })
  }
  return out
}

/** Sales grouped by item name over the given orders. */
export function salesByItem(orders) {
  const map = new Map()
  orders.forEach((o) => o.items.forEach((l) => {
    const cur = map.get(l.name) || { name: l.name, qty: 0, sales: 0 }
    cur.qty += l.qty
    cur.sales += l.lineTotal
    map.set(l.name, cur)
  }))
  return [...map.values()].sort((a, b) => b.sales - a.sales)
}

export const ORDER_STATUSES = ['new', 'confirmed', 'baking', 'ready', 'delivered']
export const STATUS_TONE = { new: 'blue', confirmed: 'amber', baking: 'amber', ready: 'green', delivered: 'green' }

export function statusLabel(status) {
  return t(`phx.kanban.${status === 'baking' ? 'baking' : status}`)
}

export function nextOrderNo(orders) {
  return (orders.reduce((m, o) => Math.max(m, o.orderNo || 0), 1180) + 1)
}

/**
 * The single place-order path. Computes totals from line prices, stores the
 * order, keeps the customer khata balance + ledger consistent, and refreshes
 * rollups. `api` is the object returned by usePhxStore().
 */
export function placeOrder(api, { customerId, customerName, customerPhone, items, discount = 0, advancePaid = 0, paymentMethod = 'cash', channel = 'counter', maker = 'in-house', notes = '', date = TODAY, status = 'new' }) {
  const store = phxSnapshot()
  const lines = items.map((l) => ({
    productId: l.productId || null, name: l.name, qty: l.qty,
    price: l.price, lineTotal: Math.round(l.price * l.qty), cost: l.cost || 0,
  }))
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0)
  const total = Math.max(0, Math.round(subtotal - discount))
  const paymentStatus = advancePaid >= total ? 'paid' : advancePaid > 0 ? 'partial' : 'udhaar'
  const now = new Date()
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const order = api.add('orders', {
    orderNo: nextOrderNo(store.orders), customerId: customerId || null,
    customerName, customerPhone: customerPhone || '', status, items: lines,
    subtotal, discount, total, advancePaid, balanceDue: Math.max(0, total - advancePaid),
    paymentStatus, paymentMethod, channel, maker, date, time, notes,
    costTotal: lines.reduce((s, l) => s + (l.cost || 0) * l.qty, 0),
  })
  if (customerId) {
    const c = store.customers.find((x) => x.id === customerId)
    if (c) {
      const balanceDue = Math.max(0, total - advancePaid)
      api.update('customers', customerId, {
        balance: (c.balance || 0) + balanceDue,
        lifetimeSpent: (c.lifetimeSpent || 0) + total,
        points: Math.floor(((c.lifetimeSpent || 0) + total) / 100),
      })
      api.add('khataLedger', { customerId, kind: 'debit', amount: total, note: `Order #${order.orderNo} — ${t('phx.customers.debit')}`, date })
      if (advancePaid > 0) api.add('khataLedger', { customerId, kind: 'credit', amount: advancePaid, note: `Advance — Order #${order.orderNo}`, date })
    }
  }
  phxRecomputeRollups()
  return order
}

/** Decrement product stock for counter sales (never below 0). */
export function decrementStock(api, lines) {
  const store = phxSnapshot()
  lines.forEach((l) => {
    if (!l.productId) return
    const p = store.products.find((x) => x.id === l.productId)
    if (p) {
      api.update('products', p.id, { stock: Math.max(0, (p.stock || 0) - l.qty) })
      logStockMovement({ productId: p.id, productName: p.name, type: 'sale', qty: -l.qty, reason: 'Counter sale', refId: l.orderId || '' })
    }
  })
}

/** One order card (kanban + Today list). */
export function OrderCard({ order, onAdvance, showAdvance = true }) {
  const idx = ORDER_STATUSES.indexOf(order.status)
  const next = ORDER_STATUSES[idx + 1]
  return (
    <div className="pressable rounded-xl border border-line bg-card p-3">
      <div className="min-w-0">
        <p className="text-[14px] leading-snug font-semibold break-words text-ink">#{order.orderNo} · {order.customerName}</p>
        <div className="mt-1.5"><StatusPill tone={STATUS_TONE[order.status]}>{statusLabel(order.status)}</StatusPill></div>
        <p className="mt-1.5 text-[12px] leading-snug break-words text-ink2">{order.items.map((l) => `${l.name} ×${l.qty}`).join(', ')}</p>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="tabular text-[14px] font-bold whitespace-nowrap text-ink">{money(order.total)}</span>
        <span className="flex items-center gap-1 text-[12px] whitespace-nowrap text-ink2"><Icon.clock size={13} />{order.time} · {order.date === TODAY ? t('common.today') : order.date}</span>
      </div>
      {order.balanceDue > 0 && (
        <p className="mt-1 text-[12px] font-medium text-warn">{t('phx.kanban.balanceDue')}: {money(order.balanceDue)}</p>
      )}
      {showAdvance && next && (
        <Button variant="secondary" size="s" className="mt-2 w-full" icon={<Icon.arrowRight size={14} />} onClick={() => onAdvance(order, next)}>
          {t('phx.kanban.advanceTo')} {statusLabel(next)}
        </Button>
      )}
    </div>
  )
}

/** Pill toggle group: [{id,label}] — single-select, lime active. */
export function Seg({ options, value, onChange, label }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-full bg-elevated p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)}
          className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${value === o.id ? 'bg-lime text-limeink' : 'text-ink2 hover:text-ink'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Payment method pills (Cash / Bank / JazzCash / Easypaisa). */
export function PayMethods({ value, onChange }) {
  const methods = [
    { id: 'cash', label: t('phx.studio.cash'), icon: Icon.wallet },
    { id: 'bank', label: t('phx.studio.bank'), icon: Icon.receipt },
    { id: 'jazzcash', label: t('phx.studio.jazzcash'), icon: Icon.zap },
    { id: 'easypaisa', label: t('phx.studio.easypaisa'), icon: Icon.zap },
  ]
  return (
    <div className="flex flex-wrap gap-2">
      {methods.map((m) => {
        const Ico = m.icon
        const active = value === m.id
        return (
          <button key={m.id} type="button" onClick={() => onChange(m.id)}
            className={`pressable flex h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-[13px] font-semibold ${active ? 'border-lime bg-lime/15 text-lime' : 'border-line bg-elevated text-ink2 hover:text-ink'}`}>
            <Ico size={15} />{m.label}
          </button>
        )
      })}
    </div>
  )
}

/** − value + stepper. */
export function Stepper({ value, onChange, min = 0, max = 999999, step = 1, label }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-line bg-elevated p-1" aria-label={label}>
      <button type="button" aria-label="Decrease" onClick={() => onChange(Math.max(min, value - step))}
        className="pressable flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-card text-ink hover:text-lime"><Icon.minus size={15} /></button>
      <span className="tabular min-w-10 text-center text-[15px] font-bold text-ink">{value}</span>
      <button type="button" aria-label="Increase" onClick={() => onChange(Math.min(max, value + step))}
        className="pressable flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-card text-ink hover:text-lime"><Icon.plus size={15} /></button>
    </span>
  )
}

/** Money row used in totals panels. */
export function MoneyRow({ label, value, bold = false, money: isMoney = true }) {
  return (
    <div className={`flex items-center justify-between py-1 ${bold ? 'text-[16px] font-bold text-ink' : 'text-[14px] text-ink2'}`}>
      <span>{label}</span>
      <span className="tabular">{isMoney ? <CountUp value={value} money /> : value}</span>
    </div>
  )
}

/** Small labelled switch row (used in Settings / Staff dialogs). */
export function SwitchRow({ label, hint, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-elevated p-3">
      <div className="min-w-0">
        <p className="text-[14px] font-medium text-ink">{label}</p>
        {hint && <p className="mt-0.5 text-[12px] text-ink2">{hint}</p>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  )
}

/** Hook: simple controlled form state. */
export function useForm(initial) {
  const [form, setForm] = useState(initial)
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const reset = () => setForm(initial)
  return { form, set, reset, setForm }
}
