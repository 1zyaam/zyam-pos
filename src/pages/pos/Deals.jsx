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
const EMPTY_FORM = { name: '', kind: 'percent', value: '', day_mask: 127, start_time: '', end_time: '', active: true }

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
  const [form, setForm] = useState(EMPTY_FORM)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(bizId) {
    const { data, error } = await supabase
      .from('deals').select('id, name, kind, value, day_mask, start_time, end_time, channels, order_types, active')
      .eq('business_id', bizId).order('name')
    if (error) throw error
    setDeals(data || [])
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
    setBusy(true)
    setMsg('')
    try {
      const { error } = await supabase.from('deals').insert({
        business_id: business.id,
        name: form.name.trim(),
        kind: form.kind,
        value: Number(form.value) || 0,
        day_mask: form.day_mask,
        start_time: form.start_time || null,
        end_time: form.end_time || null,
        active: form.active,
      })
      if (error) throw error
      setForm(EMPTY_FORM)
      setMsg('Deal add ho gayi.')
      await load(business.id)
    } catch (e2) {
      setMsg(`Add nahi ho saki: ${e2.message}`)
    } finally {
      setBusy(false)
    }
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
                  <input type="number" min="0" step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} placeholder={form.kind === 'percent' ? 'Value (% — e.g. 15)' : 'Value (Rs — e.g. 100)'} className={inputCls} />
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
