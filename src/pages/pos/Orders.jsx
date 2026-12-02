// Orders — ALL orders in one place (not just the last 30 on Billing).
// Filters as tabs: All, Running (open), Completed (paid), Bill pending
// (open OR paid < total — unpaid / partially paid / udhaar), Online
// (type 'whatsapp' — the online-order type in the orders.check; the
// whatsapp_orders table tracks the same orders by order_id), Delivery
// (type 'delivery', with the delivery boy's name on each row —
// orders.rider_name, written by place_order p_delivery_boy, migration 013).
// Customer name: orders has NO customer_id column — the only order->
// customer link is customer_ledger (udhaar debit rows), so the customer is
// resolved from there. Search filters by order no / customer / waiter /
// delivery boy. Clicking a row expands an inline detail panel with the
// Receipt component; voiding from here uses ConfirmModal too.
// Language (i18n): every label/message goes through t() (ord.* keys).
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { voidOrder, recordPayment } from '../../lib/api'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import Receipt from '../../components/Receipt'
import { ConfirmModal } from '../../components/Modal.jsx'

const ORDER_TYPES = [
  { value: 'dinein', labelKey: 'bill.type_dinein' },
  { value: 'takeaway', labelKey: 'bill.type_takeaway' },
  { value: 'delivery', labelKey: 'bill.type_delivery' },
  { value: 'whatsapp', labelKey: 'bill.type_whatsapp' },
]

const TABS = [
  { key: 'all', labelKey: 'ord.all' },
  { key: 'running', labelKey: 'ord.running' },
  { key: 'completed', labelKey: 'ord.completed' },
  { key: 'pending', labelKey: 'ord.pending' },
  { key: 'paypending', labelKey: 'ord.pay_pending' },
  { key: 'online', labelKey: 'ord.online' },
  { key: 'delivery', labelKey: 'ord.delivery' },
]

