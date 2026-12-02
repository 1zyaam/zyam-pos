import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import PosNav from '../../components/PosNav'

// Deals — list with active toggle + add-deal form.
// Server rule: har order par sirf BEST single deal lagti hai — deals stack
// nahi hoti (fn_best_deal, day/time window ke andar).
const KINDS = [
  { value: 'combo', label: 'Combo (bundle price)' },
  { value: 'percent', label: 'Percent off (%)' },
  { value: 'rupees', label: 'Rupees off (Rs)' },
  { value: 'bogo', label: 'BOGO (Buy 1 Get 1)' },
]
const DAYS = [
  { label: 'Mon', bit: 1 }, { label: 'Tue', bit: 2 }, { label: 'Wed', bit: 4 },
  { label: 'Thu', bit: 8 }, { label: 'Fri', bit: 16 }, { label: 'Sat', bit: 32 }, { label: 'Sun', bit: 64 },
]
const EMPTY_FORM = { name: '', kind: 'percent', value: '', day_mask: 127, start_time: '', end_time: '', active: true, product_id: '', combo_items: [] }

function dayNames(mask) {
  return DAYS.filter((d) => (mask & d.bit) !== 0).map((d) => d.label).join(', ') || 'Koi din nahi'
}

function dealValueLabel(d) {
  if (d.kind === 'percent') return `${Number(d.value)}% off`
  if (d.kind === 'rupees') return `${fmtRs(d.value)} off`
  if (d.kind === 'combo') return `Bundle ${fmtRs(d.value)}`
  return 'Buy 1 Get 1'
}

