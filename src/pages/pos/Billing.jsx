import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { placeOrder, voidOrder, recordPayment } from '../../lib/api'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import Receipt from '../../components/Receipt'
import { ConfirmModal } from '../../components/Modal.jsx'
import EmptyState from '../../components/EmptyState.jsx'
import { Icon } from '../../components/icons'

// Billing — REAL products from Supabase. The server (place_order) re-prices
// every line from its own products table, applies the best single deal and
// records real costs. The client total below is only an estimate — the
// SERVER total in the receipt is final.
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts render with fmtNum so Urdu mode shows Urdu-Indic digits.
const PAYMENT_METHODS = [
  { value: 'cash', labelKey: 'bill.pay_cash' },
  { value: 'card', labelKey: 'bill.pay_card' },
  { value: 'easypaisa', labelKey: 'bill.pay_easypaisa' },
  { value: 'jazzcash', labelKey: 'bill.pay_jazzcash' },
  { value: 'raast', labelKey: 'bill.pay_raast' },
  { value: 'udhaar', labelKey: 'bill.pay_udhaar' },
  { value: 'points', labelKey: 'bill.pay_points' },
]

const ORDER_TYPES = [
  { value: 'dinein', labelKey: 'bill.type_dinein' },
  { value: 'takeaway', labelKey: 'bill.type_takeaway' },
  { value: 'delivery', labelKey: 'bill.type_delivery' },
  { value: 'whatsapp', labelKey: 'bill.type_whatsapp' },
]

function tableParamFromHash() {
  const hash = window.location.hash || ''
  const q = hash.split('?')[1]
  if (!q) return ''
  try { return new URLSearchParams(q).get('table') || '' } catch { return '' }
}

