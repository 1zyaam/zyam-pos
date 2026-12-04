// ZYAM POS v4 — Profit (A3). Food cost from recipes only; items without a
// recipe are counted as uncovered and shown honestly, never estimated.
import { useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Table } from '../../components/Table.jsx'
import { CountUp } from '../../components/feedback.jsx'
import { PhxPageHead, PhxKpiRow, PhxEmpty, PhxCard } from '../../components/phx.jsx'
import { periodRange, eachDay, inRange, sum, orderFoodCost, recipeCostPerUnit, computeProfit, salariesForPeriod } from './adminMoneyShared.jsx'

const PERIODS = ['today', 'yesterday', '7d', '30d', 'month']

export default function Profit() {
  const { store } = usePhxStore()
  const [period, setPeriod] = useState('7d')
  const [from, setFrom] = useState(periodRange('7d')[0])
  const [to, setTo] = useState(periodRange('7d')[1])
  const applyPeriod = (p) => {
    setPeriod(p)
    const [f, tt] = periodRange(p)
    setFrom(f); setTo(tt)
  }

  const orders = useMemo(() => store.orders.filter((o) => inRange(o.date, from, to)), [store, from, to])
  const expenses = useMemo(() => store.expenses.filter((e) => inRange(e.date, from, to)), [store, from, to])

  // Salaries are month-level (payroll rows carry a month, not a day), so the
  // period's salaries paid are booked on the last day of the period — that
  // keeps the daily rows summing exactly to the period total below.
  const salariesTotal = useMemo(() => salariesForPeriod(store.payroll, from, to), [store.payroll, from, to])
  const perDay = useMemo(() => eachDay(from, to).map((d) => {
    const dayOrders = orders.filter((o) => o.date === d)
    const dayExp = expenses.filter((e) => e.date === d)
    const food = sum(dayOrders, (o) => orderFoodCost(o, store.recipes, store.materials).cost)
    const uncovered = sum(dayOrders, (o) => orderFoodCost(o, store.recipes, store.materials).uncovered)
    const sales = sum(dayOrders, (o) => o.total)
    const exp = sum(dayExp, (e) => e.amount)
    const salaries = d === to ? salariesTotal : 0
    return { id: d, date: d, sales, food, waste: 0, expenses: exp, salaries, profit: sales - food - exp - salaries, uncovered, count: dayOrders.length }
  }), [orders, expenses, store.recipes, store.materials, from, to, salariesTotal])

  // Canonical profit (same helper as Accounts): sales − recipe food cost −
  // expenses − salaries paid. Totals come from the helper, never recomputed.
  const totals = useMemo(() => {
    const p = computeProfit({
      store,
      orders,
      expenses,
      payroll: store.payroll.filter((pr) => {
        const months = new Set(eachDay(from, to).map((d) => d.slice(0, 7)))
        return months.has(String(pr.month || '').slice(0, 7))
      }),
    })
    return { ...p, waste: 0, uncovered: p.uncoveredQty }
  }, [orders, expenses, store, from, to])
  const profitPct = totals.sales > 0 ? Math.round((totals.profit / totals.sales) * 100) : 0

  const dishes = useMemo(() => {
    const map = new Map()
    orders.forEach((o) => o.items.forEach((l) => {
      const rc = recipeCostPerUnit(l.productId, store.recipes, store.materials)
      if (rc == null) return
      const cur = map.get(l.productId) || { id: l.productId, name: l.name, price: l.price, cost: rc, qty: 0, revenue: 0 }
      cur.qty += l.qty; cur.revenue += l.lineTotal; map.set(l.productId, cur)
    }))
    return [...map.values()]
      .map((d) => ({ ...d, margin: d.price - d.cost, marginPct: d.price > 0 ? Math.round(((d.price - d.cost) / d.price) * 100) : 0 }))
      .sort((a, b) => b.marginPct - a.marginPct)
  }, [orders, store.recipes, store.materials])

  const chartData = perDay.map((d) => ({ label: d.date.slice(5), value: d.profit, count: d.count }))
  // Diverging bars: profit can be negative in the demo seed (December rent
  // booked against two days of sales), so bars grow up from a centre line
  // when positive and down when negative.
  const chartMax = Math.max(1, ...chartData.map((d) => Math.abs(d.value)))

  return (
    <div>
      <PhxPageHead title={t('phx.profit.title')} subtitle={t('phx.profit.subtitle')} icon={Icon.trending} />
      <div className="mb-4 flex flex-wrap gap-1 rounded-full bg-elevated p-1 w-fit">
        {PERIODS.map((p) => (
          <button key={p} type="button" onClick={() => applyPeriod(p)}
            className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${period === p ? 'bg-lime text-limeink' : 'text-ink2 hover:text-ink'}`}>
            {t(`phx.money.${p === '7d' ? 'last7' : p === '30d' ? 'last30' : p === 'month' ? 'thisMonth' : p}`)}
          </button>
        ))}
      </div>
      {totals.uncovered > 0 && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-elevated p-4">
          <span className="icon-anim flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lime/15 text-lime"><Icon.alert size={18} /></span>
          <p className="text-[14px] text-ink">{t('phx.profit.banner')}</p>
        </div>
      )}
      <PhxKpiRow stats={[
        { label: t('phx.profit.salesInclTax'), value: totals.sales, money: true, sub: t('phx.profit.ordersCount', { n: totals.orders }), icon: <Icon.wallet size={18} /> },
        { label: t('phx.profit.foodCost'), value: totals.foodCost, money: true, sub: totals.uncovered > 0 ? t('phx.profit.noRecipes') : undefined, icon: <Icon.kitchen size={18} /> },
        { label: t('phx.profit.waste'), value: totals.waste, money: true, sub: t('phx.profit.noWaste'), icon: <Icon.trash size={18} /> },
        { label: t('phx.profit.expenses'), value: totals.expenseTotal, money: true, sub: t('phx.profit.seeExpenses'), icon: <Icon.receipt size={18} /> },
        { label: t('phx.profit.salaries'), value: totals.salaries, money: true, sub: t('phx.profit.salariesSub'), icon: <Icon.users size={18} /> },
        { label: t('phx.profit.profit'), value: totals.profit, money: true, sub: t('phx.profit.ofSales', { n: profitPct }), hero: true, icon: <Icon.trending size={18} /> },
      ]} />
      <p className="mb-4 rounded-xl border border-line bg-elevated p-4 text-[13px] leading-relaxed text-ink2">{t('phx.profit.basisNote', { withRecipe: totals.withRecipeQty, total: totals.totalQty })}</p>
      {totals.uncovered > 0 && <p className="mb-4 text-[13px] text-ink2">{t('phx.profit.recipeNote', { n: totals.uncovered })}</p>}
      <div className="stagger grid gap-4 lg:grid-cols-2">
        <PhxCard title={t('phx.profit.profitByDay')} subtitle={t('phx.profit.profitByDaySub')}
          actions={<Button variant="secondary" icon={<Icon.receipt size={16} />} onClick={() => { window.location.hash = '#/pos/phx/expenses' }}>{t('phx.profit.seeExpenses')}</Button>}>
          <div className="chart-draw flex h-44 items-center gap-2">
            {chartData.map((d, i) => {
              const h = Math.max(2, (Math.abs(d.value) / chartMax) * 76)
              return (
                <div key={d.label} className="flex h-full flex-1 flex-col items-center justify-center" title={`${d.label}: ${formatMoney(d.value)}`}>
                  <span className="mb-1 text-[11px] font-semibold text-ink2">{d.value < 0 ? '−' : ''}{formatMoney(Math.abs(d.value)).replace('Rs ', '')}</span>
                  <div className="flex h-24 w-full flex-col justify-center">
                    <div className="flex-1" />
                    <div className="chart-bar mx-auto w-3/5 rounded-t-md bg-lime" style={{ height: d.value >= 0 ? `${h / 2}px` : 0, animationDelay: `${i * 60}ms` }} />
                    <div className="h-px w-full bg-line" />
                    <div className="chart-bar mx-auto w-3/5 rounded-b-md bg-bad" style={{ height: d.value < 0 ? `${h / 2}px` : 0, animationDelay: `${i * 60}ms` }} />
                    <div className="flex-1" />
                  </div>
                  <span className="mt-1 text-[11px] text-ink2">{d.label}</span>
                </div>
              )
            })}
          </div>
        </PhxCard>
        <PhxCard title={t('phx.profit.profitByDayTable')}>
          <Table columns={[
            { key: 'date', label: t('phx.money.day'), render: (r) => formatDate(r.date) },
            { key: 'sales', label: t('phx.money.sales'), numeric: true, render: (r) => formatMoney(r.sales) },
            { key: 'food', label: t('phx.profit.food'), numeric: true, render: (r) => formatMoney(r.food) },
            { key: 'waste', label: t('phx.profit.waste'), numeric: true, render: (r) => formatMoney(r.waste) },
            { key: 'expenses', label: t('phx.profit.expenses'), numeric: true, render: (r) => formatMoney(r.expenses) },
            { key: 'salaries', label: t('phx.profit.salaries'), numeric: true, render: (r) => formatMoney(r.salaries) },
            { key: 'profit', label: t('phx.profit.profit'), numeric: true, render: (r) => <span className="font-bold text-ink"><CountUp value={r.profit} money /></span> },
          ]} rows={[...perDay].reverse()} emptyText={t('phx.money.noData')} />
        </PhxCard>
      </div>
      <div className="mt-4">
        <PhxCard title={t('phx.profit.dishTitle')} subtitle={t('phx.profit.dishSub')}>
          {dishes.length === 0 ? <PhxEmpty kind="money" title={t('phx.profit.dishTitle')} body={t('phx.profit.noDishSales')} /> : (
            <Table columns={[
              { key: 'name', label: t('phx.profit.dish') },
              { key: 'qty', label: t('phx.adminReports.qty'), numeric: true },
              { key: 'price', label: t('phx.profit.price'), numeric: true, render: (r) => formatMoney(r.price) },
              { key: 'cost', label: t('phx.profit.cost'), numeric: true, render: (r) => formatMoney(r.cost) },
              { key: 'margin', label: t('phx.profit.margin'), numeric: true, render: (r) => <span className="font-bold text-ink">{formatMoney(r.margin)} · {r.marginPct}%</span> },
            ]} rows={dishes} />
          )}
          {totals.uncovered > 0 && <p className="mt-3 text-[13px] text-ink2">{t('phx.profit.needsRecipe')}: {t('phx.profit.recipeNote', { n: totals.uncovered })}</p>}
        </PhxCard>
      </div>
    </div>
  )
}
