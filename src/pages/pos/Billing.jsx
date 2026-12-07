// ZYAM POS v2 — Sell screen (DESIGN-BRIEF §6): fixed 3-zone register.
// Zone 1 product grid · Zone 2 live ticket · Zone 3 pinned Pay bar.
// 3–5 taps to a sale. Payment screen: 4 figures, 7 methods, keypad, quick amounts.
// GST own line, editable + restorable. Offline: queue + banner count.
import { useEffect, useMemo, useRef, useState } from 'react'
import { t, formatMoney, formatTime } from '../../lib/i18n/index.js'
import { listProducts, listCategories, listOrders, listCustomers, listDeals, placeOrder, voidOrder, recordPayment, getPinSession, isDemo } from '../../lib/data.js'
import { demoStore } from '../../lib/demo.js'
import { rpc } from '../../lib/rpc.js'
import { bestDeal, calcTotals } from '../../lib/deals.js'
import { enqueueOrder, isOnline } from '../../lib/offline.js'
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '../../theme/tokens.js'
import { Button } from '../../components/Button.jsx'
import { Icon, foodIconFor, foodTintFor } from '../../components/icons.jsx'
import { Modal, ConfirmModal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Receipt } from '../../components/Receipt.jsx'
import { StatusPill, orderStatusTone } from '../../components/Table.jsx'
import { pushToast, CountUp, EmptyState } from '../../components/feedback.jsx'
import { EmptyArt } from '../../components/vectors.jsx'
import { Skeleton } from '../../components/feedback.jsx'

const CATEGORY_COLORS = ['#22C55E', '#60A5FA', '#F59E0B', '#C6F135', '#EF4444']

