import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { placeOrder, voidOrder, recordPayment } from '../../lib/api'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import PosNav from '../../components/PosNav'

// Billing — REAL products from Supabase. The server (place_order) re-prices
// every line from its own products table, applies the best single deal and
// records real costs. The client total below is only an estimate — the
// SERVER total in the receipt is final.
const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'easypaisa', label: 'Easypaisa' },
  { value: 'jazzcash', label: 'JazzCash' },
  { value: 'raast', label: 'Raast' },
  { value: 'udhaar', label: 'Udhaar' },
  { value: 'points', label: 'Points' },
]

const ORDER_TYPES = [
  { value: 'dinein', label: 'Dine-in' },
  { value: 'takeaway', label: 'Takeaway' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'whatsapp', label: 'WhatsApp' },
]

function tableParamFromHash() {
  const hash = window.location.hash || ''
  const q = hash.split('?')[1]
  if (!q) return ''
  try { return new URLSearchParams(q).get('table') || '' } catch { return '' }
}

export default function Billing() {
  const { business, businesses, switchBusiness, pinSession, loading, error } = useBusiness()
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [tables, setTables] = useState([])
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [cart, setCart] = useState({})
  const [orderType, setOrderType] = useState('dinein')
  const [tableId, setTableId] = useState('')
  const [waiter, setWaiter] = useState('')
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
        if (!cancelled) setLoadError(e.message || 'Products load nahi ho sake.')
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
        .from('orders').select('id, order_no, type, status, total, table_id, waiter_name, created_at')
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
      setOrdersMsg(e.message || 'Orders load nahi ho sake.')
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
      setMsg('Udhaar ke liye customer chunna zaroori hai — neeche customer select karein.')
      return
    }
    // Points pay from the customer's real balance (server verifies +
    // deducts), so Points also needs a customer.
    if (method === 'points' && !customerId) {
      setMsg('Points se payment ke liye customer chunna zaroori hai — neeche customer select karein.')
      return
    }
    setBusy(true)
    setMsg('Placing order… (server prices it — client prices are never trusted.)')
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
      })
      setReceipt(res)
      setReceiptLines(lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price })))
      setCart({})
      setCustomerId('')
      refreshOrders()
      refreshProducts()
      if (Number(res?.total) !== clientTotal) {
        setMsg(`Server total (${fmtRs(res?.total)}) aapke estimate (${fmtRs(clientTotal)}) se mukhtalif hai — server total final hai (deal/tax ke baad).`)
      } else {
        setMsg('Order place ho gaya.')
      }
    } catch (err) {
      const m = err?.message || 'Order place nahi ho saka.'
      if (m.includes('timed out')) {
        // The server call is atomic — a timed-out checkout may still have
        // placed the order. Never blind-retry: check the Orders list first.
        setMsg('Connection slow thi — order place ho gaya ho sakta hai. Neeche Orders list check karein, phir dobara try karein.')
      } else if (m.includes('access_denied')) {
        const reason = m.split('access_denied:')[1]?.trim() || ''
        setMsg(
          reason === 'frozen' ? 'Access band hai — account frozen hai. Data safe hai; dobara payment par continue hoga.'
          : reason === 'suspended' ? 'Access band hai — account suspended hai.'
          : reason === 'trial_expired' ? 'Access band hai — 7-day free trial khatam ho gaya. Subscription lein.'
          : `Access band hai: ${reason || m}`
        )
      } else if (m.includes('insufficient_stock')) {
        setMsg(`Stock kam hai: ${m.split('insufficient_stock:')[1]?.trim() || ''} — quantity kam karein ya stock barhayein.`)
      } else if (m.includes('product_not_found')) {
        setMsg('Koi item ab active nahi — list refresh kar ke dobara try karein.')
      } else if (m.includes('udhaar_customer_required')) {
        setMsg('Udhaar ke liye customer chunna zaroori hai — customer select karein.')
      } else if (m.includes('points_customer_required')) {
        setMsg('Points se payment ke liye customer chunna zaroori hai — customer select karein.')
      } else if (m.includes('insufficient_points')) {
        setMsg('Is customer ke points kam hain — Points se payment nahi ho sakti. (Rs 100 spent = 1 point; 1 point = Rs 1.)')
      } else {
        setMsg(`Order place nahi ho saka: ${m}`)
      }
    } finally {
      setBusy(false)
    }
  }

  async function voidReceipt() {
    if (!receipt?.order_id) return
    setBusy(true)
    try {
      await voidOrder(receipt.order_id)
      setVoided(true)
      setMsg('Order void ho gaya — stock bilkul wapas aa gaya hai.')
      refreshOrders()
      refreshProducts()
    } catch (err) {
      setMsg(`Void nahi ho saka: ${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  async function voidOrderRow(orderId) {
    if (!orderId || settleBusy) return
    setSettleBusy(true)
    setOrdersMsg('')
    try {
      await voidOrder(orderId)
      setOrdersMsg('Order void ho gaya — stock wapas aa gaya hai.')
      refreshOrders()
      refreshProducts()
    } catch (err) {
      setOrdersMsg(`Void nahi ho saka: ${err.message}`)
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
    if (!amount || amount <= 0) return setOrdersMsg('Sahi amount likhein.')
    if (settleMethod === 'udhaar' && !settleCustomerId) {
      return setOrdersMsg('Udhaar settle ke liye customer chunna zaroori hai.')
    }
    if (settleMethod === 'points' && !settleCustomerId) {
      return setOrdersMsg('Points settle ke liye customer chunna zaroori hai.')
    }
    setSettleBusy(true)
    setOrdersMsg('')
    try {
      await recordPayment({ p_order_id: o.id, p_method: settleMethod, p_amount: amount, p_reference: null, p_customer_id: (settleMethod === 'udhaar' || settleMethod === 'points') ? settleCustomerId : null })
      setOrdersMsg('Payment record ho gayi.')
      setSettleId(null)
      refreshOrders()
    } catch (err) {
      const m = err.message || ''
      if (m.includes('insufficient_points')) setOrdersMsg('Is customer ke points kam hain — Points se payment nahi ho sakti.')
      else setOrdersMsg(`Settle nahi ho saka: ${m}`)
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
    setTableId('')
  }

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Billing{business ? ` — ${business.name}` : ''}</h1>
        <p className="mt-1 text-white/60">Search karein, item tap karein, payment complete karein. Price aur deal server lagata hai.</p>

        {loading ? (
          <p className="mt-6 text-white/60">Loading…</p>
        ) : !business ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">Billing ke liye pehle login karein.</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login</a>
          </div>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <h2 className="font-display text-xl font-extrabold">Billing ke liye email login chahiye</h2>
            <p className="mt-2 text-sm text-white/70">
              Aap PIN session mein hain — orders sirf owner ke email login se place hote hain (server ownership check karta hai). Dashboard, reports aur tables dekh sakte hain, billing nahi.
            </p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login karein</a>
          </div>
        ) : (
          <>
            {error && <p className="mt-4 text-sm text-white/70">{error}</p>}
            {loadError && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{loadError}</p>}

            {receipt ? (
              <div id="print-area" className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-6">
                {/* Business profile + branding from Settings — a receipt
                    without the business name, phone and footer is not a
                    real receipt. */}
                <h2 className="font-display text-xl font-extrabold">{business.name}</h2>
                {business.phone && <p className="mt-0.5 text-sm text-white/60">Phone: {business.phone}</p>}
                {business.address && <p className="text-sm text-white/60">{business.address}</p>}
                {business.ntn_strn && <p className="text-sm text-white/60">NTN / STRN: {business.ntn_strn}</p>}
                <p className="mt-2 text-sm text-white/60">
                  {business.branding?.invoice_prefix
                    ? `Invoice ${business.branding.invoice_prefix}${receipt.order_no}`
                    : `Receipt — Order #${receipt.order_no}`}
                </p>
                <p className="mt-1 text-sm text-white/60">Status: <span className="font-semibold text-lime">{voided ? 'voided' : receipt.status}</span></p>
                <div className="mt-4 space-y-2">
                  {receiptLines.map((l) => (
                    <div key={l.name} className="flex justify-between text-sm">
                      <span>{l.qty} × {l.name}</span>
                      <span className="tnum">Rs {Number(l.price) * l.qty}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 space-y-1 border-t border-white/10 pt-3 text-sm">
                  <div className="flex justify-between"><span className="text-white/60">Subtotal</span><span className="tnum">{fmtRs(receipt.subtotal)}</span></div>
                  <div className="flex justify-between"><span className="text-white/60">Discount (server deal)</span><span className="tnum">−{fmtRs(receipt.discount)}</span></div>
                  <div className="flex justify-between"><span className="text-white/60">Tax</span><span className="tnum">{fmtRs(receipt.tax)}</span></div>
                  <div className="flex justify-between font-bold"><span>Total (server — final)</span><span className="tnum text-lime">{fmtRs(receipt.total)}</span></div>
                  <div className="flex justify-between"><span className="text-white/60">Paid</span><span className="tnum">{fmtRs(receipt.paid)}</span></div>
                  {Number(receipt.total) > Number(receipt.paid) && (
                    <div className="flex justify-between text-warn"><span>Baaki (balance due)</span><span className="tnum">{fmtRs(Number(receipt.total) - Number(receipt.paid))}</span></div>
                  )}
                </div>
                {business.branding?.receipt_footer && (
                  <p className="mt-4 border-t border-white/10 pt-3 text-center text-sm text-white/60">{business.branding.receipt_footer}</p>
                )}
                {msg && <p className="mt-3 text-sm text-white/70">{msg}</p>}
                <div className="mt-5 flex flex-wrap gap-3">
                  <button onClick={newOrder} className="rounded-full bg-lime px-5 py-3 font-bold text-ink">New order</button>
                  {/* Print shows only when the printer is on (Settings;
                      defaults ON when never set). window.print() opens the
                      browser's native print dialog — in a headless/cloud
                      browser that dialog is never dismissed, so the click
                      looks frozen; on a real device it is a normal dialog. */}
                  {business.settings?.printer?.enabled !== false && (
                    <button onClick={() => window.print()} className="rounded-full border border-white/20 px-5 py-3 font-semibold">Print receipt</button>
                  )}
                  {!voided && (
                    <button onClick={voidReceipt} disabled={busy} className="rounded-full border border-bad/60 px-5 py-3 font-semibold text-bad disabled:opacity-50">
                      Void this order
                    </button>
                  )}
                </div>
                {voided && <p className="mt-3 text-sm text-ok">Void ho gaya — stock wapas aa gaya hai.</p>}
              </div>
            ) : (
              <div className="mt-6 grid gap-6 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Item search karein… (naam se)"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60"
                  />
                  <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                    <button onClick={() => setCatFilter('all')} className={catFilter === 'all' ? 'shrink-0 rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink' : 'shrink-0 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-sm'}>All</button>
                    {categories.map((c) => (
                      <button key={c.id} onClick={() => setCatFilter(c.id)} className={catFilter === c.id ? 'shrink-0 rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink' : 'shrink-0 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-sm'}>{c.name}</button>
                    ))}
                  </div>
                  {filtered.length === 0 ? (
                    <p className="mt-6 text-sm text-white/50">
                      {products.length === 0 ? 'Abhi koi active product nahi — pehle Inventory mein products add karein.' : 'Koi item match nahi kar raha.'}
                    </p>
                  ) : (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {filtered.map((p) => (
                        <button key={p.id} onClick={() => add(p)} className="rounded-2xl bg-midnight-card p-4 text-left hover:outline hover:outline-lime">
                          <div className="font-semibold">{p.name}</div>
                          <div className="tnum mt-1 text-lime">{fmtRs(p.price)}</div>
                          <div className="mt-1 text-xs text-white/40">Stock: {Number(p.stock || 0)}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-midnight-card p-4">
                  <h2 className="font-bold">Order</h2>
                  {lines.length === 0 && <p className="mt-2 text-sm text-white/50">Tap items to add them.</p>}
                  {lines.map((l) => (
                    <div key={l.id} className="mt-3 flex items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1">{l.qty} × {l.name}</span>
                      <button onClick={() => dec(l)} aria-label="Kam karein" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/20 font-bold">−</button>
                      <button onClick={() => add(l)} aria-label="Barhayein" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/20 font-bold">+</button>
                      <span className="tnum w-16 shrink-0 text-right">Rs {Number(l.price) * l.qty}</span>
                      <button onClick={() => removeLine(l)} aria-label="Remove" className="shrink-0 text-white/50 hover:text-bad">✕</button>
                    </div>
                  ))}

                  <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
                    <label className="block text-xs font-semibold text-white/60">Order type
                      <select value={orderType} onChange={(e) => setOrderType(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                        {ORDER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select>
                    </label>
                    {orderType === 'dinein' && tables.length > 0 && (
                      <label className="block text-xs font-semibold text-white/60">Table
                        <select value={tableId} onChange={(e) => setTableId(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                          <option value="">No table</option>
                          {tables.map((t) => {
                            const o = orderByTable[t.id]
                            return (
                              <option key={t.id} value={t.id}>
                                {t.label}{o ? ` — Occupied · Order #${o.order_no} (${fmtRs(o.total)})` : ' (free)'}
                              </option>
                            )
                          })}
                        </select>
                      </label>
                    )}
                    <label className="block text-xs font-semibold text-white/60">Waiter name (optional)
                      <input value={waiter} onChange={(e) => setWaiter(e.target.value)} placeholder="Waiter ka naam" className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60" />
                    </label>
                    <label className="block text-xs font-semibold text-white/60">Payment method
                      <select value={method} onChange={(e) => setMethod(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                        {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </label>
                    {method === 'udhaar' && (
                      <label className="block text-xs font-semibold text-white/60">Customer (Udhaar ke liye zaroori)
                        <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                          <option value="">Customer chunein…</option>
                          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                    )}
                    {method === 'points' && (
                      <label className="block text-xs font-semibold text-white/60">Customer (Points ke liye zaroori — uske balance se deduct hoga)
                        <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                          <option value="">Customer chunein…</option>
                          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                    )}
                  </div>

                  <div className="mt-4 flex justify-between border-t border-white/10 pt-3 font-bold">
                    <span>Estimate total</span>
                    <span className="tnum text-lime">{fmtRs(clientTotal)}</span>
                  </div>
                  <p className="mt-1 text-xs text-white/40">Ye estimate hai — server deal + tax laga kar final total batayega.</p>
                  <button onClick={checkout} disabled={busy || lines.length === 0} className="mt-4 w-full rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50">
                    {busy ? 'Placing…' : `Complete payment (${PAYMENT_METHODS.find((m) => m.value === method)?.label})`}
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
                <h2 className="font-display text-xl font-extrabold">Orders</h2>
                <button onClick={refreshOrders} className="ml-auto rounded-full border border-white/20 px-4 py-1.5 text-sm font-semibold">Refresh</button>
              </div>
              {ordersMsg && <p className="mt-3 text-sm text-white/70">{ordersMsg}</p>}
              {orders.length === 0 ? (
                <p className="mt-4 text-sm text-white/50">Abhi koi order nahi hai.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {orders.map((o) => {
                    const balance = Math.max(0, Number(o.total || 0) - Number(o.paid || 0))
                    return (
                      <div key={o.id} className="rounded-2xl bg-midnight-card p-4">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-bold">Order #{o.order_no}</span>
                          <span className="text-white/50">{o.type}{o.waiter_name ? ` · ${o.waiter_name}` : ''}</span>
                          <span className={`ml-auto rounded-full px-3 py-1 text-xs font-bold capitalize ${o.status === 'paid' ? 'bg-ok/15 text-ok' : o.status === 'voided' ? 'bg-white/10 text-white/60' : 'bg-warn/15 text-warn'}`}>{o.status}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/70">
                          <span>Total <span className="tnum font-semibold text-white">{fmtRs(o.total)}</span></span>
                          <span>Paid <span className="tnum font-semibold text-white">{fmtRs(o.paid)}</span></span>
                          {balance > 0 && o.status !== 'voided' && (
                            <span className="font-semibold text-warn">Baaki {fmtRs(balance)}</span>
                          )}
                          <span className="text-white/40">{new Date(o.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        {o.status !== 'voided' && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {balance > 0 && (
                              <button onClick={() => (settleId === o.id ? setSettleId(null) : openSettle(o))} disabled={settleBusy} className="rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink disabled:opacity-50">
                                {settleId === o.id ? 'Cancel' : 'Settle balance'}
                              </button>
                            )}
                            <button onClick={() => voidOrderRow(o.id)} disabled={settleBusy} className="rounded-full border border-bad/60 px-4 py-2 text-sm font-semibold text-bad disabled:opacity-50">Void</button>
                          </div>
                        )}
                        {settleId === o.id && (
                          <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
                            <label className="text-xs font-semibold text-white/60">Amount
                              <input type="number" min="1" step="0.01" value={settleAmount} onChange={(e) => setSettleAmount(e.target.value)} className="mt-1 w-32 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none" />
                            </label>
                            <label className="text-xs font-semibold text-white/60">Method
                              <select value={settleMethod} onChange={(e) => setSettleMethod(e.target.value)} className="mt-1 rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                                {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                              </select>
                            </label>
                            {settleMethod === 'udhaar' && (
                              <label className="text-xs font-semibold text-white/60">Customer
                                <select value={settleCustomerId} onChange={(e) => setSettleCustomerId(e.target.value)} className="mt-1 rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                                  <option value="">Customer chunein…</option>
                                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                              </label>
                            )}
                            {settleMethod === 'points' && (
                              <label className="text-xs font-semibold text-white/60">Customer (Points)
                                <select value={settleCustomerId} onChange={(e) => setSettleCustomerId(e.target.value)} className="mt-1 rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                                  <option value="">Customer chunein…</option>
                                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                              </label>
                            )}
                            <button onClick={() => settleOrderRow(o)} disabled={settleBusy} className="rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink disabled:opacity-50">
                              {settleBusy ? 'Saving…' : 'Record payment'}
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        )}
        <p className="mt-6">
          <a href="#/pos" className="text-lime">← Back to dashboard</a>
        </p>
      </div>
    </div>
  )
}
