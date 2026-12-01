import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { placeOrder, voidOrder } from '../../lib/api'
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
  const { business, pinSession, loading, error } = useBusiness()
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
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const [receiptLines, setReceiptLines] = useState([])
  const [voided, setVoided] = useState(false)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    setTableId(tableParamFromHash())
  }, [])

  useEffect(() => {
    if (!business?.id || pinSession) return
    let cancelled = false
    async function load() {
      try {
        const [{ data: prods, error: perr }, { data: cats }, { data: tbls }] = await Promise.all([
          supabase.from('products').select('id, name, price, cost, stock, low_stock_at, category_id, active').eq('business_id', business.id).eq('active', true).gt('price', 0).order('name'),
          supabase.from('categories').select('id, name').eq('business_id', business.id).order('sort_order').order('name'),
          supabase.from('pos_tables').select('id, label, status').eq('business_id', business.id).order('label'),
        ])
        if (perr) throw perr
        if (cancelled) return
        setProducts(prods || [])
        setCategories(cats || [])
        setTables(tbls || [])
      } catch (e) {
        if (!cancelled) setLoadError(e.message || 'Products load nahi ho sake.')
      }
    }
    load()
    return () => { cancelled = true }
  }, [business?.id, pinSession])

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

  async function checkout() {
    if (lines.length === 0 || busy) return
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
        p_payments: [{ method, amount: clientTotal }],
        p_waiter: waiter.trim() || null,
      })
      setReceipt(res)
      setReceiptLines(lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price })))
      setCart({})
      if (Number(res?.total) !== clientTotal) {
        setMsg(`Server total (${fmtRs(res?.total)}) aapke estimate (${fmtRs(clientTotal)}) se mukhtalif hai — server total final hai (deal/tax ke baad).`)
      } else {
        setMsg('Order place ho gaya.')
      }
    } catch (err) {
      const m = err?.message || 'Order place nahi ho saka.'
      if (m.includes('access_denied')) {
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
    } catch (err) {
      setMsg(`Void nahi ho saka: ${err.message}`)
    } finally {
      setBusy(false)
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
      <PosNav business={business} pinSession={pinSession} />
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
              <div className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-6">
                <h2 className="font-display text-xl font-extrabold">Receipt — Order #{receipt.order_no}</h2>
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
                {msg && <p className="mt-3 text-sm text-white/70">{msg}</p>}
                <div className="mt-5 flex flex-wrap gap-3">
                  <button onClick={newOrder} className="rounded-full bg-lime px-5 py-3 font-bold text-ink">New order</button>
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
                          {tables.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.status})</option>)}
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
          </>
        )}
        <p className="mt-6">
          <a href="#/pos" className="text-lime">← Back to dashboard</a>
        </p>
      </div>
    </div>
  )
}