export default function Billing({ business, tableId }) {
  const [products, setProducts] = useState(null)
  const [categories, setCategories] = useState([])
  const [orders, setOrders] = useState([])
  const [customers, setCustomers] = useState([])
  const [deals, setDeals] = useState([])
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState('All')
  const [cart, setCart] = useState([])
  const [type, setType] = useState('dinein')
  const [table, setTable] = useState(tableId || '')
  const [waiter, setWaiter] = useState('')
  const [rider, setRider] = useState('')
  // Delivery address (delivery type only): shown on the ticket + printed on
  // the receipt bill, like the reference ad's delivery-bill popup. Stored
  // server-side by place_order (migration 017, p_delivery_address); the
  // Orders delivery panel reads it back from the order row.
  const [address, setAddress] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [payOpen, setPayOpen] = useState(false)
  // Split payment: 1+ lines of { method, amount }. Lines must sum to the
  // order total; a line can be auto-filled with the remainder.
  const [payLines, setPayLines] = useState([{ id: 1, method: 'cash', amount: 0 }])
  const payLineId = useRef(2)
  const [tendered, setTendered] = useState('')
  const [modifierSize, setModifierSize] = useState('Regular')
  // Kitchen ticket created by "Send to kitchen" (real KOT row / open order).
  const [sentKot, setSentKot] = useState(null)
  const [sentCartKey, setSentCartKey] = useState('')
  const [sendingKot, setSendingKot] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [doneOrder, setDoneOrder] = useState(null)
  const [voidTarget, setVoidTarget] = useState(null)
  const [modifier, setModifier] = useState(null)
  // GST comes from the business branding (Settings → GST rate). The till
  // previews the server's own best deal (lib/deals.js mirrors fn_best_deal)
  // and charges the discounted total — the till never invents its own
  // discount or tax rate, and the charged total equals the receipt total.
  // (Before: the till charged subtotal + GST with no deal while the server
  // receipt showed the discounted total — INV-1044: till Rs 126, receipt
  // Rs 113, Rs 13 overpaid.)
  const gstRate = business?.branding?.tax_rate ?? 0.05
  const pinSession = getPinSession()
  const readOnly = !!pinSession

  useEffect(() => {
    if (!business) return undefined
    let alive = true
    listProducts(business.id).then((p) => { if (alive) setProducts(p) }).catch(() => { if (alive) setProducts([]) })
    listCategories(business.id).then((c) => { if (alive) setCategories(c) }).catch(() => {})
    listOrders(business.id, 30).then((o) => { if (alive) setOrders(o) }).catch(() => {})
    listCustomers(business.id).then((c) => { if (alive) setCustomers(c) }).catch(() => {})
    listDeals(business.id).then((d) => { if (alive) setDeals(d) }).catch(() => {})
    return () => { alive = false }
  }, [business])

  const visible = useMemo(() => {
    const list = (products || []).filter((p) => p.active !== false && p.price > 0)
    const q = search.trim().toLowerCase()
    return list.filter((p) => (cat === 'All' || p.category === cat || (p.category_id && categories.find((c) => c.id === p.category_id)?.name === cat)) && (!q || p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q)))
  }, [products, categories, search, cat])

  const subtotal = cart.reduce((a, l) => a + l.price * l.qty, 0)
  // Deal preview: same best deal the server would apply (fn_best_deal),
  // priced from base product prices like the server. GST is charged on the
  // discounted subtotal; `total` is the whole-rupee amount actually charged
  // — the same figure formatMoney shows on the receipt.
  const priceById = (id) => (products || []).find((p) => p.id === id)?.price ?? cart.find((l) => l.product_id === id)?.price ?? 0
  const deal = useMemo(() => bestDeal(deals, cart, priceById), [deals, cart, products])
  const discount = deal.discount
  const { tax, charge: total } = useMemo(() => calcTotals(subtotal, discount, gstRate), [subtotal, discount, gstRate])
  // Split-payment derived figures. "Cash received" only covers the cash
  // lines — card / wallet lines are exact, so change comes from cash only.
  const splitTotal = payLines.reduce((a, l) => a + (Number(l.amount) || 0), 0)
  const splitRemaining = total - splitTotal
  const cashPortion = payLines.filter((l) => l.method === 'cash').reduce((a, l) => a + (Number(l.amount) || 0), 0)
  const tenderedNum = Number(tendered) || 0
  const change = cashPortion > 0 ? Math.max(0, tenderedNum - cashPortion) : 0
  const cartKey = JSON.stringify(cart.map((l) => [l.product_id, l.size || 'Regular', l.qty, l.price]))
  // KOT only exists for restaurant-style modes (their sidebar has Tables + KOT).
  const kotApplies = ['restaurant', 'cafe', 'fast_food'].includes(business?.mode ?? 'restaurant')

  useEffect(() => { if (cart.length === 0) setSentKot(null) }, [cart.length])

  // Large = the product's own large price when the data has one
  // (priceLarge / a Large|Full variant), otherwise base +25% rounded.
  const largePriceFor = (p) => {
    if (p.priceLarge != null) return Math.round(Number(p.priceLarge))
    if (p.price_large != null) return Math.round(Number(p.price_large))
    const variant = (p.variants || []).find((v) => /large|full/i.test(v.label || ''))
    if (variant) return Math.round(Number(variant.price))
    return Math.round((Number(p.price) || 0) * 1.25)
  }
  const priceForSize = (p, size) => (size === 'Large' ? largePriceFor(p) : p.price)

  const addToCart = (p, qty = 1, size = 'Regular') => {
    if (readOnly) { pushToast(t('billing.pinReadOnly')); return }
    if ((p.stock ?? 0) <= 0 && p.track_stock !== false) { pushToast(t('billing.outOfStock')); return }
    const price = priceForSize(p, size)
    setCart((c) => {
      const found = c.find((l) => l.product_id === p.id && (l.size || 'Regular') === size)
      if (found) return c.map((l) => (l.product_id === p.id && (l.size || 'Regular') === size ? { ...l, qty: Math.min(l.qty + qty, 99) } : l))
      return [...c, { product_id: p.id, name: p.name, price, cost: p.cost || 0, qty, size }]
    })
  }
  const lineKey = (l) => `${l.product_id}__${l.size || 'Regular'}`
  const setQty = (key, qty) => {
    if (qty <= 0) { setCart((c) => c.filter((l) => lineKey(l) !== key)); return }
    setCart((c) => c.map((l) => (lineKey(l) === key ? { ...l, qty } : l)))
  }

  // --- Split-payment helpers -------------------------------------------
  const splitPayments = () => payLines.map((l) => ({ method: l.method, amount: Math.round(Number(l.amount) || 0) }))
  const updatePayLine = (id, patch) => setPayLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const addPayLine = () => setPayLines((ls) => [...ls, { id: payLineId.current++, method: 'card', amount: Math.max(0, total - ls.reduce((a, l) => a + (Number(l.amount) || 0), 0)) }])
  const removePayLine = (id) => setPayLines((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls))
  const fillRemainder = (id) => setPayLines((ls) => {
    const others = ls.filter((l) => l.id !== id).reduce((a, l) => a + (Number(l.amount) || 0), 0)
    return ls.map((l) => (l.id === id ? { ...l, amount: Math.max(0, total - others) } : l))
  })
  const openPay = () => {
    setPayLines([{ id: payLineId.current++, method: 'cash', amount: total }])
    setTendered('')
    setError('')
    setPayOpen(true)
  }

  // Receipt lines show the chosen size (Receipt.jsx prints the name only).
  const receiptItems = () => cart.map((l) => ({
    ...l,
    name: l.size === 'Large' ? `${l.name} (${t('billing.sizeLarge')})` : l.name,
    line_total: l.price * l.qty,
  }))

  // --- Send to kitchen: create a REAL KOT ticket, not a toast -----------
  const sendToKitchen = async () => {
    if (cart.length === 0 || readOnly || sendingKot) return
    if (sentKot) { pushToast(t('billing.kotAlreadySent', { no: sentKot.orderNo })); return }
    setSendingKot(true)
    try {
      const kotItems = cart.map((l) => ({
        product_id: l.product_id,
        name: l.size === 'Large' ? `${l.name} (${t('billing.sizeLarge')})` : l.name,
        qty: l.qty,
      }))
      const firedAt = new Date().toISOString()
      if (isDemo()) {
        // Demo store is what the Kitchen page reads (listKot → demo().kot):
        // append a real ticket in status 'new' so it shows up there.
        const s = demoStore.get()
        const ticket = {
          id: `k${Date.now()}`, order_id: null, order_no: s.nextOrderNo,
          type, waiter_name: waiter || '', status: 'new', fired_at: firedAt,
          items: kotItems, table_id: table || null,
        }
        s.kot.unshift(ticket)
        demoStore.save(s)
        setSentKot({ orderNo: ticket.order_no, firedAt, id: ticket.id })
        setSentCartKey(cartKey)
        pushToast(t('billing.kotSent', { no: ticket.order_no, time: formatTime(firedAt) }), { success: true })
      } else if (!isOnline()) {
        pushToast(t('billing.kotNeedsOnline'))
      } else {
        // Real mode: kot_tickets rows are created by place_order
        // (order_id is NOT NULL), so fire the ticket by placing an OPEN
        // (unpaid) order — p_payments: [] + p_pay_full: false. Checkout
        // later pays this order via record_payment instead of placing
        // a second one.
        const res = await rpc.placeOrder({
          p_business_id: business.id, p_branch_id: null,
          p_items: cart.map((l) => ({ product_id: l.product_id, qty: l.qty, size: l.size || 'Regular' })),
          p_type: type, p_table_id: table || null, p_payments: [],
          p_waiter: waiter || null, p_customer_id: customerId || null,
          p_pay_full: false, p_delivery_boy: rider || null,
          p_delivery_address: type === 'delivery' && address.trim() ? address.trim() : null,
        })
        setSentKot({ orderNo: res.order_no, firedAt, id: null, orderId: res.order_id, serverTotals: { subtotal: res.subtotal, discount: res.discount, tax: res.tax, total: res.total } })
        setSentCartKey(cartKey)
        listOrders(business.id, 30).then(setOrders).catch(() => {})
        // The server only fires a kot_tickets row when b.mode is
        // 'restaurant%'; cafe / fast_food get the open order but no KOT row.
        if (business.mode === 'restaurant') pushToast(t('billing.kotSent', { no: res.order_no, time: formatTime(firedAt) }), { success: true })
        else pushToast(t('billing.kotOrderOpened', { no: res.order_no, time: formatTime(firedAt) }), { success: true })
      }
    } catch (e) {
      pushToast(e.message || t('errors.tryAgain'))
    } finally { setSendingKot(false) }
  }

  const checkout = async () => {
    setError('')
    if (cart.length === 0) return
    const payments = splitPayments()
    if (payments.some((p) => p.amount <= 0)) { setError(t('billing.splitLinePositive')); return }
    if (payments.reduce((a, p) => a + p.amount, 0) !== total) { setError(t('billing.splitMustEqualTotal')); return }
    if (payments.some((p) => (p.method === 'udhaar' || p.method === 'points')) && !customerId) { setError(t('billing.udhaarNeedsCustomer')); return }
    if (cashPortion > 0 && tenderedNum < cashPortion) { setError(t('billing.tenderedShort')); return }
    const firstMethod = payments[0]?.method || 'cash'
    setLoading(true)
    try {
      // Backwards-compatible shape: `method` stays (first line, or 'split'
      // for multi-line) and the full lines ride in `payments`.
      const payload = {
        items: cart.map((l) => ({ product_id: l.product_id, qty: l.qty, size: l.size || 'Regular', price: l.price })),
        type, tableId: table || null, waiter, rider, customerId: customerId || null,
        address: type === 'delivery' ? address.trim() : '',
        gstRate,
        method: payments.length > 1 ? 'split' : firstMethod, payments,
      }
      let order
      if (!isOnline()) {
        // Offline: queue locally, show as queued sale; sync on reconnect.
        enqueueOrder({ ...payload, estimateTotal: total })
        order = { order_no: 'QUEUED', total, subtotal, discount, tax, status: 'open', created_at: new Date().toISOString(), items: receiptItems(), payment_method: payload.method, payments }
        pushToast('Offline — order queued, will sync when online.')
      } else if (!isDemo() && sentKot?.orderId && cartKey === sentCartKey) {
        // Kitchen order already exists (open) — pay it line by line instead
        // of placing a second order. record_payment flips it to paid once
        // the lines cover the total.
        for (const p of payments) {
          await recordPayment(business.id, sentKot.orderId, p.amount, p.method, customerId || null)
        }
        // Receipt shows the SERVER totals from when the open order was
        // placed (place_order already applied its best deal) — never the
        // till's preview figures, and never discount 0.
        const st = sentKot.serverTotals || {}
        order = { id: sentKot.orderId, order_no: sentKot.orderNo, total: st.total ?? total, subtotal: st.subtotal ?? subtotal, discount: st.discount ?? 0, tax: st.tax ?? tax, status: 'paid', created_at: new Date().toISOString(), items: receiptItems(), payment_method: payload.method, payments }
      } else if (isDemo()) {
        order = await placeOrder(business.id, payload)
        order = { ...order, items: receiptItems(), payment_method: payload.method, payments }
      } else {
        // Real mode: place_order already accepts a payments array
        // (p_pay_full=false branch records one payment row per line).
        // data.js placeOrder() still sends a single method, so call the
        // RPC directly here until it forwards payload.payments.
        const res = await rpc.placeOrder({
          p_business_id: business.id, p_branch_id: null,
          p_items: payload.items.map((it) => ({ product_id: it.product_id, qty: it.qty, size: it.size })),
          p_type: type, p_table_id: table || null, p_payments: payments,
          p_waiter: waiter || null, p_customer_id: customerId || null,
          p_pay_full: false, p_delivery_boy: rider || null,
          p_delivery_address: type === 'delivery' && address.trim() ? address.trim() : null,
        })
        order = {
          id: res.order_id, order_no: res.order_no,
          total: res.total ?? total, subtotal: res.subtotal ?? subtotal,
          discount: res.discount ?? 0, tax: res.tax ?? tax,
          status: res.status || 'paid', created_at: new Date().toISOString(),
          items: receiptItems(), payment_method: payload.method, payments,
        }
      }
      setDoneOrder({ ...order, delivery_address: type === 'delivery' && address.trim() ? address.trim() : undefined, rider_name: type === 'delivery' && rider.trim() ? rider.trim() : undefined })
      setCart([]); setPayOpen(false); setTendered(''); setAddress('')
      setSentKot(null); setSentCartKey('')
      const p = await listProducts(business.id).catch(() => null); if (p) setProducts(p)
      const o = await listOrders(business.id, 30).catch(() => null); if (o) setOrders(o)
    } catch (e) {
      const msg = String(e.message || '')
      if (msg.includes('insufficient_stock')) setError(t('billing.insufficientStock'))
      else if (msg.includes('access_denied')) setError(t('billing.accessDenied'))
      else if (msg.includes('timed out')) setError(t('billing.timeoutRetry'))
      else setError(msg || t('errors.tryAgain'))
    } finally { setLoading(false) }
  }

  const doVoid = async () => {
    if (!voidTarget) return
    try {
      await voidOrder(business.id, voidTarget.id)
      setOrders((o) => o.map((x) => x.id === voidTarget.id ? { ...x, status: 'voided' } : x))
      pushToast('Order voided — stock restored.', {})
      setDoneOrder(null)
    } catch (e) { pushToast(e.message || t('errors.tryAgain')) }
    setVoidTarget(null)
  }

  if (doneOrder) {
    return (
      <div className="mx-auto max-w-md py-6">
        {doneOrder.status === 'paid' && (
          <div className="art-pop mb-4 flex items-center justify-center gap-3 rounded-2xl border border-ok/40 bg-ok/10 px-4 py-3">
            <svg viewBox="0 0 24 24" className="check-draw h-6 w-6 shrink-0" aria-hidden="true">
              <path d="M4 12.5 L9.5 18 L20 6.5" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="text-[15px] font-bold text-ok">{t('orders.paymentReceived')}</span>
          </div>
        )}
        <Receipt order={doneOrder} business={business}
          onNewOrder={() => setDoneOrder(null)}
          onVoid={() => setVoidTarget(doneOrder)}
          onPrint={() => window.print()} />
        <ConfirmModal open={!!voidTarget} onClose={() => setVoidTarget(null)} onConfirm={doVoid}
          title={t('billing.voidOrder')} body={t('billing.voidConfirm')} confirmLabel={t('billing.voidOrder')} danger />
      </div>
    )
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{t('billing.title')}</h1>
        <span className="text-[13px] text-ink2">{business?.name} · {t(`billing.${type}`)}</span>
        <span className="flex-1" />
        <Button variant="ghost" size="s" icon={<Icon.refresh size={15} />} onClick={() => listOrders(business.id, 30).then(setOrders).catch(() => {})}>{t('common.refresh')}</Button>
      </div>
      {readOnly && (
        <div className="mb-3 rounded-xl border border-line bg-elevated px-4 py-2.5 text-[13px] font-medium text-ink2">
          {t('billing.pinReadOnly')}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        {/* Zone 1 — product grid */}
        <div>
          <div className="relative">
            <Icon.search size={18} className="absolute top-3.5 left-3 text-ink2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('billing.searchItems')} className="h-11 w-full pl-10" />
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            <CatChip label={t('common.all')} active={cat === 'All'} onClick={() => setCat('All')} />
            {categories.map((c, i) => (
              <CatChip key={c.id} label={c.name} color={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} active={cat === c.name} onClick={() => setCat(c.name)} />
            ))}
          </div>
          {!products && <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>}
          {products && visible.length === 0 && (
            <div className="mt-4"><EmptyState art="stock" title={t('inventory.noProducts')} body={t('inventory.noProductsSub')} /></div>
          )}
          <div className="stagger mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {visible.slice(0, 24).map((p) => {
              const out = p.track_stock !== false && (p.stock ?? 0) <= 0
              const lowLeft = p.track_stock !== false && (p.stock ?? 0) >= 1 && (p.stock ?? 0) <= 5
              return (
                <button key={p.id} type="button" disabled={out}
                  onClick={() => addToCart(p)}
                  onContextMenu={(e) => { e.preventDefault(); setModifierSize('Regular'); setModifier(p) }}
                  className={`min-h-[72px] cursor-pointer rounded-2xl border p-3 text-left transition-all active:scale-[0.97] ${out ? 'border-line bg-elevated opacity-50' : 'border-line bg-card hover:border-lime/60'}`}>
                  <span className="flex items-start justify-between gap-2">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${foodTintFor(p)}`}>{(() => { const F = foodIconFor(p); return <F size={20} /> })()}</span>
                    <span className="tabular mt-1 text-[15px] font-bold text-limetext">{formatMoney(p.price)}</span>
                  </span>
                  <span className="mt-2 block truncate text-[14px] font-semibold">{p.name}</span>
                  <span className="mt-0.5 block text-[11px] text-ink2">
                    {out ? t('billing.outOfStock') : lowLeft ? t('billing.onlyLeft', { n: p.stock }) : `Stock: ${p.stock}`}
                  </span>
                </button>
              )
            })}
          </div>
          <p className="mt-3 text-[12px] text-ink3">Tap = add instantly. Right-click / long-press = options.</p>
        </div>

        {/* Zone 2 — live ticket + Zone 3 pinned Pay bar */}
        <div className="flex flex-col rounded-2xl border border-line bg-card">
          <div className="border-b border-line p-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{t('billing.newSale')}</span>
              <span className="mono text-[12px] text-ink2">{table ? `Table ${table}` : ''}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Order type">
                {['dinein', 'takeaway', 'delivery', 'whatsapp'].map((ty) => <option key={ty} value={ty}>{t(`billing.${ty}`)}</option>)}
              </Select>
              <TextInput placeholder={t('billing.waiter')} value={waiter} onChange={(e) => setWaiter(e.target.value)} />
            </div>
            {type === 'delivery' && (
              <>
                <TextInput className="mt-2" placeholder={t('billing.rider')} value={rider} onChange={(e) => setRider(e.target.value)} />
                <TextInput className="mt-2" placeholder={t('orders.deliveryAddress')} value={address} onChange={(e) => setAddress(e.target.value)} />
              </>
            )}
            <Select className="mt-2" value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-label="Customer">
              <option value="">{t('billing.customer')} ({t('common.optional')})</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.phone || ''}</option>)}
            </Select>
          </div>

          <div className="min-h-[180px] flex-1 overflow-y-auto p-4">
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center text-ink2">
                <EmptyArt kind="orders" />
                <p className="mt-3 text-[14px]">{t('billing.emptyTicket')}</p>
              </div>
            ) : cart.map((l) => {
              const prod = (products || []).find((p) => p.id === l.product_id)
              const F = foodIconFor(prod || { name: l.name })
              return (
              <div key={lineKey(l)} className="line-in mb-2 flex items-center gap-2">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${foodTintFor(prod || { name: l.name })}`}><F size={17} /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-medium">{l.name}</div>
                  <div className="tabular text-[12px] text-ink2">{formatMoney(l.price)} each{l.size === 'Large' ? ` · ${t('billing.sizeLarge')}` : ''}</div>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Decrease quantity" onClick={() => setQty(lineKey(l), l.qty - 1)}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink">{l.qty === 1 ? <Icon.trash size={16} /> : <Icon.minus size={16} />}</button>
                  <span className="tabular w-6 text-center font-bold">{l.qty}</span>
                  <button type="button" aria-label="Increase quantity" onClick={() => setQty(lineKey(l), l.qty + 1)}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink"><Icon.plus size={16} /></button>
                </div>
                <span className="tabular w-20 text-right text-[14px] font-semibold">{formatMoney(l.price * l.qty)}</span>
              </div>
              )
            })}
          </div>

          <div className="border-t border-line p-4">
            <div className="space-y-1 text-[14px]">
              <div className="flex justify-between"><span className="text-ink2">{t('common.subtotal')}</span><span className="tabular"><CountUp value={subtotal} money /></span></div>
              {discount > 0 && <div className="flex justify-between"><span className="text-ink2">{t('common.discount')}{deal.dealName ? ` — ${deal.dealName}` : ''}</span><span className="tabular">−<CountUp value={discount} money /></span></div>}
              <div className="flex justify-between"><span className="text-ink2">{t('common.tax')} ({Math.round(gstRate * 100)}%)</span><span className="tabular"><CountUp value={tax} money /></span></div>
              <div className="flex justify-between pt-1 text-[20px] font-bold"><span>{t('common.total')}</span><span className="tabular"><CountUp value={total} money /></span></div>
              <p className="text-[11px] text-ink3">{t('billing.estimateNote')}</p>
            </div>
            <div className="mt-3 flex flex-col gap-2">
              {kotApplies && (
                <Button variant="secondary" className="w-full" icon={<Icon.kitchen size={16} />} disabled={cart.length === 0 || readOnly || sendingKot || !!sentKot} onClick={sendToKitchen}>
                  {sentKot ? t('billing.kotSentLabel', { no: sentKot.orderNo }) : t('billing.sendKitchen')}
                </Button>
              )}
              <Button size="l" className="w-full" disabled={cart.length === 0 || readOnly} onClick={openPay}>
                {t('billing.charge', { amount: formatMoney(total) })}
              </Button>
            </div>
            {cart.length > 0 && (
              <button type="button" onClick={() => { const last = cart[cart.length - 1]; if (last) setQty(lineKey(last), last.qty - 1) }}
                className="mt-2 w-full cursor-pointer text-center text-[13px] font-medium text-ink2 underline underline-offset-2">{t('billing.undoLast')}</button>
            )}
          </div>
        </div>
      </div>

      {/* Recent orders */}
      <div className="mt-6">
        <h2 className="mb-2 text-lg font-semibold">{t('billing.recentOrders')}</h2>
        <div className="stagger space-y-2">
          {orders.slice(0, 8).map((o) => (
            <div key={o.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card px-4 py-3">
              <span className="mono text-[13px] font-bold">#{o.order_no}</span>
              <StatusPill tone={orderStatusTone(o.status)}>{o.status}</StatusPill>
              <span className="text-[13px] text-ink2">{o.type} · {o.waiter_name || ''}</span>
              <span className="tabular ml-auto font-bold">{formatMoney(o.total)}</span>
              {o.status === 'open' && (
                <Button size="s" variant="secondary" onClick={() => setVoidTarget(o)}>{t('billing.voidOrder')}</Button>
              )}
            </div>
          ))}
          {orders.length === 0 && <p className="text-ink2">{t('common.noData')}</p>}
        </div>
      </div>

      {/* Payment screen */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={t('billing.paymentMethod')}
        footer={<>
          <Button variant="secondary" onClick={() => setPayOpen(false)}>{t('common.cancel')}</Button>
          <Button size="l" loading={loading} onClick={checkout}>{t('billing.pay', { amount: formatMoney(total) })}</Button>
        </>}>
        {type === 'delivery' && (
          <div className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-elevated p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-lime/15 text-lime"><Icon.bike size={18} /></span>
            <div className="min-w-0 text-[14px]">
              <p className="font-semibold">{t('orders.deliveryTitle')} · {t('orders.itemsLabel', { n: cart.reduce((a, l) => a + l.qty, 0) })}</p>
              <p className="truncate text-ink2">{address.trim() || '—'}{rider.trim() ? ` · ${rider.trim()}` : ''}</p>
            </div>
          </div>
        )}
        <div className="grid grid-cols-4 gap-2 text-center">
          {[
            [t('billing.totalDue'), total],
            [t('billing.totalPaying'), splitTotal],
            [t('billing.payLeft'), Math.max(0, total - splitTotal)],
            [t('billing.change'), change],
          ].map(([label, val]) => (
            <div key={label} className="rounded-lg bg-elevated p-2">
              <div className="text-[11px] text-ink2">{label}</div>
              <div className="tabular text-[15px] font-bold">{formatMoney(val)}</div>
            </div>
          ))}
        </div>
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[14px] font-semibold">{t('billing.splitPayment')}</span>
            <span className={`text-[13px] font-medium ${splitRemaining === 0 ? 'text-ok' : 'text-warn'}`}>
              {t('billing.remainingToAllocate')}: {formatMoney(splitRemaining)}
            </span>
          </div>
          <div className="space-y-2">
            {payLines.map((l) => (
              <div key={l.id} className="flex items-center gap-2">
                <Select value={l.method} onChange={(e) => updatePayLine(l.id, { method: e.target.value })} aria-label={t('billing.paymentMethod')} className="flex-1">
                  {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
                </Select>
                <TextInput inputMode="numeric" value={String(l.amount)} onChange={(e) => updatePayLine(l.id, { amount: Number(e.target.value.replace(/[^0-9]/g, '')) || 0 })} aria-label={t('billing.amount')} className="tabular w-28 text-right font-bold" />
                <button type="button" onClick={() => fillRemainder(l.id)} className="h-11 shrink-0 cursor-pointer rounded-lg bg-elevated px-2 text-[12px] font-semibold whitespace-nowrap">{t('billing.fillRemainder')}</button>
                {payLines.length > 1 && (
                  <button type="button" aria-label={t('billing.removeLine')} onClick={() => removePayLine(l.id)} className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-elevated text-bad"><Icon.x size={16} /></button>
                )}
              </div>
            ))}
          </div>
          <Button variant="secondary" size="s" className="mt-2" onClick={addPayLine}>+ {t('billing.addPaymentLine')}</Button>
        </div>
        <div className="mt-4">
          <Field label={t('billing.cashReceived')}>
            <TextInput inputMode="numeric" value={tendered} onChange={(e) => setTendered(e.target.value.replace(/[^0-9]/g, ''))} placeholder="0" className="tabular text-lg font-bold" />
          </Field>
          <div className="mt-2 flex gap-2">
            {[100, 500, 1000, 5000].map((a) => (
              <button key={a} type="button" onClick={() => setTendered(String(a))} className="pressable h-10 flex-1 cursor-pointer rounded-lg bg-elevated text-[14px] font-semibold text-ink">{formatMoney(a)}</button>
            ))}
            <button type="button" onClick={() => setTendered(String(cashPortion > 0 ? cashPortion : total))} className="h-10 flex-1 cursor-pointer rounded-lg bg-lime text-[14px] font-bold text-limeink">{t('billing.exact')}</button>
          </div>
        </div>
        {error && <p className="mt-3 text-[13px] font-medium text-bad" role="alert">{error}</p>}
      </Modal>

      {/* Modifier sheet (two-speed tile: hold opens options) */}
      <Modal open={!!modifier} onClose={() => setModifier(null)} title={modifier?.name || ''}
        footer={<Button onClick={() => { if (modifier) addToCart(modifier, 1, modifierSize); setModifier(null) }}>{t('billing.addToOrder', { amount: modifier ? formatMoney(priceForSize(modifier, modifierSize)) : '' })}</Button>}>
        <p className="text-[14px] text-ink2">{t('billing.modifiers')} — {t('billing.chooseSize')}</p>
        <div className="mt-3 flex gap-2">
          {['Regular', 'Large'].map((s) => {
            const price = modifier ? priceForSize(modifier, s) : 0
            return (
              <button key={s} type="button" onClick={() => setModifierSize(s)}
                className={`h-14 flex-1 cursor-pointer rounded-lg border px-2 ${modifierSize === s ? 'border-lime bg-lime/10 text-limetext' : 'border-line bg-card text-ink'}`}>
                <span className="block text-[14px] font-semibold">{t(s === 'Regular' ? 'billing.sizeRegular' : 'billing.sizeLarge')}</span>
                <span className="tabular block text-[13px]">{formatMoney(price)}</span>
              </button>
            )
          })}
        </div>
      </Modal>

      <ConfirmModal open={!!voidTarget} onClose={() => setVoidTarget(null)} onConfirm={doVoid}
        title={t('billing.voidOrder')} body={t('billing.voidConfirm')} confirmLabel={t('billing.voidOrder')} danger />
    </div>
  )
}

function CatChip({ label, color, active, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className={`flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold ${active ? 'bg-lime text-limeink' : 'border border-line bg-card text-ink'}`}>
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
      {label}
    </button>
  )
}
