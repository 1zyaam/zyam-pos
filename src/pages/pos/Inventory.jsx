import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import PosNav from '../../components/PosNav'

// Inventory — products with price, cost, stock and low-stock badges.
// Add-product form, inline stock adjust (+/−), active toggle. All direct
// supabase-js (RLS owner policies allow it).
const EMPTY_FORM = { name: '', category_id: '', price: '', cost: '', stock: '', low_stock_at: '', barcode: '' }

export default function Inventory() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [form, setForm] = useState(EMPTY_FORM)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(bizId) {
    const [{ data: prods, error: perr }, { data: cats }] = await Promise.all([
      supabase.from('products').select('id, name, price, cost, stock, low_stock_at, barcode, category_id, active').eq('business_id', bizId).order('name'),
      supabase.from('categories').select('id, name').eq('business_id', bizId).order('sort_order').order('name'),
    ])
    if (perr) throw perr
    setProducts(prods || [])
    setCategories(cats || [])
  }

  useEffect(() => {
    if (!business?.id || pinSession) return
    load(business.id).catch((e) => setErr(e.message || 'Inventory load nahi ho saka.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (catFilter !== 'all' && p.category_id !== catFilter) return false
      if (q && !(p.name.toLowerCase().includes(q) || (p.barcode || '').toLowerCase().includes(q))) return false
      return true
    })
  }, [products, search, catFilter])

  const catName = (id) => categories.find((c) => c.id === id)?.name || '—'

  async function adjustStock(p, delta) {
    const next = Math.max(0, Number(p.stock || 0) + delta)
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, stock: next } : x)))
    const { error } = await supabase.from('products').update({ stock: next }).eq('id', p.id)
    if (error) {
      setErr(`Stock update nahi ho saka: ${error.message}`)
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, stock: p.stock } : x)))
    }
  }

  async function toggleActive(p) {
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, active: !x.active } : x)))
    const { error } = await supabase.from('products').update({ active: !p.active }).eq('id', p.id)
    if (error) setErr(`Update nahi ho saka: ${error.message}`)
  }

  async function addProduct(e) {
    e.preventDefault()
    if (!form.name.trim()) return setMsg('Product ka naam lazmi hai.')
    if (Number(form.price) < 0 || Number(form.cost) < 0) return setMsg('Price/cost 0 se kam nahi ho sakti.')
    setBusy(true)
    setMsg('')
    try {
      const { error } = await supabase.from('products').insert({
        business_id: business.id,
        category_id: form.category_id || null,
        name: form.name.trim(),
        price: Number(form.price) || 0,
        cost: Number(form.cost) || 0,
        stock: Number(form.stock) || 0,
        low_stock_at: Number(form.low_stock_at) || 0,
        barcode: form.barcode.trim() || null,
      })
      if (error) throw error
      setForm(EMPTY_FORM)
      setMsg('Product add ho gaya.')
      await load(business.id)
    } catch (e2) {
      setMsg(`Add nahi ho saka: ${e2.message}`)
    } finally {
      setBusy(false)
    }
  }

  const inputCls = 'w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60'

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Inventory</h1>
        <p className="mt-1 text-white/60">Products, stock aur low-stock alerts — sab live data se.</p>
        {loading ? (
          <p className="mt-6 text-white/60">Loading…</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">Inventory dekhne ke liye pehle <a href="#/login" className="font-semibold text-lime">login karein</a>.</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">Inventory PIN session mein read-only hai — stock change karne ke liye email login chahiye.</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login karein</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            <div className="mt-6 grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <div className="flex flex-wrap gap-2">
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search naam ya barcode…" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60" />
                  <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                    <option value="all">All categories</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                {filtered.length === 0 ? (
                  <p className="mt-6 text-sm text-white/50">Koi product nahi mila — neeche form se add karein.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {filtered.map((p) => {
                      const low = Number(p.stock || 0) <= Number(p.low_stock_at || 0)
                      return (
                        <div key={p.id} className="rounded-2xl bg-midnight-card p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold">{p.name} {!p.active && <span className="text-xs text-white/40">(inactive)</span>}</div>
                              <div className="text-xs text-white/50">{catName(p.category_id)}{p.barcode ? ` · Barcode: ${p.barcode}` : ''}</div>
                            </div>
                            {low && <span className="rounded-full border border-warn/50 bg-warn/10 px-3 py-1 text-xs font-bold text-warn">Low stock</span>}
                            <button onClick={() => toggleActive(p)} className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold">{p.active ? 'Active' : 'Inactive'} — toggle</button>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                            <span>Price: <span className="tnum font-semibold text-lime">{fmtRs(p.price)}</span></span>
                            <span>Cost: <span className="tnum">{fmtRs(p.cost)}</span></span>
                            <span className="flex items-center gap-2">Stock:
                              <button onClick={() => adjustStock(p, -1)} aria-label="Stock kam karein" className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 font-bold">−</button>
                              <span className={`tnum font-bold ${low ? 'text-warn' : ''}`}>{Number(p.stock || 0)}</span>
                              <button onClick={() => adjustStock(p, 1)} aria-label="Stock barhayein" className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 font-bold">+</button>
                            </span>
                            <span className="text-xs text-white/40">Low at: {Number(p.low_stock_at || 0)}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              <div className="h-fit rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Add product</h2>
                <form onSubmit={addProduct} className="mt-3 space-y-3">
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Product name *" className={inputCls} />
                  <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                    <option value="">No category</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="Price (Rs)" className={inputCls} />
                    <input type="number" min="0" step="0.01" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} placeholder="Cost (Rs)" className={inputCls} />
                    <input type="number" min="0" step="0.01" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} placeholder="Stock" className={inputCls} />
                    <input type="number" min="0" step="0.01" value={form.low_stock_at} onChange={(e) => setForm({ ...form, low_stock_at: e.target.value })} placeholder="Low stock at" className={inputCls} />
                  </div>
                  <input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="Barcode (optional)" className={inputCls} />
                  <button disabled={busy} className="w-full rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50">{busy ? 'Adding…' : 'Add product'}</button>
                  {msg && <p className="text-sm text-white/70">{msg}</p>}
                </form>
              </div>
            </div>
          </>
        )}
        <p className="mt-6"><a href="#/pos" className="text-lime">← Back to dashboard</a></p>
      </div>
    </div>
  )
}
