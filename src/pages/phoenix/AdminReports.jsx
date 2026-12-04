// ZYAM POS v4 — Admin Reports (A2 in the walkthrough). All numbers computed
// from the store: orders for sales/discounts, activity log for voids/refunds.
import { useEffect, useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { CountUp, pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxKpiRow, PhxTabs, PhxEmpty, PhxCard } from '../../components/phx.jsx'
import { PHX_TODAY, periodRange, eachDay, inRange, sum, downloadCsv, methodName } from './adminMoneyShared.jsx'

const VIEWS = ['overview', 'items', 'categories', 'staff', 'payments', 'bills', 'discounts', 'ledger', 'dayclose', 'gst']
const VIEW_LABEL = { overview: 'Overview', items: 'Items', categories: 'Categories', staff: 'Staff', payments: 'Payments', bills: 'Bills', discounts: 'Discounts', ledger: 'Ledger', dayclose: 'DayClose', gst: 'Gst' }
function viewFromHash() {
  const m = window.location.hash.match(/[?&]view=([a-z]+)/)
  return m && VIEWS.includes(m[1]) ? m[1] : 'overview'
}
const PERIODS = ['today', 'yesterday', '7d', '30d', 'month']

export default function AdminReports() {
  const { store } = usePhxStore()
  const [period, setPeriod] = useState('7d')
  const [from, setFrom] = useState(periodRange('7d')[0])
  const [to, setTo] = useState(periodRange('7d')[1])
  const [view, setView] = useState(viewFromHash())
  const [paidBy, setPaidBy] = useState('all')
  const [day, setDay] = useState(PHX_TODAY)

  useEffect(() => {
    const onHash = () => setView(viewFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const applyPeriod = (p) => {
    setPeriod(p)
    const [f, tt] = periodRange(p)
    setFrom(f); setTo(tt)
  }
  const show = () => pushToast(t('phx.money.show'))

  const orders = useMemo(() => store.orders.filter((o) => inRange(o.date, from, to)), [store, from, to])
  const activity = useMemo(() => store.activityLog.filter((a) => inRange(a.date, from, to)), [store, from, to])
  const totals = useMemo(() => {
    const sales = sum(orders, (o) => o.total)
    const discounts = sum(orders, (o) => o.discount)
    const voids = sum(activity.filter((a) => a.type === 'void'), (a) => a.amount)
    const refunds = sum(activity.filter((a) => a.type === 'refund'), (a) => a.amount)
    return { sales, discounts, voids, refunds, bills: orders.length, avg: orders.length ? Math.round(sales / orders.length) : 0 }
  }, [orders, activity])

  const daily = useMemo(() => eachDay(from, to).map((d) => {
    const dayOrders = orders.filter((o) => o.date === d)
    const dayAct = activity.filter((a) => a.date === d)
    return {
      id: d, date: d, bills: dayOrders.length,
      sales: sum(dayOrders, (o) => o.total),
      discount: sum(dayOrders, (o) => o.discount),
      void: sum(dayAct.filter((a) => a.type === 'void'), (a) => a.amount),
      refund: sum(dayAct.filter((a) => a.type === 'refund'), (a) => a.amount),
    }
  }), [orders, activity, from, to])

  const topItems = useMemo(() => {
    const map = new Map()
    orders.forEach((o) => o.items.forEach((l) => {
      const cur = map.get(l.name) || { name: l.name, qty: 0, revenue: 0 }
      cur.qty += l.qty; cur.revenue += l.lineTotal; map.set(l.name, cur)
    }))
    return [...map.values()].sort((a, b) => b.revenue - a.revenue)
  }, [orders])

  const categories = useMemo(() => {
    const map = new Map()
    const byId = new Map(store.products.map((p) => [p.id, p]))
    orders.forEach((o) => o.items.forEach((l) => {
      const cat = byId.get(l.productId)?.category || '—'
      const cur = map.get(cat) || { category: cat, sales: 0, qty: 0 }
      cur.sales += l.lineTotal; cur.qty += l.qty; map.set(cat, cur)
    }))
    return [...map.values()].sort((a, b) => b.sales - a.sales)
  }, [orders, store.products])

  const staffRows = useMemo(() => store.staff.filter((s) => s.active).map((s) => {
    const acts = activity.filter((a) => a.staffId === s.id)
    return {
      id: s.id, name: s.name, role: s.role,
      flagged: acts.filter((a) => a.flagged).length,
      discounts: sum(acts.filter((a) => a.type === 'discount'), (a) => a.amount),
      voids: sum(acts.filter((a) => a.type === 'void'), (a) => a.amount),
      refunds: sum(acts.filter((a) => a.type === 'refund'), (a) => a.amount),
    }
  }), [store.staff, activity])

  const payments = useMemo(() => {
    const map = new Map()
    orders.forEach((o) => {
      const cur = map.get(o.paymentMethod) || { method: o.paymentMethod, bills: 0, sales: 0 }
      cur.bills += 1; cur.sales += o.total; map.set(o.paymentMethod, cur)
    })
    return [...map.values()].sort((a, b) => b.sales - a.sales)
  }, [orders])

  const billsFiltered = paidBy === 'all' ? orders : orders.filter((o) => o.paymentMethod === paidBy)
  const ledger = useMemo(() => store.customers.filter((c) => (c.balance || 0) > 0)
    .sort((a, b) => b.balance - a.balance), [store.customers])

  // GST tax report. The store keeps no separate GST line on orders (order
  // total = subtotal − discount), so GST is worked out from order totals at
  // the business GST rate (Admin Settings → GST %, 0–40%). A stored 0 means
  // a deliberate 0% (tax off) — only a missing value falls back to the 5%
  // default the till uses (Billing.jsx:54). No product or order carries an
  // exempt / zero-rated flag, so exempt sales are honestly Rs 0, not guessed.
  const rawGst = store.settings?.gst
  const gstRate = rawGst == null ? 5 : Math.min(40, Math.max(0, Number(rawGst) || 0))
  const gstDefaulted = rawGst == null
  const gst = useMemo(() => {
    const taxable = sum(orders, (o) => o.total)
    const byMethod = new Map()
    orders.forEach((o) => {
      const cur = byMethod.get(o.paymentMethod) || { method: o.paymentMethod, bills: 0, sales: 0, gst: 0 }
      cur.bills += 1; cur.sales += o.total; cur.gst = Math.round(cur.sales * gstRate / 100)
      byMethod.set(o.paymentMethod, cur)
    })
    return {
      taxable,
      collected: Math.round(taxable * gstRate / 100),
      exempt: 0,
      byMethod: [...byMethod.values()].sort((a, b) => b.sales - a.sales),
      daily: eachDay(from, to).map((d) => {
        const dayOrders = orders.filter((o) => o.date === d)
        const sales = sum(dayOrders, (o) => o.total)
        return { id: d, date: d, bills: dayOrders.length, sales, gst: Math.round(sales * gstRate / 100) }
      }),
    }
  }, [orders, from, to, gstRate])

  const dayOrders = useMemo(() => store.orders.filter((o) => o.date === day), [store, day])
  const dayAct = useMemo(() => store.activityLog.filter((a) => a.date === day), [store, day])
  const dayTop = useMemo(() => {
    const map = new Map()
    dayOrders.forEach((o) => o.items.forEach((l) => {
      const cur = map.get(l.name) || { name: l.name, qty: 0, revenue: 0 }
      cur.qty += l.qty; cur.revenue += l.lineTotal; map.set(l.name, cur)
    }))
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10)
  }, [dayOrders])
  const dayTotals = useMemo(() => ({
    sales: sum(dayOrders, (o) => o.total),
    discounts: sum(dayOrders, (o) => o.discount),
    voids: sum(dayAct.filter((a) => a.type === 'void'), (a) => a.amount),
    refunds: sum(dayAct.filter((a) => a.type === 'refund'), (a) => a.amount),
    bills: dayOrders.length,
    avg: dayOrders.length ? Math.round(sum(dayOrders, (o) => o.total) / dayOrders.length) : 0,
    cash: sum(dayOrders.filter((o) => o.paymentMethod === 'cash'), (o) => o.total),
    drawer: dayAct.filter((a) => a.type === 'drawer').length,
  }), [dayOrders, dayAct])

  const exportCsv = () => {
    const rows = [
      ['ZYAM POS Reports', `${from} to ${to}`],
      ['Total sales', totals.sales], ['Discounts', totals.discounts], ['Voids', totals.voids], ['Refunds', totals.refunds], ['Avg bill', totals.avg],
      [],
      ['Day', 'Bills', 'Sales', 'Discount', 'Void', 'Refund'],
      ...daily.map((d) => [d.date, d.bills, d.sales, d.discount, d.void, d.refund]),
      [],
      ['Top item', 'Qty', 'Revenue'],
      ...topItems.map((i) => [i.name, i.qty, i.revenue]),
      [],
      ['GST tax report', `${from} to ${to}`],
      ['GST rate', `${gstRate}%${gstDefaulted ? ' (default)' : ''}`],
      ['Taxable sales', gst.taxable], ['GST collected', gst.collected], ['Exempt / zero-rated sales', gst.exempt],
      [],
      ['GST by method', 'Bills', 'Sales', 'GST'],
      ...gst.byMethod.map((m) => [methodName(m.method), m.bills, m.sales, m.gst]),
      [],
      ['GST by day', 'Bills', 'Sales', 'GST'],
      ...gst.daily.map((d) => [d.date, d.bills, d.sales, d.gst]),
    ]
    downloadCsv(`zyam-pos-reports-${from}-to-${to}.csv`, rows)
    pushToast(t('phx.money.csvSaved'), { success: true })
  }
  const exportGstCsv = () => {
    const rows = [
      ['ZYAM POS GST tax report', `${from} to ${to}`],
      ['GST rate', `${gstRate}%${gstDefaulted ? ' (default)' : ''}`],
      ['Taxable sales', gst.taxable], ['GST collected', gst.collected], ['Exempt / zero-rated sales', gst.exempt], ['Bills', orders.length],
      [],
      ['GST by method', 'Bills', 'Sales', 'GST'],
      ...gst.byMethod.map((m) => [methodName(m.method), m.bills, m.sales, m.gst]),
      [],
      ['GST by day', 'Bills', 'Sales', 'GST'],
      ...gst.daily.map((d) => [d.date, d.bills, d.sales, d.gst]),
    ]
    downloadCsv(`zyam-pos-gst-${from}-to-${to}.csv`, rows)
    pushToast(t('phx.money.csvSaved'), { success: true })
  }
  const setViewHash = (v) => {
    setView(v)
    window.location.hash = `#/pos/phx/admin-reports?view=${v}`
  }

  return (
    <div>
      <PhxPageHead title={t('phx.adminReports.title')} subtitle={t('phx.adminReports.subtitle')} icon={Icon.chart}
        actions={<>
          <Button variant="secondary" icon={<Icon.printer size={16} />} onClick={() => window.print()}>{t('phx.money.print')}</Button>
          <Button icon={<Icon.download size={16} />} onClick={exportCsv}>{t('phx.money.exportCsv')}</Button>
        </>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1 rounded-full bg-elevated p-1">
          {PERIODS.map((p) => (
            <button key={p} type="button" onClick={() => applyPeriod(p)}
              className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${period === p ? 'bg-lime text-limeink' : 'text-ink2 hover:text-ink'}`}>
              {t(`phx.money.${p === '7d' ? 'last7' : p === '30d' ? 'last30' : p === 'month' ? 'thisMonth' : p}`)}
            </button>
          ))}
        </div>
        <Field label={t('phx.money.from')}><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('phx.money.to')}><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Button variant="secondary" icon={<Icon.eye size={16} />} onClick={show}>{t('phx.money.show')}</Button>
      </div>
      <PhxKpiRow stats={[
        { label: t('phx.adminReports.totalSales'), value: totals.sales, money: true, sub: t('phx.adminReports.billsCount', { n: totals.bills }), icon: <Icon.wallet size={18} /> },
        { label: t('phx.adminReports.discounts'), value: totals.discounts, money: true, icon: <Icon.tag size={18} /> },
        { label: t('phx.adminReports.voids'), value: totals.voids, money: true, icon: <Icon.x size={18} /> },
        { label: t('phx.adminReports.refunds'), value: totals.refunds, money: true, icon: <Icon.refresh size={18} /> },
        { label: t('phx.adminReports.avgBill'), value: totals.avg, money: true, icon: <Icon.receipt size={18} /> },
      ]} />
      <PhxTabs tabs={VIEWS.map((v) => ({ id: v, label: v === 'gst' ? t('gstReport.tab') : t(`phx.adminReports.view${VIEW_LABEL[v]}`) }))}
        active={view} onChange={setViewHash} />

      {view === 'overview' && (
        <div className="stagger grid gap-4 lg:grid-cols-2">
          <PhxCard title={t('phx.adminReports.dailySales')} subtitle={t('phx.adminReports.dailySalesSub')}>
            <Table columns={[
              { key: 'date', label: t('phx.money.day'), render: (r) => formatDate(r.date) },
              { key: 'bills', label: t('phx.money.bills'), numeric: true },
              { key: 'sales', label: t('phx.money.sales'), numeric: true, render: (r) => formatMoney(r.sales) },
              { key: 'discount', label: t('phx.money.discount'), numeric: true, render: (r) => formatMoney(r.discount) },
              { key: 'void', label: t('phx.money.void'), numeric: true, render: (r) => formatMoney(r.void) },
              { key: 'refund', label: t('phx.money.refund'), numeric: true, render: (r) => formatMoney(r.refund) },
            ]} rows={daily} emptyText={t('phx.money.noData')} />
          </PhxCard>
          <PhxCard title={t('phx.adminReports.topItems')} subtitle={t('phx.adminReports.topItemsSub')}>
            {topItems.length === 0 && <PhxEmpty kind="data" title={t('phx.adminReports.topItems')} body={t('phx.adminReports.topItemsEmpty')} />}
            <div className="space-y-3">
              {topItems.slice(0, 8).map((it, i) => (
                <div key={it.name} className="flex items-center gap-3">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${i === 0 ? 'bg-lime text-limeink' : 'bg-elevated text-ink'}`}>{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium text-ink">{it.name}</span><span className="text-[12px] text-ink2">{it.qty} ×</span></span>
                  <span className="tabular font-bold text-ink"><CountUp value={it.revenue} money /></span>
                </div>
              ))}
            </div>
          </PhxCard>
        </div>
      )}

      {view === 'items' && (
        <PhxCard title={t('phx.adminReports.topSellersTitle')} subtitle={t('phx.adminReports.topSellersSub')}>
          {topItems.length === 0 ? <PhxEmpty kind="data" title={t('phx.adminReports.topSellersTitle')} body={t('phx.adminReports.topItemsEmpty')} /> : (
            <Table columns={[
              { key: 'rank', label: t('phx.adminReports.rank'), render: (r) => r.rank },
              { key: 'name', label: t('phx.adminReports.item') },
              { key: 'qty', label: t('phx.adminReports.qty'), numeric: true },
              { key: 'revenue', label: t('phx.adminReports.revenue'), numeric: true, render: (r) => formatMoney(r.revenue) },
            ]} rows={topItems.map((x, i) => ({ ...x, id: x.name, rank: i + 1 }))} />
          )}
        </PhxCard>
      )}

      {view === 'categories' && (
        <PhxCard title={t('phx.adminReports.categoriesTitle')} subtitle={t('phx.adminReports.categoriesSub')}>
          {categories.length === 0 ? <PhxEmpty kind="data" title={t('phx.adminReports.categoriesTitle')} body={t('phx.money.noData')} /> : (
            <Table columns={[
              { key: 'category', label: t('phx.adminReports.category') },
              { key: 'qty', label: t('phx.adminReports.qty'), numeric: true },
              { key: 'sales', label: t('phx.money.sales'), numeric: true, render: (r) => formatMoney(r.sales) },
              { key: 'share', label: t('phx.adminReports.share'), numeric: true, render: (r) => `${Math.round((r.sales / Math.max(1, totals.sales)) * 100)}%` },
            ]} rows={categories.map((c) => ({ ...c, id: c.category }))} />
          )}
        </PhxCard>
      )}

      {view === 'staff' && (
        <PhxCard title={t('phx.adminReports.staffTitle')} subtitle={t('phx.adminReports.staffSub')}>
          <p className="mb-4 rounded-lg border border-line bg-elevated p-3 text-[13px] text-ink2">{t('phx.adminReports.staffNote')}</p>
          <Table columns={[
            { key: 'name', label: t('phx.money.staff'), render: (r) => <span><span className="block font-medium text-ink">{r.name}</span><span className="text-[12px] capitalize text-ink2">{r.role}</span></span> },
            { key: 'flagged', label: t('phx.adminReports.flagged'), numeric: true },
            { key: 'discounts', label: t('phx.money.discount'), numeric: true, render: (r) => formatMoney(r.discounts) },
            { key: 'voids', label: t('phx.money.void'), numeric: true, render: (r) => formatMoney(r.voids) },
            { key: 'refunds', label: t('phx.money.refund'), numeric: true, render: (r) => formatMoney(r.refunds) },
          ]} rows={staffRows} />
        </PhxCard>
      )}

      {view === 'payments' && (
        <PhxCard title={t('phx.adminReports.paymentsTitle')} subtitle={t('phx.adminReports.paymentsSub')}>
          {payments.length === 0 ? <PhxEmpty kind="money" title={t('phx.adminReports.paymentsTitle')} body={t('phx.money.noData')} /> : (
            <div className="space-y-4">
              {payments.map((p) => (
                <div key={p.method}>
                  <div className="flex justify-between text-[14px]"><span className="font-medium text-ink">{methodName(p.method)}</span><span className="tabular font-bold text-ink"><CountUp value={p.sales} money /></span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-elevated"><div className="grow-x h-full rounded-full bg-lime" style={{ width: `${Math.round((p.sales / Math.max(1, totals.sales)) * 100)}%` }} /></div>
                  <p className="mt-1 text-[12px] text-ink2">{t('phx.adminReports.billsCount', { n: p.bills })}</p>
                </div>
              ))}
            </div>
          )}
        </PhxCard>
      )}

      {view === 'bills' && (
        <PhxCard title={t('phx.adminReports.billsListTitle')} subtitle={t('phx.adminReports.billsListSub')}
          actions={<Field label={t('phx.adminReports.paidBy')}><Select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            <option value="all">{t('phx.money.all')}</option>
            {['cash', 'bank', 'jazzcash', 'easypaisa'].map((m) => <option key={m} value={m}>{methodName(m)}</option>)}
          </Select></Field>}>
          <Table columns={[
            { key: 'orderNo', label: t('phx.adminReports.billNo'), render: (r) => `#${r.orderNo}` },
            { key: 'date', label: t('phx.money.date'), render: (r) => formatDate(r.date) },
            { key: 'customerName', label: t('phx.adminReports.customer') },
            { key: 'paymentMethod', label: t('phx.adminReports.method'), render: (r) => methodName(r.paymentMethod) },
            { key: 'status', label: t('phx.adminReports.status'), render: (r) => <StatusPill tone={r.paymentStatus === 'paid' ? 'green' : r.paymentStatus === 'partial' ? 'amber' : 'red'}>{r.paymentStatus}</StatusPill> },
            { key: 'total', label: t('phx.money.total'), numeric: true, render: (r) => formatMoney(r.total) },
          ]} rows={[...billsFiltered].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))} emptyText={t('phx.money.noData')} />
        </PhxCard>
      )}

      {view === 'discounts' && (
        <PhxCard title={t('phx.adminReports.discountsTitle')} subtitle={t('phx.adminReports.discountsSub')}
          actions={<Button variant="secondary" icon={<Icon.arrowRight size={16} />} onClick={() => { window.location.hash = '#/pos/phx/activity' }}>{t('phx.adminReports.openActivity')}</Button>}>
          {activity.filter((a) => ['discount', 'void', 'bill-deleted'].includes(a.type)).length === 0
            ? <PhxEmpty kind="money" title={t('phx.adminReports.discountsTitle')} body={t('phx.money.noData')} />
            : <Table columns={[
              { key: 'date', label: t('phx.money.date'), render: (r) => `${formatDate(r.date)} ${r.time}` },
              { key: 'staff', label: t('phx.money.staff') },
              { key: 'note', label: t('phx.money.note') },
              { key: 'amount', label: t('phx.money.amount'), numeric: true, render: (r) => formatMoney(r.amount) },
            ]} rows={[...activity.filter((a) => ['discount', 'void', 'bill-deleted'].includes(a.type))].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))} />}
        </PhxCard>
      )}

      {view === 'ledger' && (
        <PhxCard title={t('phx.adminReports.ledgerTitle')} subtitle={t('phx.adminReports.ledgerSub')}>
          {ledger.length === 0 ? <PhxEmpty kind="customers" title={t('phx.adminReports.ledgerTitle')} body={t('phx.adminReports.noLedger')} /> : (
            <Table columns={[
              { key: 'name', label: t('phx.adminReports.customer') },
              { key: 'phone', label: t('phx.money.phone') },
              { key: 'balance', label: t('phx.adminReports.balance'), numeric: true, render: (r) => formatMoney(r.balance) },
            ]} rows={ledger} />
          )}
        </PhxCard>
      )}

      {view === 'dayclose' && (
        <div className="space-y-4">
          <PhxCard title={t('phx.adminReports.dayCloseTitle')} subtitle={t('phx.adminReports.dayCloseSub')}
            actions={<>
              <Field label={t('phx.money.day')}><TextInput type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
              <Button variant="secondary" onClick={() => setDay(PHX_TODAY)}>{t('phx.money.today')}</Button>
              <Button variant="secondary" onClick={() => setDay('2026-12-02')}>{t('phx.money.yesterday')}</Button>
            </>}>
            <PhxKpiRow stats={[
              { label: t('phx.adminReports.totalSales'), value: dayTotals.sales, money: true, sub: t('phx.adminReports.billsCount', { n: dayTotals.bills }), icon: <Icon.wallet size={18} /> },
              { label: t('phx.adminReports.discounts'), value: dayTotals.discounts, money: true, icon: <Icon.tag size={18} /> },
              { label: t('phx.adminReports.voids'), value: dayTotals.voids, money: true, icon: <Icon.x size={18} /> },
              { label: t('phx.adminReports.refunds'), value: dayTotals.refunds, money: true, icon: <Icon.refresh size={18} /> },
              { label: t('phx.adminReports.avgBill'), value: dayTotals.avg, money: true, icon: <Icon.receipt size={18} /> },
            ]} />
          </PhxCard>
          <div className="stagger grid gap-4 lg:grid-cols-2">
            <PhxCard title={t('phx.adminReports.cashDrawer')}>
              <p className="text-[14px] text-ink">{t('phx.adminReports.cashInDrawer')}: <strong className="tabular"><CountUp value={dayTotals.cash} money /></strong></p>
              <p className="mt-2 text-[14px] text-ink">{t('phx.adminReports.drawerOpenings')}: <strong className="tabular">{dayTotals.drawer}</strong></p>
              {dayTotals.drawer === 0 && dayOrders.length === 0 && <p className="mt-2 text-[13px] text-ink2">{t('phx.adminReports.noShifts')}</p>}
            </PhxCard>
            <PhxCard title={t('phx.adminReports.moneyIn')}>
              {dayOrders.length === 0 ? <p className="text-[13px] text-ink2">{t('phx.adminReports.noPayments')}</p> : (
                <div className="space-y-2">
                  {[...new Map(dayOrders.map((o) => [o.paymentMethod, true])).keys()].map((m) => (
                    <div key={m} className="flex justify-between text-[14px]"><span className="text-ink">{methodName(m)}</span><span className="tabular font-bold text-ink"><CountUp value={sum(dayOrders.filter((o) => o.paymentMethod === m), (o) => o.total)} money /></span></div>
                  ))}
                </div>
              )}
            </PhxCard>
            <PhxCard title={t('phx.adminReports.topTen')}>
              {dayTop.length === 0 ? <p className="text-[13px] text-ink2">{t('phx.adminReports.nothingSold')}</p> : (
                <div className="space-y-2">{dayTop.map((it, i) => (
                  <div key={it.name} className="flex items-center gap-3 text-[14px]"><span className="w-5 font-bold text-ink2">{i + 1}</span><span className="flex-1 text-ink">{it.name} <span className="text-ink2">×{it.qty}</span></span><span className="tabular font-semibold text-ink">{formatMoney(it.revenue)}</span></div>
                ))}</div>
              )}
            </PhxCard>
            <PhxCard title={t('phx.adminReports.flaggedDay')}>
              {dayAct.filter((a) => a.flagged).length === 0 ? <p className="text-[13px] text-ink2">{t('phx.adminReports.nothingFlagged')}</p> : (
                <div className="space-y-2">{dayAct.filter((a) => a.flagged).map((a) => (
                  <p key={a.id} className="text-[14px] text-ink">{a.time} — {a.note} <span className="tabular font-semibold">{formatMoney(a.amount)}</span></p>
                ))}</div>
              )}
            </PhxCard>
          </div>
        </div>
      )}

      {view === 'gst' && (
        <div className="space-y-4">
          <PhxKpiRow stats={[
            { label: t('gstReport.collected'), value: gst.collected, money: true, sub: t('gstReport.rateSub', { rate: gstRate }), icon: <Icon.wallet size={18} /> },
            { label: t('gstReport.taxable'), value: gst.taxable, money: true, sub: t('phx.adminReports.billsCount', { n: orders.length }), icon: <Icon.receipt size={18} /> },
            { label: t('gstReport.exempt'), value: gst.exempt, money: true, sub: t('gstReport.exemptSub'), icon: <Icon.tag size={18} /> },
            { label: t('gstReport.ratePct'), value: gstRate, sub: gstDefaulted ? t('gstReport.defaultRate') : t('gstReport.setRate'), icon: <Icon.chart size={18} /> },
          ]} />
          <PhxCard title={t('gstReport.byRateTitle')} subtitle={t('gstReport.byRateSub')}
            actions={<>
              <Button variant="secondary" icon={<Icon.settings size={16} />} onClick={() => { window.location.hash = '#/pos/phx/admin-settings' }}>{t('gstReport.changeRate')}</Button>
              <Button variant="secondary" icon={<Icon.download size={16} />} onClick={exportGstCsv}>{t('phx.money.exportCsv')}</Button>
            </>}>
            <p className="mb-4 rounded-lg border border-line bg-elevated p-3 text-[13px] text-ink2">{t('gstReport.note', { rate: gstRate })}</p>
            <Table columns={[
              { key: 'rate', label: t('gstReport.rate'), render: () => `${gstRate}%` },
              { key: 'sales', label: t('gstReport.taxable'), numeric: true, render: () => formatMoney(gst.taxable) },
              { key: 'gst', label: t('gstReport.collected'), numeric: true, render: () => formatMoney(gst.collected) },
              { key: 'bills', label: t('phx.money.bills'), numeric: true, render: () => orders.length },
            ]} rows={[{ id: `gst-${gstRate}`, rate: gstRate }]} emptyText={t('phx.money.noData')} />
          </PhxCard>
          <div className="stagger grid gap-4 lg:grid-cols-2">
            <PhxCard title={t('gstReport.byMethodTitle')} subtitle={t('gstReport.byMethodSub')}>
              {gst.byMethod.length === 0 ? <PhxEmpty kind="money" title={t('gstReport.byMethodTitle')} body={t('phx.money.noData')} /> : (
                <Table columns={[
                  { key: 'method', label: t('phx.adminReports.method'), render: (r) => methodName(r.method) },
                  { key: 'bills', label: t('phx.money.bills'), numeric: true },
                  { key: 'sales', label: t('phx.money.sales'), numeric: true, render: (r) => formatMoney(r.sales) },
                  { key: 'gst', label: t('gstReport.collected'), numeric: true, render: (r) => formatMoney(r.gst) },
                ]} rows={gst.byMethod.map((m) => ({ ...m, id: m.method }))} />
              )}
            </PhxCard>
            <PhxCard title={t('gstReport.byDayTitle')} subtitle={t('gstReport.byDaySub')}>
              <Table columns={[
                { key: 'date', label: t('phx.money.day'), render: (r) => formatDate(r.date) },
                { key: 'bills', label: t('phx.money.bills'), numeric: true },
                { key: 'sales', label: t('phx.money.sales'), numeric: true, render: (r) => formatMoney(r.sales) },
                { key: 'gst', label: t('gstReport.collected'), numeric: true, render: (r) => formatMoney(r.gst) },
              ]} rows={gst.daily} emptyText={t('phx.money.noData')} />
            </PhxCard>
          </div>
        </div>
      )}
    </div>
  )
}
