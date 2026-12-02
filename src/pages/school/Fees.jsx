import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness } from '../../hooks/useBusiness'
import PosNav from '../../components/PosNav'
import { recordFeeCollection } from '../../lib/api'

// School mode — Fees (owner only).
// Vouchers + fee heads are read directly (owner RLS). Fee collection goes
// through the record_fee_collection RPC (added by a separate SQL migration);
// the RPC returns the updated paid / balance / status — the server is the
// source of truth, never a client-computed value.
const inputCls =
  'w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60'

const METHODS = ['cash', 'card', 'easypaisa', 'jazzcash', 'raast']

const statusCls = {
  pending: 'bg-red-500/15 text-red-300',
  partial: 'bg-amber-500/15 text-amber-300',
  paid: 'bg-lime/15 text-lime',
}

function rs(n) {
  return `Rs ${Number(n || 0).toLocaleString('en-PK')}`
}

export default function Fees() {
  const { business: biz, businesses, switchBusiness, loading: bizLoading } = useBusiness()
  const [vouchers, setVouchers] = useState([])
  const [heads, setHeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [headName, setHeadName] = useState('')
  const [collectMsg, setCollectMsg] = useState('')
  const [collecting, setCollecting] = useState(false)
  const [headForm, setHeadForm] = useState({ name: '', amount: '' })
  const [headMsg, setHeadMsg] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!biz) return
    loadAll(biz.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz])

  async function loadAll(businessId) {
    setLoading(true)
    const [{ data: vData, error: vErr }, { data: hData, error: hErr }] = await Promise.all([
      supabase
        .from('fee_vouchers')
        .select('id, month, particulars, total, paid, balance, status, due_date, students(name)')
        .eq('business_id', businessId)
        .order('due_date', { ascending: true }),
      supabase
        .from('fee_heads')
        .select('id, name, amount')
        .eq('business_id', businessId)
        .order('name', { ascending: true }),
    ])
    if (vErr) setMsg(vErr.message)
    else setVouchers(vData || [])
    if (hErr) setMsg(hErr.message)
    else setHeads(hData || [])
    setLoading(false)
  }

  const outstanding = vouchers.reduce((sum, v) => sum + Number(v.balance || 0), 0)
  const filtered = statusFilter === 'all' ? vouchers : vouchers.filter((v) => v.status === statusFilter)

  function openCollect(v) {
    setSelected(v)
    setAmount(String(v.balance ?? ''))
    setMethod('cash')
    // Default to Monthly Fee, not the alphabetically-first head
    // (Admission Fee) — the checklist's Rs 3,000 collection is monthly.
    setHeadName(heads.find((h) => h.name === 'Monthly Fee')?.name || heads[0]?.name || '')
    setCollectMsg('')
  }

  async function collectFee(e) {
    e.preventDefault()
    if (!biz || !selected) return
    const amt = Number(amount)
    if (!amt || amt <= 0) {
      setCollectMsg('Sahi amount likhein.')
      return
    }
    setCollecting(true)
    setCollectMsg('')
    try {
      const data = await recordFeeCollection({
        p_business_id: biz.id,
        p_voucher_id: selected.id,
        p_amount: amt,
        p_method: method,
        p_head: headName || null,
      })
      // RPC returns the updated paid / balance / status.
      const res = Array.isArray(data) ? data[0] : data
      const paid = res?.paid ?? res?.p_paid
      const balance = res?.balance ?? res?.p_balance
      const status = res?.status ?? res?.p_status
      setCollectMsg(
        `Fee record ho gayi.${paid != null ? ` Paid: ${rs(paid)}.` : ''}${balance != null ? ` Balance: ${rs(balance)}.` : ''}${status ? ` Status: ${status}.` : ''}`
      )
      setSelected(null)
      setAmount('')
      loadAll(biz.id)
    } catch (err) {
      const m = err.message || ''
      setCollectMsg(
        /could not find function|function .* does not exist/i.test(m)
          ? 'Fee collection backend abhi connect ho raha hai — please try again after the next deploy.'
          : m.includes('invalid_amount')
            ? 'Amount voucher ke balance se zyada hai ya 0 hai — sahi amount likhein.'
            : m
      )
    } finally {
      setCollecting(false)
    }
  }

  async function addHead(e) {
    e.preventDefault()
    if (!biz) return
    if (!headForm.name.trim() || !Number(headForm.amount)) {
      setHeadMsg('Fee head ka naam aur amount likhein.')
      return
    }
    const { error } = await supabase.from('fee_heads').insert({
      business_id: biz.id,
      name: headForm.name.trim(),
      amount: Number(headForm.amount),
    })
    if (error) {
      setHeadMsg(error.message)
      return
    }
    setHeadForm({ name: '', amount: '' })
    setHeadMsg('Fee head add ho gaya.')
    loadAll(biz.id)
  }

  if (!biz && !bizLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Fees</h1>
        <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/80">
          Fees dekhne ya collect karne ke liye pehle{' '}
          <a href="#/login" className="font-semibold text-lime">email/password se login karein</a>.
        </p>
        <a href="#/pos/dashboard" className="mt-4 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
          Back to dashboard
        </a>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <PosNav business={biz} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={false} />
      <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold">Fees — {biz?.name || ''}</h1>
      <p className="mt-1 text-white/60">Fee vouchers, collection aur fee heads.</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-2xl bg-midnight-card p-4">
          <div className="text-sm text-white/60">Total outstanding</div>
          <div className="tnum mt-1 text-2xl font-bold text-lime">{rs(outstanding)}</div>
        </div>
        <div className="rounded-2xl bg-midnight-card p-4">
          <div className="text-sm text-white/60">Pending vouchers</div>
          <div className="tnum mt-1 text-2xl font-bold text-lime">
            {vouchers.filter((v) => v.status === 'pending').length}
          </div>
        </div>
        <div className="rounded-2xl bg-midnight-card p-4">
          <div className="text-sm text-white/60">Partial / Paid</div>
          <div className="tnum mt-1 text-2xl font-bold text-lime">
            {vouchers.filter((v) => v.status === 'partial').length} / {vouchers.filter((v) => v.status === 'paid').length}
          </div>
        </div>
      </div>

      {msg && <p className="mt-4 text-sm text-white/80">{msg}</p>}

      {/* Vouchers */}
      <div className="mt-8 flex flex-wrap items-center gap-2">
        <h2 className="font-display text-xl font-extrabold">Fee vouchers</h2>
        <div className="ml-auto flex gap-2">
          {['all', 'pending', 'partial', 'paid'].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${
                statusFilter === s ? 'bg-lime text-ink' : 'border border-white/20 text-white/70'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="mt-6 text-white/60">Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/70">Koi voucher nahi mila.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl bg-midnight-card">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-white/50">
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">Month</th>
                <th className="px-4 py-3 font-semibold">Particulars</th>
                <th className="px-4 py-3 font-semibold">Total</th>
                <th className="px-4 py-3 font-semibold">Paid</th>
                <th className="px-4 py-3 font-semibold">Balance</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Due date</th>
                <th className="px-4 py-3 font-semibold"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => (
                <tr key={v.id} className="border-b border-white/5 last:border-0">
                  <td className="px-4 py-3 font-semibold">{v.students?.name || '—'}</td>
                  <td className="px-4 py-3">{v.month}</td>
                  <td className="px-4 py-3 text-white/70">
                    {Array.isArray(v.particulars)
                      ? v.particulars.map((p) => `${p.head}: ${rs(p.amount)}`).join(', ')
                      : '—'}
                  </td>
                  <td className="tnum px-4 py-3">{rs(v.total)}</td>
                  <td className="tnum px-4 py-3">{rs(v.paid)}</td>
                  <td className="tnum px-4 py-3 font-semibold">{rs(v.balance)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${statusCls[v.status] || 'bg-white/10 text-white/70'}`}>
                      {v.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">{v.due_date || '—'}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => openCollect(v)}
                      disabled={v.status === 'paid'}
                      className="rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink disabled:opacity-40"
                    >
                      Collect fee
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Collect fee form */}
      {selected && (
        <form onSubmit={collectFee} className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
          <h2 className="font-display text-xl font-extrabold">
            Collect fee — {selected.students?.name || ''} ({selected.month})
          </h2>
          <p className="mt-1 text-sm text-white/60">
            Total {rs(selected.total)} · Paid {rs(selected.paid)} · Balance {rs(selected.balance)}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-sm text-white/60">
              Amount (Rs)
              <input
                type="number" min="1" step="1" value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`${inputCls} mt-1`} placeholder="Amount"
              />
            </label>
            <label className="text-sm text-white/60">
              Payment method
              <select value={method} onChange={(e) => setMethod(e.target.value)} className={`${inputCls} mt-1`}>
                {METHODS.map((m) => (
                  <option key={m} value={m} className="bg-midnight text-white">{m}</option>
                ))}
              </select>
            </label>
            <label className="text-sm text-white/60">
              Fee head
              <select value={headName} onChange={(e) => setHeadName(e.target.value)} className={`${inputCls} mt-1`}>
                {heads.map((h) => (
                  <option key={h.id} value={h.name} className="bg-midnight text-white">{h.name}</option>
                ))}
                {heads.length === 0 && <option value="" className="bg-midnight text-white">No fee head yet</option>}
              </select>
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button disabled={collecting} className="rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
              {collecting ? 'Saving…' : 'Fee collect karein'}
            </button>
            <button type="button" onClick={() => setSelected(null)} className="rounded-full border border-white/20 px-5 py-3 font-semibold">
              Cancel
            </button>
          </div>
          {collectMsg && <p className="mt-3 text-sm text-white/80">{collectMsg}</p>}
        </form>
      )}

      {/* Fee heads */}
      <h2 className="mt-10 font-display text-xl font-extrabold">Fee heads</h2>
      {heads.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/70">Abhi koi fee head nahi hai.</p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {heads.map((h) => (
            <div key={h.id} className="rounded-2xl bg-midnight-card p-4">
              <div className="font-semibold">{h.name}</div>
              <div className="tnum mt-1 text-xl font-bold text-lime">{rs(h.amount)}</div>
            </div>
          ))}
        </div>
      )}
      <form onSubmit={addHead} className="mt-4 flex flex-wrap gap-2">
        <input
          value={headForm.name} onChange={(e) => setHeadForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="New fee head name" className="w-64 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60"
        />
        <input
          type="number" min="0" step="1" value={headForm.amount}
          onChange={(e) => setHeadForm((f) => ({ ...f, amount: e.target.value }))}
          placeholder="Amount (Rs)" className="w-44 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60"
        />
        <button className="rounded-full bg-lime px-5 py-3 font-bold text-ink">Add fee head</button>
      </form>
      {headMsg && <p className="mt-3 text-sm text-white/80">{headMsg}</p>}

      <a href="#/pos/dashboard" className="mt-8 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
        Back to dashboard
      </a>
    </div>
    </div>
  )
}
