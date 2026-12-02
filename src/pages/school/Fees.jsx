import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import { recordFeeCollection } from '../../lib/api'
import { Icon } from '../../components/icons'

// School mode — Fees (owner only).
// Vouchers + fee heads are read directly (owner RLS). Fee collection goes
// through the record_fee_collection RPC (added by a separate SQL migration);
// the RPC returns the updated paid / balance / status — the server is the
// source of truth, never a client-computed value.
// Language (i18n, 2026-12-02): every label/message goes through t();
// money renders with fmtRs, counts with fmtNum, dates with fmtDate.
const inputCls =
  'w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60'

const METHODS = ['cash', 'card', 'easypaisa', 'jazzcash', 'raast']

const statusCls = {
  pending: 'bg-red-500/15 text-red-300',
  partial: 'bg-amber-500/15 text-amber-300',
  paid: 'bg-lime/15 text-lime',
}

export default function Fees() {
  const { business: biz, businesses, switchBusiness, loading: bizLoading } = useBusiness()
  const { t, fmtNum, fmtRs, fmtDate } = useLang()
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

  // Status label: translated when the status has a dict key, else the raw
  // status value (data fallback, never a raw key).
  function statusLabel(status) {
    const k = `fees.status_${status || ''}`
    const v = t(k)
    return v !== k ? v : (status || '—')
  }

  // Stale-data guard (Pass 2): the effect-driven load is cancelled when
  // the business switches mid-fetch, so a late response for the old
  // business can never overwrite the new business's vouchers/heads.
  useEffect(() => {
    if (!biz) return
    let cancelled = false
    loadAll(biz.id, () => cancelled)
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz])

  async function loadAll(businessId, isCancelled = () => false) {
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
    if (isCancelled()) return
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
      setCollectMsg(t('fees.amount_invalid'))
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
        t('fees.collected') +
        (paid != null ? ` ${t('fees.collected_paid', { amount: fmtRs(paid) })}` : '') +
        (balance != null ? ` ${t('fees.collected_balance', { amount: fmtRs(balance) })}` : '') +
        (status ? ` ${t('fees.collected_status', { status: statusLabel(status) })}` : '')
      )
      setSelected(null)
      setAmount('')
      loadAll(biz.id)
    } catch (err) {
      const m = err.message || ''
      setCollectMsg(
        /could not find function|function .* does not exist/i.test(m)
          ? t('fees.backend_connecting')
          : m.includes('invalid_amount')
            ? t('fees.amount_too_high')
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
      setHeadMsg(t('fees.head_required'))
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
    setHeadMsg(t('fees.head_added'))
    loadAll(biz.id)
  }

  if (!biz && !bizLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
            <Icon name="money" size={22} />
          </span>
          <span>{t('fees.title')}</span>
        </h1>
        <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/80">
          {t('fees.login_a')}
          <a href="#/login" className="font-semibold text-lime">{t('stu.login_link')}</a>
          {t('stu.login_b')}
        </p>
        <a href="#/pos/dashboard" className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
          <Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}
        </a>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <PosNav business={biz} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={false} />
      <div className="mx-auto max-w-6xl px-4 py-8">
      <PageHeader
        icon="money"
        title={`${t('fees.title')} — ${biz?.name || ''}`}
        subtitle={t('fees.subtitle')}
      />

      <div className="anim-stagger mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-2xl bg-midnight-card p-4">
          <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name="money" size={18} /></span>
          <div className="text-sm text-white/60">{t('fees.total_outstanding')}</div>
          <div className="tnum mt-1 text-2xl font-bold text-lime">{fmtRs(outstanding)}</div>
        </div>
        <div className="rounded-2xl bg-midnight-card p-4">
          <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name="clock" size={18} /></span>
          <div className="text-sm text-white/60">{t('fees.pending_vouchers')}</div>
          <div className="tnum mt-1 text-2xl font-bold text-lime">
            {fmtNum(vouchers.filter((v) => v.status === 'pending').length)}
          </div>
        </div>
        <div className="rounded-2xl bg-midnight-card p-4">
          <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name="checkCircle" size={18} /></span>
          <div className="text-sm text-white/60">{t('fees.partial_paid')}</div>
          <div className="tnum mt-1 text-2xl font-bold text-lime">
            {fmtNum(vouchers.filter((v) => v.status === 'partial').length)} / {fmtNum(vouchers.filter((v) => v.status === 'paid').length)}
          </div>
        </div>
      </div>

      {msg && <p className="mt-4 text-sm text-white/80">{msg}</p>}

      {/* Vouchers */}
      <div className="mt-8 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl font-extrabold"><Icon name="receipt" size={20} className="text-lime" />{t('fees.vouchers')}</h2>
        <div className="ml-auto flex flex-wrap gap-2">
          {['all', 'pending', 'partial', 'paid'].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ${
                statusFilter === s ? 'bg-lime text-ink' : 'border border-white/20 text-white/70'
              }`}
            >
              <Icon name={s === 'all' ? 'layers' : s === 'pending' ? 'clock' : s === 'partial' ? 'wallet' : 'checkCircle'} size={14} />
              {s === 'all' ? t('common.all') : statusLabel(s)}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="mt-4 space-y-3 rounded-2xl bg-midnight-card p-4" aria-hidden>
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-5 w-1/2" />
          <div className="skeleton h-5 w-3/5" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon="receipt" vector="EmptyGeneric" title={t('fees.empty_vouchers')} />
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl bg-midnight-card">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-white/50">
                <th className="px-4 py-3 font-semibold">{t('fees.th_student')}</th>
                <th className="px-4 py-3 font-semibold">{t('fees.th_month')}</th>
                <th className="px-4 py-3 font-semibold">{t('fees.th_particulars')}</th>
                <th className="px-4 py-3 font-semibold">{t('common.total')}</th>
                <th className="px-4 py-3 font-semibold">{t('fees.th_paid')}</th>
                <th className="px-4 py-3 font-semibold">{t('fees.th_balance')}</th>
                <th className="px-4 py-3 font-semibold">{t('common.status')}</th>
                <th className="px-4 py-3 font-semibold">{t('fees.th_due')}</th>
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
                      ? v.particulars.map((p) => `${p.head}: ${fmtRs(p.amount)}`).join(', ')
                      : '—'}
                  </td>
                  <td className="tnum px-4 py-3">{fmtRs(v.total)}</td>
                  <td className="tnum px-4 py-3">{fmtRs(v.paid)}</td>
                  <td className="tnum px-4 py-3 font-semibold">{fmtRs(v.balance)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusCls[v.status] || 'bg-white/10 text-white/70'}`}>
                      {statusLabel(v.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3">{v.due_date ? fmtDate(v.due_date) : '—'}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => openCollect(v)}
                      disabled={v.status === 'paid'}
                      className="inline-flex items-center gap-1.5 rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink disabled:opacity-40"
                    >
                      <Icon name="wallet" size={14} />
                      {t('fees.collect')}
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
            {t('fees.collect_title', { name: selected.students?.name || '', month: selected.month })}
          </h2>
          <p className="mt-1 text-sm text-white/60">
            {t('fees.collect_summary', { total: fmtRs(selected.total), paid: fmtRs(selected.paid), balance: fmtRs(selected.balance) })}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-sm text-white/60">
              {t('fees.amount')}
              <input
                type="number" min="1" step="1" value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`${inputCls} mt-1`} placeholder={t('fees.ph_amount')}
              />
            </label>
            <label className="text-sm text-white/60">
              {t('fees.method')}
              <select value={method} onChange={(e) => setMethod(e.target.value)} className={`${inputCls} mt-1`}>
                {METHODS.map((m) => (
                  <option key={m} value={m} className="bg-midnight text-white">{m}</option>
                ))}
              </select>
            </label>
            <label className="text-sm text-white/60">
              {t('fees.head')}
              <select value={headName} onChange={(e) => setHeadName(e.target.value)} className={`${inputCls} mt-1`}>
                {heads.map((h) => (
                  <option key={h.id} value={h.name} className="bg-midnight text-white">{h.name}</option>
                ))}
                {heads.length === 0 && <option value="" className="bg-midnight text-white">{t('fees.no_head')}</option>}
              </select>
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button disabled={collecting} className="inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
              <Icon name="check" size={18} />
              {collecting ? t('common.saving') : t('fees.collect_btn')}
            </button>
            <button type="button" onClick={() => setSelected(null)} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 font-semibold">
              <Icon name="x" size={18} />
              {t('common.cancel')}
            </button>
          </div>
          {collectMsg && <p className="mt-3 text-sm text-white/80">{collectMsg}</p>}
        </form>
      )}

      {/* Fee heads */}
      <h2 className="mt-10 flex items-center gap-2 font-display text-xl font-extrabold"><Icon name="file" size={20} className="text-lime" />{t('fees.heads')}</h2>
      {loading ? (
        <div className="anim-stagger mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2 rounded-2xl bg-midnight-card p-4">
              <div className="skeleton h-5 w-1/2" />
              <div className="skeleton h-6 w-1/3" />
            </div>
          ))}
        </div>
      ) : heads.length === 0 ? (
        <EmptyState icon="file" vector="EmptyGeneric" title={t('fees.empty_heads')} />
      ) : (
        <div className="anim-stagger mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {heads.map((h) => (
            <div key={h.id} className="rounded-2xl bg-midnight-card p-4">
              <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name="file" size={18} /></span>
              <div className="font-semibold">{h.name}</div>
              <div className="tnum mt-1 text-xl font-bold text-lime">{fmtRs(h.amount)}</div>
            </div>
          ))}
        </div>
      )}
      <form onSubmit={addHead} className="mt-4 flex flex-wrap gap-2">
        <input
          value={headForm.name} onChange={(e) => setHeadForm((f) => ({ ...f, name: e.target.value }))}
          placeholder={t('fees.ph_head_name')} className="w-64 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60"
        />
        <input
          type="number" min="0" step="1" value={headForm.amount}
          onChange={(e) => setHeadForm((f) => ({ ...f, amount: e.target.value }))}
          placeholder={t('fees.ph_head_amount')} className="w-44 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60"
        />
        <button className="inline-flex items-center gap-1.5 rounded-full bg-lime px-5 py-3 font-bold text-ink"><Icon name="plus" size={18} />{t('fees.add_head')}</button>
      </form>
      {headMsg && <p className="mt-3 text-sm text-white/80">{headMsg}</p>}

      <a href="#/pos/dashboard" className="mt-8 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
        <Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}
      </a>
    </div>
    </div>
  )
}