export default function Deals() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const [deals, setDeals] = useState([])
  const [products, setProducts] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [comboProduct, setComboProduct] = useState('')
  const [comboQty, setComboQty] = useState(1)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(bizId) {
    const [{ data, error }, { data: prods }] = await Promise.all([
      supabase
        .from('deals').select('id, name, kind, value, product_id, combo_items, day_mask, start_time, end_time, channels, order_types, active')
        .eq('business_id', bizId).order('name'),
      supabase
        .from('products').select('id, name, price').eq('business_id', bizId).eq('active', true).order('name'),
    ])
    if (error) throw error
    setDeals(data || [])
    setProducts(prods || [])
  }

  useEffect(() => {
    if (!business?.id || pinSession) return
    load(business.id).catch((e) => setErr(e.message || 'Deals load nahi ho sake.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  async function toggleActive(d) {
    setDeals((prev) => prev.map((x) => (x.id === d.id ? { ...x, active: !x.active } : x)))
    const { error } = await supabase.from('deals').update({ active: !d.active }).eq('id', d.id)
    if (error) setErr(`Update nahi ho saka: ${error.message}`)
  }

  function toggleDay(bit) {
    setForm((f) => ({ ...f, day_mask: f.day_mask ^ bit }))
  }

  async function addDeal(e) {
    e.preventDefault()
    if (!form.name.trim()) return setMsg('Deal ka naam lazmi hai.')
    if (Number(form.value) < 0) return setMsg('Value 0 se kam nahi ho sakti.')
    if (form.kind === 'percent' && Number(form.value) > 100) return setMsg('Percent 100 se zyada nahi ho sakta.')
    // Combo / BOGO need their product links — without them the server deal
    // engine (fn_best_deal) can never match the deal, so the form used to
    // create deals that silently never applied.
    if (form.kind === 'bogo' && !form.product_id) return setMsg('BOGO ke liye product chunein.')
    if (form.kind === 'combo' && form.combo_items.length === 0) return setMsg('Combo ke liye kam se kam ek item add karein.')
    setBusy(true)
    setMsg('')
    try {
      const { error } = await supabase.from('deals').insert({
        business_id: business.id,
        name: form.name.trim(),
        kind: form.kind,
        value: Number(form.value) || 0,
        product_id: form.kind === 'bogo' ? form.product_id : null,
        combo_items: form.kind === 'combo' ? form.combo_items : [],
        day_mask: form.day_mask,
        start_time: form.start_time || null,
        end_time: form.end_time || null,
        active: form.active,
      })
      if (error) throw error
      setForm(EMPTY_FORM)
      setComboProduct('')
      setComboQty(1)
      setMsg('Deal add ho gayi.')
      await load(business.id)
    } catch (e2) {
      setMsg(`Add nahi ho saki: ${e2.message}`)
    } finally {
      setBusy(false)
    }
  }

  function addComboItem() {
    if (!comboProduct) return
    setForm((f) => {
      const existing = f.combo_items.find((c) => c.product_id === comboProduct)
      const next = existing
        ? f.combo_items.map((c) => (c.product_id === comboProduct ? { ...c, qty: Number(comboQty) || 1 } : c))
        : [...f.combo_items, { product_id: comboProduct, qty: Number(comboQty) || 1 }]
      return { ...f, combo_items: next }
    })
  }

  function removeComboItem(productId) {
    setForm((f) => ({ ...f, combo_items: f.combo_items.filter((c) => c.product_id !== productId) }))
  }

  function productName(id) {
    return products.find((p) => p.id === id)?.name || 'Item'
  }

  const inputCls = 'w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60'

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Deals</h1>
        <p className="mt-1 text-white/60">Sirf best single deal hi har order par lagti hai — deals kabhi stack nahi hoti (server rule).</p>
        {loading ? (
          <p className="mt-6 text-white/60">Loading…</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">Deals dekhne ke liye pehle <a href="#/login" className="font-semibold text-lime">login karein</a>.</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">Deals PIN session mein available nahi — dekhne ke liye email login chahiye.</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login karein</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            <div className="mt-6 grid gap-6 lg:grid-cols-3">
              <div className="space-y-3 lg:col-span-2">
                {deals.length === 0 ? (
                  <p className="text-sm text-white/50">Abhi koi deal nahi — neeche form se add karein.</p>
                ) : deals.map((d) => (
                  <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-midnight-card p-4">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{d.name} {!d.active && <span className="text-xs text-white/40">(inactive)</span>}</div>
                      <div className="mt-1 text-sm text-white/60">
                        {d.kind} · <span className="font-semibold text-lime">{dealValueLabel(d)}</span>
                        {d.kind === 'bogo' && d.product_id ? ` · ${productName(d.product_id)}` : ''}
                        {d.kind === 'combo' && Array.isArray(d.combo_items) && d.combo_items.length > 0
                          ? ` · ${d.combo_items.map((c) => `${c.qty} × ${productName(c.product_id)}`).join(', ')}`
                          : ''}
                      </div>
                      <div className="mt-1 text-xs text-white/40">
                        Days: {dayNames(d.day_mask)}
                        {d.start_time ? ` · ${d.start_time}–${d.end_time || ''}` : ' · All day'}
                        {Array.isArray(d.channels) ? ` · Channels: ${d.channels.join(', ')}` : ''}
                      </div>
                    </div>
                    <button onClick={() => toggleActive(d)} className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold">
                      {d.active ? 'Active — deactivate' : 'Inactive — activate'}
                    </button>
                  </div>
                ))}
              </div>
              <div className="h-fit rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Add deal</h2>
                <form onSubmit={addDeal} className="mt-3 space-y-3">
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Deal name *" className={inputCls} />
                  <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                    {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                  </select>
                  <input type="number" min="0" step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} placeholder={form.kind === 'percent' ? 'Value (% — e.g. 15)' : form.kind === 'combo' ? 'Bundle price (Rs — e.g. 649)' : 'Value (Rs — e.g. 100)'} className={inputCls} />
                  {form.kind === 'bogo' && (
                    <label className="block text-xs font-semibold text-white/60">BOGO product (Buy 1 Get 1 free on this item)
                      <select value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                        <option value="">Product chunein…</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name} — {fmtRs(p.price)}</option>)}
                      </select>
                    </label>
                  )}
                  {form.kind === 'combo' && (
                    <div>
                      <div className="text-xs font-semibold text-white/60">Combo items (bundle price upar likhein)</div>
                      {form.combo_items.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {form.combo_items.map((c) => (
                            <li key={c.product_id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm">
                              <span>{c.qty} × {productName(c.product_id)}</span>
                              <button type="button" onClick={() => removeComboItem(c.product_id)} className="text-white/50 hover:text-bad">✕</button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-2 flex gap-2">
                        <select value={comboProduct} onChange={(e) => setComboProduct(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                          <option value="">Item chunein…</option>
                          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        <input type="number" min="1" step="1" value={comboQty} onChange={(e) => setComboQty(e.target.value)} className="w-16 rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-sm outline-none" aria-label="Quantity" />
                        <button type="button" onClick={addComboItem} className="shrink-0 rounded-full border border-white/20 px-3 py-2 text-sm font-semibold">Add</button>
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="text-xs font-semibold text-white/60">Days</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {DAYS.map((d) => (
                        <button type="button" key={d.bit} onClick={() => toggleDay(d.bit)} className={(form.day_mask & d.bit) ? 'rounded-full bg-lime px-3 py-1 text-xs font-bold text-ink' : 'rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white/70'}>
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-white/60">Start time
                      <input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none" />
                    </label>
                    <label className="text-xs text-white/60">End time
                      <input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none" />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-lime" />
                    Active
                  </label>
                  <button disabled={busy} className="w-full rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50">{busy ? 'Adding…' : 'Add deal'}</button>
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
