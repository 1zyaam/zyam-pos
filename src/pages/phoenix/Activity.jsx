// ZYAM POS v4 — Activity log (A19). Every row comes from the store
// activityLog, newest first. "System" is our own wording for the support /
// sign-in category — never the other product's name.
import { useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxKpiRow, PhxEmpty, PhxCard } from '../../components/phx.jsx'
import { PHX_TODAY, periodRange, inRange, sum, downloadCsv, activitySums } from './adminMoneyShared.jsx'

const PERIODS = ['today', 'yesterday', '7d', '30d']
const CATS = [
  { id: 'risk', types: null, flaggedOnly: true },
  { id: 'deleted', types: ['bill-deleted'] },
  { id: 'voids', types: ['void'] },
  { id: 'discounts', types: ['discount'] },
  { id: 'refunds', types: ['refund'] },
  { id: 'drawer', types: ['drawer'] },
  { id: 'short', types: ['short'] },
  { id: 'price', types: ['price-change'] },
  { id: 'overrides', types: ['override'] },
  { id: 'system', types: ['login', 'system', 'support'] },
  { id: 'all', types: null },
]
const CAT_KEY = { risk: 'catRisk', deleted: 'catDeleted', voids: 'catVoids', discounts: 'catDiscounts', refunds: 'catRefunds', drawer: 'catDrawer', short: 'catShort', price: 'catPrice', overrides: 'catOverrides', system: 'catSystem', all: 'catAll' }

export default function Activity() {
  const { store } = usePhxStore()
  const [period, setPeriod] = useState('today')
  const [from, setFrom] = useState(PHX_TODAY)
  const [to, setTo] = useState(PHX_TODAY)
  const [staffId, setStaffId] = useState('all')
  const [cat, setCat] = useState('risk')
  const applyPeriod = (p) => {
    setPeriod(p)
    const [f, tt] = periodRange(p)
    setFrom(f); setTo(tt)
  }

  const filtered = useMemo(() => store.activityLog.filter((a) =>
    inRange(a.date, from, to) && (staffId === 'all' || a.staffId === staffId)
  ), [store.activityLog, from, to, staffId])
  const sums = useMemo(() => activitySums(filtered), [filtered])
  const cards = useMemo(() => ({
    deleted: { n: sums.deleted.length, amt: sum(sums.deleted, (a) => a.amount) },
    voids: { n: sums.voids.length, amt: sum(sums.voids, (a) => a.amount) },
    discounts: { n: sums.discounts.length, amt: sum(sums.discounts, (a) => a.amount) },
    refunds: { n: sums.refunds.length + sums.short.length, amt: sum(sums.refunds, (a) => a.amount) },
  }), [sums])

  const listed = useMemo(() => {
    const c = CATS.find((x) => x.id === cat)
    let rows = filtered
    if (c?.flaggedOnly) rows = rows.filter((a) => a.flagged)
    else if (c?.types) rows = rows.filter((a) => c.types.includes(a.type))
    return [...rows].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
  }, [filtered, cat])

  const flaggedToday = store.activityLog.filter((a) => a.date === PHX_TODAY && a.flagged).length
  const staffOptions = useMemo(() => {
    const seen = new Map()
    store.activityLog.forEach((a) => { if (a.staffId) seen.set(a.staffId, a.staff) })
    return [...seen.entries()].map(([id, name]) => ({ id, name }))
  }, [store.activityLog])

  const exportCsv = () => {
    const rows = [
      ['ZYAM POS Activity log', `${from} to ${to}`],
      ['Date', 'Time', 'Staff', 'Type', 'Entry', 'Amount', 'Flagged'],
      ...listed.map((a) => [a.date, a.time, a.staff, a.type, a.note, a.amount, a.flagged ? 'yes' : 'no']),
    ]
    downloadCsv(`zyam-pos-activity-${from}-to-${to}.csv`, rows)
    pushToast(t('phx.money.csvSaved'), { success: true })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.activity.title')} subtitle={t('phx.activity.subtitle')} icon={Icon.alert}
        actions={<Button icon={<Icon.download size={16} />} onClick={exportCsv}>{t('phx.money.exportCsv')}</Button>} />
      <div className={`mb-4 flex items-start gap-3 rounded-xl border p-4 ${flaggedToday === 0 ? 'border-lime/40 bg-lime/10' : 'border-line bg-elevated'}`}>
        <span className={`icon-anim flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${flaggedToday === 0 ? 'bg-lime text-limeink' : 'bg-lime/15 text-lime'}`}><Icon.shield size={18} /></span>
        <p className="text-[14px] text-ink">{flaggedToday === 0 ? t('phx.activity.cleanBanner') : t('phx.activity.flaggedBanner', { n: flaggedToday })}</p>
      </div>
      <PhxKpiRow stats={[
        { label: t('phx.activity.billsDeleted'), value: cards.deleted.amt, money: true, sub: `${cards.deleted.n} ×`, icon: <Icon.trash size={18} /> },
        { label: t('phx.activity.linesVoided'), value: cards.voids.amt, money: true, sub: `${cards.voids.n} ×`, icon: <Icon.x size={18} /> },
        { label: t('phx.activity.discounts'), value: cards.discounts.amt, money: true, sub: `${cards.discounts.n} ×`, icon: <Icon.tag size={18} /> },
        { label: t('phx.activity.refundsShort'), value: cards.refunds.amt, money: true, sub: `${cards.refunds.n} ×`, icon: <Icon.refresh size={18} /> },
      ]} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1 rounded-full bg-elevated p-1">
          {PERIODS.map((p) => (
            <button key={p} type="button" onClick={() => applyPeriod(p)}
              className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${period === p ? 'bg-lime text-limeink' : 'text-ink2 hover:text-ink'}`}>
              {t(`phx.money.${p === '7d' ? 'last7' : p === '30d' ? 'last30' : p}`)}
            </button>
          ))}
        </div>
        <Field label={t('phx.money.from')}><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('phx.money.to')}><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label={t('phx.money.staff')}><Select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
          <option value="all">{t('phx.activity.everyone')}</option>
          {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select></Field>
        <Button variant="secondary" icon={<Icon.eye size={16} />} onClick={() => pushToast(t('phx.money.show'))}>{t('phx.money.show')}</Button>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {CATS.map((c) => (
          <button key={c.id} type="button" onClick={() => setCat(c.id)}
            className={`pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${cat === c.id ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
            {t(`phx.activity.${CAT_KEY[c.id]}`)}
          </button>
        ))}
      </div>
      <PhxCard title={t('phx.activity.title')}>
        {listed.length === 0 ? <PhxEmpty kind="default" title={t('phx.activity.title')} body={t('phx.activity.nothingLogged')} /> : (
          <Table columns={[
            { key: 'date', label: t('phx.money.date'), render: (r) => `${formatDate(r.date)} ${r.time}` },
            { key: 'staff', label: t('phx.money.staff') },
            { key: 'note', label: t('phx.activity.entry') },
            { key: 'amount', label: t('phx.activity.amountCol'), numeric: true, render: (r) => formatMoney(r.amount) },
            { key: 'flagged', label: t('phx.activity.flaggedCol'), render: (r) => <StatusPill tone={r.flagged ? 'red' : 'grey'}>{r.flagged ? t('phx.activity.yes') : t('phx.activity.no')}</StatusPill> },
          ]} rows={listed} />
        )}
      </PhxCard>
    </div>
  )
}