export default function Billing() {
  const { business, businesses, switchBusiness, pinSession, loading, error } = useBusiness()
  const { t, fmtNum, fmtDateTime } = useLang()
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [tables, setTables] = useState([])
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [cart, setCart] = useState({})
  const [orderType, setOrderType] = useState('dinein')
  const [tableId, setTableId] = useState('')
  const [waiter, setWaiter] = useState('')
  // Delivery boy — delivery orders only; stored server-side in
  // orders.rider_name via place_order p_delivery_boy (migration 013).
  const [deliveryBoy, setDeliveryBoy] = useState('')
  // Void confirm target: null | 'receipt' | <order id>. The ConfirmModal
  // asks first; the actual void runs only from its onConfirm.
  const [voidTarget, setVoidTarget] = useState(null)
  const [method, setMethod] = useState('cash')
  const [customers, setCustomers] = useState([])
  const [customerId, setCustomerId] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const [receiptLines, setReceiptLines] = useState([])
  const [voided, setVoided] = useState(false)
  const [loadError, setLoadError] = useState('')
  // Orders list — every order for this business (today first), so open
  // orders can be voided or settled from the UI instead of being stuck.
  const [orders, setOrders] = useState([])
  const [ordersMsg, setOrdersMsg] = useState('')
  const [settleId, setSettleId] = useState(null)
  const [settleMethod, setSettleMethod] = useState('cash')
  const [settleAmount, setSettleAmount] = useState('')
  const [settleCustomerId, setSettleCustomerId] = useState('')
  const [settleBusy, setSettleBusy] = useState(false)

  // Translated labels with a data fallback (never show a raw key).
  function methodLabel(value) {
    const m = PAYMENT_METHODS.find((x) => x.value === value)
    if (!m) return value
    const s = t(m.labelKey)
    return s === m.labelKey ? value : s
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

  useEffect(() => {
    setTableId(tableParamFromHash())
  }, [])

  useEffect(() => {
    if (!business?.id || pinSession) return
    let cancelled = false
    async function load() {
      try {
        const [{ data: prods, error: perr }, { data: cats }, { data: tbls }, { data: custs }] = await Promise.all([
          supabase.from('products').select('id, name, price, cost, stock, low_stock_at, category_id, active').eq('business_id', business.id).eq('active', true).gt('price', 0).order('name'),
          supabase.from('categories').select('id, name').eq('business_id', business.id).order('sort_order').order('name'),
          supabase.from('pos_tables').select('id, label, status').eq('business_id', business.id).order('label'),
          supabase.from('customers').select('id, name').eq('business_id', business.id).order('name'),
        ])
        if (perr) throw perr
        if (cancelled) return
        setProducts(prods || [])
        setCategories(cats || [])
        setTables(tbls || [])
        setCustomers(custs || [])
        refreshOrders()
      } catch (e) {
        if (!cancelled) setLoadError(e.message || t('bill.load_products_failed'))
      }
    }
    load()
    return () => { cancelled = true }
  }, [business?.id, pinSession])

  // Reload the menu grid after an order/void — the grid used to keep
  // showing the old stock (e.g. 23 after a void restored it to 24).
  async function refreshProducts() {
    if (!business?.id) return
    try {
      const { data: prods } = await supabase.from('products').select('id, name, price, cost, stock, low_stock_at, category_id, active').eq('business_id', business.id).eq('active', true).gt('price', 0).order('name')
      if (prods) setProducts(prods)
    } catch { /* stale stock display is cosmetic — never block billing */ }
  }

  async function refreshOrders() {
    if (!business?.id) return
    try {
      const { data: ords, error: oerr } = await supabase
        .from('orders').select('id, order_no, type, status, total, table_id, waiter_name, rider_name, created_at')
        .eq('business_id', business.id).order('created_at', { ascending: false }).limit(30)
      if (oerr) throw oerr
      const ids = (ords || []).map((o) => o.id)
      let paidByOrder = {}
      if (ids.length) {
        const { data: pays } = await supabase.from('payments').select('order_id, amount').in('order_id', ids)
        for (const p of pays || []) paidByOrder[p.order_id] = (paidByOrder[p.order_id] || 0) + Number(p.amount || 0)
      }
      setOrders((ords || []).map((o) => ({ ...o, paid: paidByOrder[o.id] || 0 })))
    } catch (e) {
      setOrdersMsg(e.message || t('bill.load_orders_failed'))
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (catFilter !== 'all' && p.category_id !== catFilter) return false
      if (q && !p.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [products, search, catFilter])

  const lines = useMemo(
    () => Object.entries(cart)
      .map(([id, qty]) => ({ ...products.find((p) => p.id === id), qty }))
      .filter((l) => l.id && l.qty > 0),
    [cart, products]
  )
  const clientTotal = lines.reduce((s, l) => s + Number(l.price || 0) * l.qty, 0)

  const add = (p) => setCart((c) => ({ ...c, [p.id]: (c[p.id] || 0) + 1 }))
  const dec = (p) => setCart((c) => {
    const next = { ...c }
    next[p.id] = (next[p.id] || 0) - 1
    if (next[p.id] <= 0) delete next[p.id]
    return next
  })
  const removeLine = (p) => setCart((c) => {
    const next = { ...c }
    delete next[p.id]
    return next
  })

  // Today's open/paid order per table — the table dropdown shows occupied
  // tables with their order number (pos_tables.status alone goes stale).
  const orderByTable = useMemo(() => {
    const map = {}
    for (const o of orders) {
      if (o.table_id && (o.status === 'open' || o.status === 'paid') && !map[o.table_id]) map[o.table_id] = o
    }
    return map
  }, [orders])

  async function checkout() {
    if (lines.length === 0 || busy) return
    // Udhaar is credit: it MUST belong to a customer, otherwise the money
    // is owed by nobody. The server enforces this too.
    if (method === 'udhaar' && !customerId) {
      setMsg(t('bill.udhaar_customer_required'))
      return
    }
    // Points pay from the customer's real balance (server verifies +
    // deducts), so Points also needs a customer.
    if (method === 'points' && !customerId) {
      setMsg(t('bill.points_customer_required'))
      return
    }
    setBusy(true)
    setMsg(t('bill.placing_msg'))
    setReceipt(null)
    setVoided(false)
    try {
      const res = await placeOrder({
        p_business_id: business.id,
        p_branch_id: null,
        p_type: orderType,
        p_table_id: orderType === 'dinein' && tableId ? tableId : null,
        p_items: lines.map((l) => ({ product_id: l.id, qty: l.qty })),
        // FULL PAYMENT: the server records this payment at the SERVER total
        // (tax + deal included). The client amount is only a pre-tax
        // estimate — recording it left every cash order "open" with Baaki.
        p_payments: [{ method, amount: clientTotal }],
        p_pay_full: true,
        p_customer_id: (method === 'udhaar' || method === 'points') ? customerId : null,
        p_waiter: waiter.trim() || null,
        p_delivery_boy: orderType === 'delivery' ? (deliveryBoy.trim() || null) : null,
      })
      setReceipt(res)
      setReceiptLines(lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price })))
      setCart({})
      setCustomerId('')
      refreshOrders()
      refreshProducts()
      if (Number(res?.total) !== clientTotal) {
        setMsg(t('bill.server_total_diff', { server: fmtRs(res?.total), estimate: fmtRs(clientTotal) }))
      } else {
        setMsg(t('bill.order_placed'))
      }
    } catch (err) {
      const m = err?.message || ''
      if (m.includes('timed out')) {
        // The server call is atomic — a timed-out checkout may still have
        // placed the order. Never blind-retry: check the Orders list first.
        setMsg(t('bill.timeout_check'))
      } else if (m.includes('access_denied')) {
        const reason = m.split('access_denied:')[1]?.trim() || ''
        setMsg(
          reason === 'frozen' ? t('bill.access_frozen')
          : reason === 'suspended' ? t('bill.access_suspended')
          : reason === 'trial_expired' ? t('bill.access_trial')
          : t('bill.access_other', { reason: reason || m })
        )
      } else if (m.includes('insufficient_stock')) {
        setMsg(t('bill.low_stock', { detail: m.split('insufficient_stock:')[1]?.trim() || '' }))
      } else if (m.includes('product_not_found')) {
        setMsg(t('bill.product_not_found'))
      } else if (m.includes('udhaar_customer_required')) {
        setMsg(t('bill.udhaar_customer_required'))
      } else if (m.includes('points_customer_required')) {
        setMsg(t('bill.points_customer_required'))
      } else if (m.includes('insufficient_points')) {
        setMsg(t('bill.insufficient_points'))
      } else {
        setMsg(t('bill.order_failed', { msg: m }))
      }
    } finally {
      setBusy(false)
    }
  }

  async function voidReceipt() {
    if (!receipt?.order_id) return
    setVoidTarget(null)
    setBusy(true)
    try {
      await voidOrder(receipt.order_id)
      setVoided(true)
      setMsg(t('bill.void_done'))
      refreshOrders()
      refreshProducts()
    } catch (err) {
      setMsg(t('bill.void_failed', { msg: err.message }))
    } finally {
      setBusy(false)
    }
  }

  async function voidOrderRow(orderId) {
    if (!orderId || settleBusy) return
    setVoidTarget(null)
    setSettleBusy(true)
    setOrdersMsg('')
    try {
      await voidOrder(orderId)
      setOrdersMsg(t('bill.void_done_orders'))
      refreshOrders()
      refreshProducts()
    } catch (err) {
      setOrdersMsg(t('bill.void_failed', { msg: err.message }))
    } finally {
      setSettleBusy(false)
    }
  }

  function openSettle(o) {
    setSettleId(o.id)
    setSettleMethod('cash')
    setSettleAmount(String(Math.max(0, Number(o.total || 0) - Number(o.paid || 0))))
    setSettleCustomerId('')
    setOrdersMsg('')
  }

  async function settleOrderRow(o) {
    if (!o || settleBusy) return
    const amount = Number(settleAmount)
    if (!amount || amount <= 0) return setOrdersMsg(t('bill.settle_amount_invalid'))
    if (settleMethod === 'udhaar' && !settleCustomerId) {
      return setOrdersMsg(t('bill.settle_udhaar_customer'))
    }
    if (settleMethod === 'points' && !settleCustomerId) {
      return setOrdersMsg(t('bill.settle_points_customer'))
    }
    setSettleBusy(true)
    setOrdersMsg('')
    try {
      await recordPayment({ p_order_id: o.id, p_method: settleMethod, p_amount: amount, p_reference: null, p_customer_id: (settleMethod === 'udhaar' || settleMethod === 'points') ? settleCustomerId : null })
      setOrdersMsg(t('bill.payment_recorded'))
      setSettleId(null)
      refreshOrders()
    } catch (err) {
      const m = err.message || ''
      if (m.includes('insufficient_points')) setOrdersMsg(t('bill.settle_points_low'))
      else setOrdersMsg(t('bill.settle_failed', { msg: m }))
    } finally {
      setSettleBusy(false)
    }
  }

  function newOrder() {
    setReceipt(null)
    setReceiptLines([])
    setVoided(false)
    setMsg('')
    setWaiter('')
    setDeliveryBoy('')
    setTableId('')
  }

  // Download receipt — a standalone self-contained HTML receipt file
  // (white, print-ready, same content as the Receipt component, inline
  // styles, no external deps). A real generated receipt file, not a
  // screenshot. Filename: receipt-{order_no}.html
  function escHtml(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  }
  function downloadReceipt() {
    if (!receipt) return
    const total = Number(receipt.total || 0)
    const paid = Number(receipt.paid || 0)
    const balance = Math.max(0, total - paid)
    const title = business?.branding?.invoice_prefix
      ? `${escHtml(business.branding.invoice_prefix)}${receipt.order_no}`
      : `Receipt — Order #${receipt.order_no}`
    const lineRows = (receiptLines || []).map((l) =>
      `<div style="display:flex;justify-content:space-between;gap:12px;font-size:14px;margin:6px 0;"><span>${fmtNum(l.qty)} × ${escHtml(l.name)}</span><span>${escHtml(fmtRs(Number(l.price || 0) * Number(l.qty || 0)))}</span></div>`).join('')
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title><style>body{margin:0;background:#eee;font-family:system-ui,sans-serif;color:#111}.r{max-width:340px;margin:24px auto;background:#fff;padding:24px 20px;text-align:center}.logo{width:44px;height:44px;line-height:44px;margin:0 auto;background:#c6f135;color:#141414;border-radius:12px;font-size:24px;font-weight:800}.h{font-size:20px;font-weight:800;margin:12px 0 4px}.s{font-size:12px;color:#444;margin:2px 0}.sep{border-top:1px dashed #999;margin:16px 0}.row{display:flex;justify-content:space-between;font-size:14px;margin:6px 0}.tot{display:flex;justify-content:space-between;font-size:16px;font-weight:800;border-top:1px dashed #999;padding-top:8px;margin-top:8px}.f{font-size:12px;font-weight:600;margin-top:4px}@media print{body{background:#fff}.r{margin:0;max-width:80mm}}</style></head><body><div class="r"><div class="logo">Z</div><div class="h">${escHtml(business?.name || 'ZYAM POS')}</div>${business?.phone ? `<p class="s">${escHtml(t('common.phone'))}: ${escHtml(business.phone)}</p>` : ''}${business?.address ? `<p class="s">${escHtml(business.address)}</p>` : ''}${business?.ntn_strn ? `<p class="s">${escHtml(t('bill.ntn_label', { code: business.ntn_strn }))}</p>` : ''}<div class="sep"></div><div style="font-size:14px;font-weight:700">${title}</div><p class="s">${escHtml(fmtDateTime(receipt.created_at || new Date().toISOString()))}</p><div class="sep"></div><div style="text-align:left">${lineRows}</div><div class="sep"></div><div class="row"><span>${escHtml(t('bill.subtotal'))}</span><span>${escHtml(fmtRs(receipt.subtotal))}</span></div><div class="row"><span>${escHtml(t('bill.discount'))}</span><span>−${escHtml(fmtRs(receipt.discount))}</span></div><div class="row"><span>${escHtml(t('bill.tax'))}</span><span>${escHtml(fmtRs(receipt.tax))}</span></div><div class="tot"><span>${escHtml(t('bill.total_final'))}</span><span>${escHtml(fmtRs(total))}</span></div><div class="row"><span>${escHtml(t('bill.paid'))}</span><span>${escHtml(fmtRs(paid))}</span></div>${balance > 0 ? `<div class="row" style="font-weight:700;color:#b91c1c"><span>${escHtml(t('bill.balance_due'))}</span><span>${escHtml(fmtRs(balance))}</span></div>` : ''}<div class="sep"></div>${business?.branding?.receipt_footer ? `<p class="f">${escHtml(business.branding.receipt_footer)}</p>` : ''}</div></body></html>`
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `receipt-${receipt.order_no}.html`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
            <Icon name="receipt" size={22} />
          </span>
          <span>{t('nav.billing')}{business ? ` — ${business.name}` : ''}</span>
        </h1>
        <p className="mt-1 text-white/60">{t('bill.subtitle')}</p>

        {loading ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('bill.login_required')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <h2 className="font-display text-xl font-extrabold">{t('bill.pin_title')}</h2>
            <p className="mt-2 text-sm text-white/70">
              {t('bill.pin_body')}
            </p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <>
            {error && <p className="mt-4 text-sm text-white/70">{error}</p>}
            {loadError && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{loadError}</p>}

            {receipt ? (
              <div className="mt-6">
                <Receipt business={business} receipt={receipt} lines={receiptLines} voided={voided} />
                {msg && <p className="mt-3 text-center text-sm text-white/70">{msg}</p>}
                <div className="mx-auto mt-5 flex max-w-[340px] flex-wrap justify-center gap-3">
                  <button onClick={newOrder} className="inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 font-bold text-ink"><Icon name="plus" size={18} />{t('bill.new_order')}</button>
                  {/* Print shows only when the printer is on (Settings;
                      defaults ON when never set). window.print() opens the
                      browser's native print dialog — in a headless/cloud
                      browser that dialog is never dismissed, so the click
                      looks frozen; on a real device it is a normal dialog. */}
                  {business.settings?.printer?.enabled !== false && (
                    <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 font-semibold"><Icon name="printer" size={18} />{t('ui.receipt_print')}</button>
                  )}
                  <button onClick={downloadReceipt} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 font-semibold"><Icon name="download" size={18} />{t('ui.receipt_download')}</button>
                  {!voided && (
                    <button onClick={() => setVoidTarget('receipt')} disabled={busy} className="inline-flex items-center gap-2 rounded-full border border-bad/60 px-5 py-3 font-semibold text-bad disabled:opacity-50">
                      <Icon name="trash" size={18} />{t('bill.void_order')}
                    </button>
                  )}
                </div>
                {voided && <p className="mt-3 text-center text-sm text-ok">{t('bill.voided_note')}</p>}
                <ConfirmModal
                  open={voidTarget === 'receipt'}
                  title={t('ui.confirm_void_title')}
                  body={t('ui.confirm_void_body', { no: receipt.order_no })}
                  confirmLabel={t('ui.confirm_void')}
                  cancelLabel={t('common.cancel')}
                  danger
                  busy={busy}
                  onConfirm={voidReceipt}
                  onCancel={() => setVoidTarget(null)}
                />
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="min-w-0 lg:col-span-2">
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('bill.search_placeholder')}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60"
                  />
                  <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                    <button onClick={() => setCatFilter('all')} className={catFilter === 'all' ? 'inline-flex shrink-0 items-center gap-1.5 rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink' : 'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-sm'}><Icon name="layers" size={14} />{t('common.all')}</button>
                    {categories.map((c) => (
                      <button key={c.id} onClick={() => setCatFilter(c.id)} className={catFilter === c.id ? 'inline-flex shrink-0 items-center gap-1.5 rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink' : 'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-sm'}><Icon name="tag" size={14} />{c.name}</button>
                    ))}
                  </div>
                  {filtered.length === 0 ? (
                    <EmptyState icon="box" vector="EmptyProducts" title={products.length === 0 ? t('bill.no_products') : t('bill.no_match')} />
                  ) : (
                    <div className="anim-stagger mt-4 grid gap-3 sm:grid-cols-2">
                      {filtered.map((p) => (
                        <button key={p.id} onClick={() => add(p)} className="card-lift rounded-2xl bg-midnight-card p-4 text-left hover:outline hover:outline-lime">
                          <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name="box" size={18} /></span>
                          <div className="font-semibold">{p.name}</div>
                          <div className="tnum mt-1 text-lime">{fmtRs(p.price)}</div>
                          <div className="mt-1 text-xs text-white/40">{t('bill.stock', { count: Number(p.stock || 0) })}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="min-w-0 rounded-2xl bg-midnight-card p-4">
                  <h2 className="flex items-center gap-2 font-bold"><Icon name="receipt" size={18} className="text-lime" />{t('bill.order')}</h2>
                  {lines.length === 0 && <EmptyState icon="receipt" vector="EmptyOrders" title={t('bill.empty_cart')} />}
                  {lines.map((l) => (
                    <div key={l.id} className="mt-3 flex items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1">{fmtNum(l.qty)} × {l.name}</span>
                      <button onClick={() => dec(l)} aria-label={t('bill.dec_aria')} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/20 font-bold"><Icon name="minus" size={14} /></button>
                      <button onClick={() => add(l)} aria-label={t('bill.inc_aria')} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/20 font-bold"><Icon name="plus" size={14} /></button>
                      <span className="tnum w-16 shrink-0 text-right">{fmtRs(Number(l.price) * l.qty)}</span>
                      <button onClick={() => removeLine(l)} aria-label={t('common.remove')} className="shrink-0 text-white/50 hover:text-bad"><Icon name="x" size={14} /></button>
                    </div>
                  ))}

                  <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
                    <label className="block text-xs font-semibold text-white/60">{t('bill.order_type')}
                      <select value={orderType} onChange={(e) => setOrderType(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                        {ORDER_TYPES.map((o) => <option key={o.value} value={o.value}>{t(o.labelKey)}</option>)}
                      </select>
                    </label>
                    {orderType === 'dinein' && tables.length > 0 && (
                      <label className="block text-xs font-semibold text-white/60">{t('bill.table')}
                        <select value={tableId} onChange={(e) => setTableId(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                          <option value="">{t('bill.no_table')}</option>
                          {tables.map((tb) => {
                            const o = orderByTable[tb.id]
                            return (
                              <option key={tb.id} value={tb.id}>
                                {tb.label}{o ? t('bill.table_occupied', { no: o.order_no, total: fmtRs(o.total) }) : t('bill.table_free')}
                              </option>
                            )
                          })}
                        </select>
                      </label>
                    )}
                    <label className="block text-xs font-semibold text-white/60">{t('bill.waiter')}
                      <input value={waiter} onChange={(e) => setWaiter(e.target.value)} placeholder={t('bill.waiter_placeholder')} className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60" />
                    </label>
                    {orderType === 'delivery' && (
                      <label className="block text-xs font-semibold text-white/60">{t('bill.delivery_boy')}
                        <input value={deliveryBoy} onChange={(e) => setDeliveryBoy(e.target.value)} placeholder={t('bill.delivery_boy_ph')} className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60" />
                      </label>
                    )}
                    <label className="block text-xs font-semibold text-white/60">{t('bill.payment_method')}
                      <select value={method} onChange={(e) => setMethod(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                        {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{t(m.labelKey)}</option>)}
                      </select>
                    </label>
                    {method === 'udhaar' && (
                      <label className="block text-xs font-semibold text-white/60">{t('bill.customer_udhaar')}
                        <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                          <option value="">{t('bill.customer_select')}</option>
                          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                    )}
                    {method === 'points' && (
                      <label className="block text-xs font-semibold text-white/60">{t('bill.customer_points')}
                        <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                          <option value="">{t('bill.customer_select')}</option>
                          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                    )}
                  </div>

                  <div className="mt-4 flex justify-between border-t border-white/10 pt-3 font-bold">
                    <span>{t('bill.estimate_total')}</span>
                    <span className="tnum text-lime">{fmtRs(clientTotal)}</span>
                  </div>
                  <p className="mt-1 text-xs text-white/40">{t('bill.estimate_note')}</p>
                  <button onClick={checkout} disabled={busy || lines.length === 0} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50">
                    <Icon name="cart" size={18} />
                    {busy ? t('bill.placing') : t('bill.complete_payment', { method: methodLabel(method) })}
                  </button>
                  {msg && <p className="mt-3 text-sm text-white/70">{msg}</p>}
                </div>
              </div>
            )}

            {/* Orders — recent orders for this business. An open order can
                be settled (remaining balance) or voided right here; before
                this list existed, open orders #1/#3 could not be voided
                from the UI at all. */}
            <div className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="flex items-center gap-2 font-display text-xl font-extrabold"><Icon name="receipt" size={20} className="text-lime" />{t('bill.orders')}</h2>
                <button onClick={refreshOrders} className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-1.5 text-sm font-semibold"><Icon name="refresh" size={14} />{t('common.refresh')}</button>
              </div>
              {ordersMsg && <p className="mt-3 text-sm text-white/70">{ordersMsg}</p>}
              {orders.length === 0 ? (
                <EmptyState icon="receipt" vector="EmptyOrders" title={t('bill.no_orders')} />
              ) : (
                <div className="mt-4 space-y-3">
                  {orders.map((o) => {
                    const balance = Math.max(0, Number(o.total || 0) - Number(o.paid || 0))
                    return (
                      <div key={o.id} className="rounded-2xl bg-midnight-card p-4">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-bold">{t('bill.order_no', { no: o.order_no })}</span>
                          <span className="text-white/50">{typeLabel(o.type)}{o.waiter_name ? ` · ${o.waiter_name}` : ''}</span>
                          <span className={`ml-auto rounded-full px-3 py-1 text-xs font-bold capitalize ${o.status === 'paid' ? 'bg-ok/15 text-ok' : o.status === 'voided' ? 'bg-white/10 text-white/60' : 'bg-warn/15 text-warn'}`}>{statusLabel(o.status)}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/70">
                          <span>{t('bill.total')} <span className="tnum font-semibold text-white">{fmtRs(o.total)}</span></span>
                          <span>{t('bill.paid')} <span className="tnum font-semibold text-white">{fmtRs(o.paid)}</span></span>
                          {balance > 0 && o.status !== 'voided' && (
                            <span className="font-semibold text-warn">{t('bill.balance', { amount: fmtRs(balance) })}</span>
                          )}
                          <span className="text-white/40">{fmtDateTime(o.created_at)}</span>
                        </div>
                        {o.status !== 'voided' && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {balance > 0 && (
                              <button onClick={() => (settleId === o.id ? setSettleId(null) : openSettle(o))} disabled={settleBusy} className="inline-flex items-center gap-1.5 rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink disabled:opacity-50">
                                <Icon name={settleId === o.id ? 'x' : 'check'} size={14} />
                                {settleId === o.id ? t('common.cancel') : t('bill.settle_balance')}
                              </button>
                            )}
                            <button onClick={() => setVoidTarget(o.id)} disabled={settleBusy} className="inline-flex items-center gap-1.5 rounded-full border border-bad/60 px-4 py-2 text-sm font-semibold text-bad disabled:opacity-50"><Icon name="trash" size={14} />{t('bill.void')}</button>
                          </div>
                        )}
                        {settleId === o.id && (
                          <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
                            <label className="text-xs font-semibold text-white/60">{t('bill.amount')}
                              <input type="number" min="1" step="0.01" value={settleAmount} onChange={(e) => setSettleAmount(e.target.value)} className="mt-1 w-32 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none" />
                            </label>
                            <label className="text-xs font-semibold text-white/60">{t('bill.method')}
                              <select value={settleMethod} onChange={(e) => setSettleMethod(e.target.value)} className="mt-1 rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                                {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{t(m.labelKey)}</option>)}
                              </select>
                            </label>
                            {settleMethod === 'udhaar' && (
                              <label className="text-xs font-semibold text-white/60">{t('bill.customer')}
                                <select value={settleCustomerId} onChange={(e) => setSettleCustomerId(e.target.value)} className="mt-1 rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                                  <option value="">{t('bill.customer_select')}</option>
                                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                              </label>
                            )}
                            {settleMethod === 'points' && (
                              <label className="text-xs font-semibold text-white/60">{t('bill.customer_points_label')}
                                <select value={settleCustomerId} onChange={(e) => setSettleCustomerId(e.target.value)} className="mt-1 rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                                  <option value="">{t('bill.customer_select')}</option>
                                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                              </label>
                            )}
                            <button onClick={() => settleOrderRow(o)} disabled={settleBusy} className="inline-flex items-center gap-1.5 rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink disabled:opacity-50">
                              <Icon name="check" size={14} />
                              {settleBusy ? t('common.saving') : t('bill.record_payment')}
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
              <ConfirmModal
                open={!!voidTarget && voidTarget !== 'receipt'}
                title={t('ui.confirm_void_title')}
                body={t('ui.confirm_void_body', { no: (orders.find((o) => o.id === voidTarget) || {}).order_no || '' })}
                confirmLabel={t('ui.confirm_void')}
                cancelLabel={t('common.cancel')}
                danger
                busy={settleBusy}
                onConfirm={() => voidOrderRow(voidTarget)}
                onCancel={() => setVoidTarget(null)}
              />
            </div>
          </>
        )}
        <p className="mt-6">
          <a href="#/pos" className="inline-flex items-center gap-1.5 text-lime"><Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}</a>
        </p>
      </div>
    </div>
  )
}
