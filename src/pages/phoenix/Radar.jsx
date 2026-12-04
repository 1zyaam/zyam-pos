// ZYAM POS v4 — Theft radar (A18). Per-staff risk is computed from the store
// activity log (deletions, voids, discounts, refunds, drawer openings) per
// 100 bills. A high score is never presented as proof of theft.
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Table } from '../../components/Table.jsx'
import { CountUp } from '../../components/feedback.jsx'
import { PhxPageHead, PhxEmpty, PhxCard } from '../../components/phx.jsx'
import { periodRange, inRange, sum } from './adminMoneyShared.jsx'

const PERIODS = ['7d', '30d', '90d']

export default function Radar() {
  const { store } = usePhxStore()
  const [period, setPeriod] = useState('30d')
  const [from, setFrom] = useState(periodRange('30d')[0])
  const [to, setTo] = useState(periodRange('30d')[1])
  const applyPeriod = (p) => {
    setPeriod(p)
    const [f, tt] = periodRange(p)
    setFrom(f); setTo(tt)
  }

  const orders = useMemo(() => store.orders.filter((o) => inRange(o.date, from, to)), [store, from, to])
  const activity = useMemo(() => store.activityLog.filter((a) => inRange(a.date, from, to)), [store, from, to])
  const bills = orders.length
  const risky = useMemo(() => activity.filter((a) => ['bill-deleted', 'void', 'discount', 'refund', 'drawer'].includes(a.type)), [activity])
  const passedThrough = useMemo(() => sum(risky, (a) => a.amount)
    + sum(orders, (o) => o.discount), [risky, orders])
  const hasRisky = risky.length > 0

  const staffRows = useMemo(() => store.staff.filter((s) => s.active).map((s) => {
    const acts = activity.filter((a) => a.staffId === s.id)
    const count = (type) => acts.filter((a) => a.type === type)
    const total = acts.filter((a) => ['bill-deleted', 'void', 'discount', 'refund', 'drawer'].includes(a.type)).length
    return {
      id: s.id, name: s.name, role: s.role,
      deletions: count('bill-deleted').length,
      voids: count('void').length,
      discounts: count('discount').length,
      refunds: count('refund').length,
      drawer: count('drawer').length,
      short: count('short').length,
      total,
      score: bills > 0 ? (total / bills) * 100 : 0,
    }
  }).sort((a, b) => b.score - a.score), [store.staff, activity, bills])

  return (
    <div>
      <PhxPageHead title={t('phx.radar.title')} subtitle={t('phx.radar.subtitle')} icon={Icon.shield} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-full bg-elevated p-1">
          {PERIODS.map((p) => (
            <button key={p} type="button" onClick={() => applyPeriod(p)}
              className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${period === p ? 'bg-lime text-limeink' : 'text-ink2 hover:text-ink'}`}>
              {t(`phx.money.${p === '7d' ? 'last7' : p === '30d' ? 'last30' : 'last90'}`)}
            </button>
          ))}
        </div>
        <span className="text-[13px] text-ink2">{from} – {to} · {t('phx.radar.billsBase')}: {bills}</span>
      </div>
      <div className={`mb-4 flex items-start gap-3 rounded-xl border p-4 ${hasRisky ? 'border-line bg-elevated' : 'border-lime/40 bg-lime/10'}`}>
        <span className={`icon-anim flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${hasRisky ? 'bg-lime/15 text-lime' : 'bg-lime text-limeink'}`}><Icon.shield size={18} /></span>
        <div>
          <p className="font-semibold text-ink">{hasRisky ? t('phx.radar.riskyBanner') : t('phx.radar.cleanBanner')}</p>
          <p className="mt-0.5 text-[13px] text-ink2">{t(hasRisky ? 'phx.radar.riskySub' : 'phx.radar.cleanSub', { amount: formatMoney(passedThrough) })}</p>
        </div>
      </div>
      {staffRows.length === 0 || bills === 0 ? (
        <PhxEmpty kind="default" title={t('phx.radar.title')} body={t('phx.radar.nothingCompare')} />
      ) : (
        <PhxCard title={t('phx.radar.title')}
          actions={<Button variant="secondary" icon={<Icon.arrowRight size={16} />} onClick={() => { window.location.hash = '#/pos/phx/activity' }}>{t('phx.radar.openActivity')}</Button>}>
          <p className="mb-4 rounded-lg border border-line bg-elevated p-3 text-[13px] text-ink2">{t('phx.radar.closerNote')}</p>
          <Table columns={[
            { key: 'name', label: t('phx.radar.staffCol'), render: (r) => <span><span className="block font-medium text-ink">{r.name}</span><span className="text-[12px] capitalize text-ink2">{r.role}</span></span> },
            { key: 'deletions', label: t('phx.radar.deletions'), numeric: true },
            { key: 'voids', label: t('phx.radar.voids'), numeric: true },
            { key: 'discounts', label: t('phx.radar.discounts'), numeric: true },
            { key: 'refunds', label: t('phx.radar.refunds'), numeric: true },
            { key: 'drawer', label: t('phx.radar.drawerOpenings'), numeric: true },
            { key: 'short', label: t('phx.radar.shortShifts'), numeric: true },
            { key: 'total', label: t('phx.radar.totalRisky'), numeric: true },
            { key: 'score', label: t('phx.radar.riskScore'), numeric: true, render: (r) => <span className="font-bold text-ink"><CountUp value={Math.round(r.score * 10) / 10} /> <span className="text-[12px] font-normal text-ink2">{t('phx.radar.per100')}</span></span> },
          ]} rows={staffRows} />
        </PhxCard>
      )}
    </div>
  )
}
