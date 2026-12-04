// ZYAM POS v4 — Studio: Reports. Period pills, 4 summary cards, daily
// sales chart, top items — all computed from the store's orders.
import { useMemo, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { BarChart } from '../../components/charts.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxKpiRow } from '../../components/phx.jsx'
import { last7Days, salesByItem, money, TODAY } from './studio-shared.jsx'

export default function ReportsStudio() {
  const { store } = usePhxStore()
  const [period, setPeriod] = useState('7')
  const orders = useMemo(() => {
    const all = store.orders
    if (period === '7') return all.filter((o) => o.date >= '2026-11-27')
    if (period === '30') return all.filter((o) => o.date >= '2026-11-04')
    if (period === 'month') return all.filter((o) => o.date.startsWith('2026-12'))
    return all.filter((o) => o.date.startsWith('2026'))
  }, [store.orders, period])
  const totalSales = orders.reduce((s, o) => s + o.total, 0)
  const itemsSold = orders.reduce((s, o) => s + o.items.reduce((a, l) => a + l.qty, 0), 0)
  const avgOrder = orders.length ? Math.round(totalSales / orders.length) : 0
  const days = useMemo(() => last7Days(store.orders), [store.orders])
  const topItems = useMemo(() => salesByItem(orders), [orders])
  const pill = (active) => `pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${active ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`

  return (
    <div>
      <PhxPageHead title={t('phx.nav.reports')} subtitle={t('phx.reports.subtitle')} icon={Icon.chart}
        actions={<div className="flex flex-wrap gap-2" role="group" aria-label="Period">
          {[{ id: '7', label: t('phx.reports.period7') }, { id: '30', label: t('phx.reports.period30') }, { id: 'month', label: t('phx.reports.periodMonth') }, { id: 'year', label: t('phx.reports.periodYear') }].map((p) => (
            <button key={p.id} type="button" onClick={() => setPeriod(p.id)} className={pill(period === p.id)}>{p.label}</button>
          ))}
        </div>} />
      <PhxKpiRow stats={[
        { label: t('phx.reports.totalSales'), value: totalSales, money: true, hero: true, icon: <Icon.wallet size={18} />, sub: `${orders.length} ${t('phx.reports.bills')}` },
        { label: t('phx.reports.orders'), value: orders.length, icon: <Icon.receipt size={18} /> },
        { label: t('phx.reports.avgOrder'), value: avgOrder, money: true, icon: <Icon.trending size={18} /> },
        { label: t('phx.reports.itemsSold'), value: itemsSold, icon: <Icon.package size={18} /> },
      ]} />
      <div className="stagger grid gap-4 lg:grid-cols-3">
        <PhxCard title={t('phx.reports.dailySales')} className="lg:col-span-2">
          {totalSales > 0 ? <BarChart data={days.map((d) => ({ label: d.label, value: d.sales }))} />
            : <PhxEmpty kind="data" title={t('phx.reports.noSalesYet')} body="" />}
          <p className="mt-2 text-[13px] text-ink2">{t('phx.reports.totalSales')}: <b className="tabular text-ink">{money(totalSales)}</b> · {TODAY}</p>
        </PhxCard>
        <PhxCard title={t('phx.reports.topItems')}>
          {topItems.length ? (
            <ul className="space-y-3">
              {topItems.slice(0, 6).map((it, i) => (
                <li key={it.name} className="flex items-center gap-3 text-[14px]">
                  <span className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lime/15 text-[13px] font-bold text-lime">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{it.name} <span className="text-ink2">×{it.qty}</span></span>
                  <span className="tabular shrink-0 font-semibold">{money(it.sales)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[14px] text-ink2">{t('phx.reports.noSalesYet')}</p>}
        </PhxCard>
      </div>
    </div>
  )
}