export default function Orders() {
  const { business, businesses, switchBusiness, pinSession, loading, error } = useBusiness()
  const { t, fmtDateTime } = useLang()
  const [orders, setOrders] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [loadError, setLoadError] = useState('')
  const [msg, setMsg] = useState('')
  const [expandedId, setExpandedId] = useState(null)
  const [detailLines, setDetailLines] = useState({})
  const [detailLoading, setDetailLoading] = useState(false)
  const [voidTarget, setVoidTarget] = useState(null)
  const [voidBusy, setVoidBusy] = useState(false)
  // Customer-web payment confirmation (migration 014): "Payment Received"
  // records the order's own JazzCash/Easypaisa method at the full total
  // via the existing record_payment RPC; the 014 record_payment flips
  // payment_received + payment_proof_status when fully paid.
  const [payTarget, setPayTarget] = useState(null)
  const [payBusy, setPayBusy] = useState(false)

  // True when this is a customer-web order still waiting for its manual
  // JazzCash/Easypaisa payment to be confirmed by the client.
  function isPayPending(o) {
    return o.payment_method != null && !o.payment_received && o.status !== 'voided'
  }
  function proofLabel(o) {
    if (o.payment_received || o.payment_proof_status === 'received') return t('ord.proof_received')
    if (o.payment_proof_status === 'sent') return t('ord.proof_sent')
    return t('ord.proof_none')
  }

  function typeLabel(value) {
    const m = ORDER_TYPES.find((x) => x.value === value)
    if (!m) return value
    const s = t(m.labelKey)
    return s === m.labelKey ? value : s
  }
  function statusLabel(value) {
    const k = `bill.status_${value || ''}`
    const s = t(k)
    return s === k ? value : s
  }

  // Stale-data guard (Pass 2): the effect-driven refresh is cancelled
  // when the business switches mid-fetch, so a late response for the old
  // business can never overwrite the new business's orders. Manual
  // refreshes (button / void / payment) pass no predicate — they always
  // fetch for the business that is current when they run.
  async function refreshOrders(isCancelled = () => false) {
    if (!business?.id) return
    try {
      const { data: ords, error: oerr } = await supabase
        .from('orders')
        .select('id, order_no, type, status, subtotal, discount, tax, total, table_id, waiter_name, rider_name, customer_name, customer_phone, delivery_address, payment_method, payment_proof_status, payment_received, created_at')
        .eq('business_id', business.id).order('created_at', { ascending: false }).limit(100)
      if (oerr) throw oerr
      if (isCancelled()) return
      const ids = (ords || []).map((o) => o.id)
      let paidByOrder = {}
      let customerByOrder = {}
      if (ids.length) {
        const [{ data: pays }, { data: ledger }] = await Promise.all([
          supabase.from('payments').select('order_id, amount').in('order_id', ids),
          supabase.from('customer_ledger').select('order_id, customer_id, customers(name)').in('order_id', ids).eq('kind', 'debit'),
        ])
        if (isCancelled()) return
        for (const p of pays || []) paidByOrder[p.order_id] = (paidByOrder[p.order_id] || 0) + Number(p.amount || 0)
        for (const l of ledger || []) {
          if (l.order_id && l.customers?.name && !customerByOrder[l.order_id]) customerByOrder[l.order_id] = l.customers.name
        }
      }
      // Customer-web orders carry the customer name on the order itself
      // (orders.customer_name, migration 014); the ledger name is only a
      // fallback for in-POS udhaar orders.
      setOrders((ords || []).map((o) => ({ ...o, paid: paidByOrder[o.id] || 0, customer: o.customer_name || customerByOrder[o.id] || '' })))
      setLoadError('')
    } catch (e) {
      if (!isCancelled()) setLoadError(e.message || t('bill.load_orders_failed'))
    }
  }

  useEffect(() => {
    // PIN sessions never load the order list (same early return as
    // before) — clear the skeleton so it does not stick on forever.
    if (!business?.id || pinSession) { setListLoading(false); return }
    let cancelled = false
    setListLoading(true)
    refreshOrders(() => cancelled).finally(() => { if (!cancelled) setListLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orders.filter((o) => {
      const balance = Math.max(0, Number(o.total || 0) - Number(o.paid || 0))
      if (tab === 'running' && o.status !== 'open') return false
      if (tab === 'completed' && o.status !== 'paid') return false
      if (tab === 'pending' && !(o.status === 'open' || balance > 0)) return false
      if (tab === 'paypending' && !(o.payment_method != null && !o.payment_received && o.status !== 'voided')) return false
      if (tab === 'online' && o.type !== 'whatsapp') return false
      if (tab === 'delivery' && o.type !== 'delivery') return false
      if (q) {
        const hay = [String(o.order_no), o.customer || '', o.customer_phone || '', o.waiter_name || '', o.rider_name || ''].join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [orders, tab, search])

  async function toggleExpand(o) {
    if (expandedId === o.id) { setExpandedId(null); return }
    setExpandedId(o.id)
    if (detailLines[o.id]) return
    setDetailLoading(true)
    try {
      const { data } = await supabase
        .from('order_items').select('qty, price, products(name)')
        .eq('order_id', o.id)
      setDetailLines((d) => ({ ...d, [o.id]: (data || []).map((r) => ({ name: r.products?.name || t('kot.item_fallback'), qty: r.qty, price: r.price })) }))
    } catch { /* detail lines are nice-to-have; the receipt totals still show */ }
    finally { setDetailLoading(false) }
  }

  async function doVoid() {
    if (!voidTarget || voidBusy) return
    setVoidBusy(true)
    try {
      await voidOrder(voidTarget)
      setVoidTarget(null)
      setExpandedId(null)
      setMsg(t('bill.void_done_orders'))
      refreshOrders()
    } catch (err) {
      setMsg(t('bill.void_failed', { msg: err.message }))
    } finally {
      setVoidBusy(false)
    }
  }

  async function doPaymentReceived() {
    const target = orders.find((o) => o.id === payTarget)
    if (!target || payBusy) return
    setPayBusy(true)
    try {
      // The order's own manual method at the full order total; the 014
      // record_payment flips payment_received + proof status when paid.
      await recordPayment({ p_order_id: target.id, p_method: target.payment_method, p_amount: target.total })
      setPayTarget(null)
      setMsg(t('ord.payment_recorded'))
      refreshOrders()
    } catch (err) {
      setMsg(t('ord.payment_failed', { msg: err.message }))
    } finally {
      setPayBusy(false)
    }
  }

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">{t('nav.orders')}{business ? ` — ${business.name}` : ''}</h1>
        <p className="mt-1 text-white/60">{t('ord.search_ph')}</p>

        {loading ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('common.login_first')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <>
            {error && <p className="mt-4 text-sm text-white/70">{error}</p>}
            {loadError && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{loadError}</p>}
            {msg && <p className="mt-4 text-sm text-white/70">{msg}</p>}

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('ord.search_ph')}
              className="mt-6 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60"
            />
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {TABS.map((tb) => (
                <button
                  key={tb.key}
                  onClick={() => setTab(tb.key)}
                  className={tab === tb.key ? 'shrink-0 rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink' : 'shrink-0 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-sm'}
                >
                  {t(tb.labelKey)}
                </button>
              ))}
              <button onClick={refreshOrders} className="ml-auto shrink-0 rounded-full border border-white/20 px-4 py-1.5 text-sm font-semibold">{t('common.refresh')}</button>
            </div>

            {listLoading ? (
              <div className="mt-4 space-y-3" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-2 rounded-2xl bg-midnight-card p-4">
                    <div className="skeleton h-5 w-2/3" />
                    <div className="skeleton h-4 w-1/2" />
                  </div>
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <p className="mt-6 text-sm text-white/50">{t('ord.no_orders')}</p>
            ) : (
              <div className="mt-4 space-y-3">
                {filtered.map((o) => {
                  const balance = Math.max(0, Number(o.total || 0) - Number(o.paid || 0))
                  const expanded = expandedId === o.id
                  return (
                    <div key={o.id} className="rounded-2xl bg-midnight-card p-4">
                      <button onClick={() => toggleExpand(o)} className="block w-full text-left">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-bold">{t('bill.order_no', { no: o.order_no })}</span>
                          <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold">{typeLabel(o.type)}</span>
                          <span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${o.status === 'paid' ? 'bg-ok/15 text-ok' : o.status === 'voided' ? 'bg-white/10 text-white/60' : 'bg-warn/15 text-warn'}`}>{statusLabel(o.status)}</span>
                          <span className="ml-auto text-white/40">{fmtDateTime(o.created_at)}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/70">
                          <span>{t('ord.total')} <span className="tnum font-semibold text-white">{fmtRs(o.total)}</span></span>
                          <span>{t('ord.paid')} <span className="tnum font-semibold text-white">{fmtRs(o.paid)}</span></span>
                          {balance > 0 && o.status !== 'voided' && (
                            <span className="font-semibold text-warn">{t('ord.balance')} {fmtRs(balance)}</span>
                          )}
                          {o.customer && <span>{t('ord.customer')}: {o.customer}</span>}
                          {o.customer_phone && <span>{t('ord.customer_phone')}: {o.customer_phone}</span>}
                          {o.payment_method && (
                            <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold capitalize">{o.payment_method}</span>
                          )}
                          {isPayPending(o) && (
                            <span className="rounded-full bg-warn/15 px-2 py-0.5 text-xs font-bold text-warn">{proofLabel(o)}</span>
                          )}
                          {o.waiter_name && <span>{t('ord.waiter')}: {o.waiter_name}</span>}
                          {o.type === 'delivery' && o.rider_name && (
                            <span className="font-semibold text-lime">{t('ord.delivery_boy')}: {o.rider_name}</span>
                          )}
                          <span className="ml-auto text-lime">{expanded ? '▲' : t('ord.view_receipt')}</span>
                        </div>
                      </button>
                      {expanded && (
                        <div className="mt-4 border-t border-white/10 pt-4">
                          {detailLoading && !detailLines[o.id] ? (
                            <p className="text-center text-sm text-white/50">{t('common.loading')}</p>
                          ) : (
                            <Receipt
                              business={business}
                              receipt={{ order_no: o.order_no, subtotal: o.subtotal, discount: o.discount, tax: o.tax, total: o.total, paid: o.paid, status: o.status, created_at: o.created_at }}
                              lines={detailLines[o.id] || []}
                              voided={o.status === 'voided'}
                            />
                          )}
                          {o.status !== 'voided' && !pinSession && (
                            <div className="mt-4 text-center">
                              {isPayPending(o) && (
                                <button onClick={() => setPayTarget(o.id)} disabled={payBusy} className="mr-2 rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">{t('ord.payment_received_btn')}</button>
                              )}
                              <button onClick={() => setVoidTarget(o.id)} disabled={voidBusy} className="rounded-full border border-bad/60 px-5 py-3 font-semibold text-bad disabled:opacity-50">{t('bill.void_order')}</button>
                            </div>
                          )}
                          {o.payment_method && (
                            <div className="mt-4 space-y-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/70">
                              <div>{t('ord.pay_method')}: <span className="font-semibold capitalize text-white">{o.payment_method}</span> · {proofLabel(o)}</div>
                              {o.customer_phone && <div>{t('ord.customer_phone')}: {o.customer_phone}</div>}
                              {o.delivery_address && <div>{t('ord.delivery_address')}: {o.delivery_address}</div>}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            <ConfirmModal
              open={!!voidTarget}
              title={t('ui.confirm_void_title')}
              body={t('ui.confirm_void_body', { no: (orders.find((o) => o.id === voidTarget) || {}).order_no || '' })}
              confirmLabel={t('ui.confirm_void')}
              cancelLabel={t('common.cancel')}
              danger
              busy={voidBusy}
              onConfirm={doVoid}
              onCancel={() => setVoidTarget(null)}
            />
            <ConfirmModal
              open={!!payTarget}
              title={t('ord.confirm_payment_title')}
              body={t('ord.confirm_payment_body', {
                no: (orders.find((o) => o.id === payTarget) || {}).order_no || '',
                amount: fmtRs((orders.find((o) => o.id === payTarget) || {}).total || 0),
                method: (orders.find((o) => o.id === payTarget) || {}).payment_method || '',
              })}
              confirmLabel={t('ord.payment_received_btn')}
              cancelLabel={t('common.cancel')}
              busy={payBusy}
              onConfirm={doPaymentReceived}
              onCancel={() => setPayTarget(null)}
            />
          </>
        )}
        <p className="mt-6">
          <a href="#/pos" className="text-lime">← {t('common.back_to_dashboard')}</a>
        </p>
      </div>
    </div>
  )
}
