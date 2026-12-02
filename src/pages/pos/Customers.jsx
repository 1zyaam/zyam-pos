import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import PosNav from '../../components/PosNav'

// Customers — list with search, add-customer form, click a customer to see
// their udhaar ledger (debit/credit + computed balance) and loyalty points.
// Udhaar entries are plain inserts into customer_ledger.
const EMPTY_FORM = { name: '', phone: '', area: '', notes: '' }

export default function Customers() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const [customers, setCustomers] = useState([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [selected, setSelected] = useState(null)
  const [ledger, setLedger] = useState([])
  const [points, setPoints] = useState(null)
  const [udhaar, setUdhaar] = useState({ kind: 'debit', amount: '', note: '' })
  const [busy, setBusy] = useState(false)

  async function loadCustomers(bizId) {
    const { data, error } = await supabase.from('customers').select('id, name, phone, area, notes').eq('business_id', bizId).order('name')
    if (error) throw error
    setCustomers(data || [])
  }

  useEffect(() => {
    if (!business?.id || pinSession) return
    loadCustomers(business.id).catch((e) => setErr(e.message || 'Customers load nahi ho sake.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  async function selectCustomer(c) {
    setSelected(c)
    setLedger([])
    setPoints(null)
    const [{ data: rows }, { data: pts }] = await Promise.all([
      supabase.from('customer_ledger').select('id, kind, amount, note, created_at').eq('business_id', business.id).eq('customer_id', c.id).order('created_at', { ascending: false }).limit(100),
      supabase.from('loyalty_points').select('points').eq('business_id', business.id).eq('customer_id', c.id).maybeSingle(),
    ])
    setLedger(rows || [])
    setPoints(pts?.points ?? 0)
  }

  const balance = ledger.reduce((s, r) => s + (r.kind === 'debit' ? Number(r.amount || 0) : -Number(r.amount || 0)), 0)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) => (c.name || '').toLowerCase().includes(q) || (c.phone || '').includes(q) || (c.area || '').toLowerCase().includes(q))
  }, [customers, search])

  async function addCustomer(e) {
    e.preventDefault()
    if (!form.name.trim()) return setMsg('Customer ka naam lazmi hai.')
    setBusy(true)
    setMsg('')
    try {
      const { error } = await supabase.from('customers').insert({
        business_id: business.id,
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        area: form.area.trim() || null,
        notes: form.notes.trim() || null,
      })
      if (error) throw error
      setForm(EMPTY_FORM)
      setMsg('Customer add ho gaya.')
      await loadCustomers(business.id)
    } catch (e2) {
      setMsg(`Add nahi ho saka: ${e2.message}`)
    } finally {
      setBusy(false)
    }
  }

  async function addUdhaar(e) {
    e.preventDefault()
    if (!selected) return
    if (Number(udhaar.amount) <= 0) return setMsg('Amount 0 se zyada honi chahiye.')
    setBusy(true)
    setMsg('')
    try {
      const { error } = await supabase.from('customer_ledger').insert({
        business_id: business.id,
        customer_id: selected.id,
        kind: udhaar.kind,
        amount: Number(udhaar.amount),
        note: udhaar.note.trim() || null,
      })
      if (error) throw error
      setUdhaar({ kind: 'debit', amount: '', note: '' })
      setMsg('Udhaar entry save ho gayi.')
      await selectCustomer(selected)
    } catch (e2) {
      setMsg(`Entry save nahi ho saki: ${e2.message}`)
    } finally {
      setBusy(false)
    }
  }

  const inputCls = 'w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60'

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Customers</h1>
        <p className="mt-1 text-white/60">Customer record, udhaar ledger aur loyalty points.</p>
        {loading ? (
          <p className="mt-6 text-white/60">Loading…</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">Customers dekhne ke liye pehle <a href="#/login" className="font-semibold text-lime">login karein</a>.</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">Customers PIN session mein available nahi — dekhne ke liye email login chahiye.</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login karein</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            <div className="mt-6 grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search naam, phone ya area…" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60" />
                {filtered.length === 0 ? (
                  <p className="mt-6 text-sm text-white/50">Koi customer nahi mila.</p>
                ) : (
                  <div className="mt-4 space-y-2">
                    {filtered.map((c) => (
                      <button key={c.id} onClick={() => selectCustomer(c)} className={`block w-full rounded-2xl p-4 text-left ${selected?.id === c.id ? 'bg-midnight-card outline outline-lime' : 'bg-midnight-card hover:outline hover:outline-lime'}`}>
                        <div className="font-semibold">{c.name}</div>
                        <div className="mt-1 text-sm text-white/50">{c.phone || 'No phone'}{c.area ? ` · ${c.area}` : ''}</div>
                      </button>
                    ))}
                  </div>
                )}

                {selected && (
                  <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                    <h2 className="font-display text-lg font-extrabold">{selected.name} — ledger</h2>
                    <div className="mt-2 flex flex-wrap gap-4 text-sm">
                      <span>Balance (udhaar): <span className={`tnum font-bold ${balance > 0 ? 'text-warn' : 'text-lime'}`}>{fmtRs(balance)}</span></span>
                      <span>Loyalty points: <span className="tnum font-bold text-lime">{points ?? 0}</span></span>
                    </div>
                    <p className="mt-1 text-xs text-white/40">Debit = customer par baaki barha; Credit = payment aayi, baaki kam hua. (Rs 100 spent = 1 point, 1 point = Rs 1.)</p>
                    {ledger.length === 0 ? (
                      <p className="mt-3 text-sm text-white/50">Abhi koi ledger entry nahi.</p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {ledger.map((r) => (
                          <div key={r.id} className="flex justify-between gap-2 text-sm">
                            <span className="min-w-0 flex-1">
                              <span className={r.kind === 'debit' ? 'font-semibold text-warn' : 'font-semibold text-ok'}>{r.kind === 'debit' ? 'Debit' : 'Credit'}</span>
                              {r.note ? ` — ${r.note}` : ''}
                              <span className="block text-xs text-white/40">{new Date(r.created_at).toLocaleString('en-PK')}</span>
                            </span>
                            <span className="tnum shrink-0">{fmtRs(r.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <form onSubmit={addUdhaar} className="mt-4 flex flex-wrap gap-2">
                      <select value={udhaar.kind} onChange={(e) => setUdhaar({ ...udhaar, kind: e.target.value })} className="rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                        <option value="debit">Debit (udhaar barhayein)</option>
                        <option value="credit">Credit (payment aayi)</option>
                      </select>
                      <input type="number" min="0" step="0.01" value={udhaar.amount} onChange={(e) => setUdhaar({ ...udhaar, amount: e.target.value })} placeholder="Amount (Rs)" className="w-36 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60" />
                      <input value={udhaar.note} onChange={(e) => setUdhaar({ ...udhaar, note: e.target.value })} placeholder="Note (optional)" className="min-w-40 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60" />
                      <button disabled={busy} className="rounded-full bg-lime px-5 py-2 font-bold text-ink disabled:opacity-50">Save entry</button>
                    </form>
                  </div>
                )}
              </div>
              <div className="h-fit rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Add customer</h2>
                <form onSubmit={addCustomer} className="mt-3 space-y-3">
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name *" className={inputCls} />
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone" className={inputCls} />
                  <input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} placeholder="Area" className={inputCls} />
                  <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes (optional)" className={inputCls} />
                  <button disabled={busy} className="w-full rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50">{busy ? 'Adding…' : 'Add customer'}</button>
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
