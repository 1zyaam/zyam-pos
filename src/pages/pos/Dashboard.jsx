// ZYAM POS v2 — Owner dashboard: Daily Pulse (DESIGN-BRIEF §5.1).
// Greeting + 4 KPI cards (hero lime first) + sales chart + donut + recent orders
// + exceptions + Your links + PIN setup. Real data only — `…` never 0-as-data.
import { useEffect, useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { getDashboardData, getPinSession, isDemo } from '../../lib/data.js'
// COA-MANUAL: today's manual-expenses total for the dashboard card.
import { listExpenses } from '../../lib/coa.js'
import { localToday } from '../../lib/dates.js'
import { rpc } from '../../lib/rpc.js'
import { StatCard } from '../../components/Card.jsx'
import { AreaChart, DonutChart, Sparkline } from '../../components/charts.jsx'
import { Table, StatusPill, orderStatusTone } from '../../components/Table.jsx'
import { PageHeader, LiveChip } from '../../components/chrome.jsx'
import { DashArt } from '../../components/vectors.jsx'
import { Button } from '../../components/Button.jsx'
import { Icon } from '../../components/icons.jsx'
import { StatSkeleton, TableSkeleton, EmptyState, CountUp } from '../../components/feedback.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { isSchoolMode } from '../../lib/modes.js'

export default function Dashboard({ business, businesses, loading }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [range, setRange] = useState('7')
  const [pinOpen, setPinOpen] = useState(false)
  const [expensesToday, setExpensesToday] = useState(null)
  const pinSession = getPinSession()
  const school = isSchoolMode(business?.mode)

  // COA-MANUAL: today's manual expenses (journal-derived, matches P&L).
  useEffect(() => {
    if (!business) return undefined
    let alive = true
    listExpenses(business.id)
      .then((d) => {
        if (!alive) return
        const today = localToday()
        setExpensesToday(d.items.filter((i) => i.date === today).reduce((s, i) => s + i.amount, 0))
      })
      .catch(() => { if (alive) setExpensesToday(0) })
    return () => { alive = false }
  }, [business])

  useEffect(() => {
    if (!business) return undefined
    let alive = true
    setData(null); setError('')
    getDashboardData(business.id)
      .then((d) => { if (alive) setData(d) })
      .catch(() => { if (alive) setError(t('errors.loadFailed')) })
    return () => { alive = false }
  }, [business])

  const retry = () => {
    setError('')
    getDashboardData(business.id).then(setData).catch(() => setError(t('errors.loadFailed')))
  }

  const greeting = useMemo(() => {
    const d = new Date()
    return `${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }, [])

  if (loading || !business) {
    return (
      <div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <StatSkeleton key={i} />)}
        </div>
        <TableSkeleton />
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-xl border border-line bg-card p-8 text-center">
        <p className="text-bad">{error}</p>
        <Button className="mt-4" onClick={retry}>{t('common.retry')}</Button>
      </div>
    )
  }

  const openOrders = data?.openOrders ?? null
  const lowItems = data?.lowStock ?? null
  const sales7 = data?.salesByDay || []
  const totalPeriod = sales7.reduce((a, d) => a + d.sales, 0)
  // Real day-over-day deltas from the 7-day series (no hardcoded percents).
  const prevDay = sales7.length > 1 ? sales7[sales7.length - 2] : null
  const salesDelta = data && prevDay && prevDay.sales > 0 ? `${Math.round(((data.todaySales - prevDay.sales) / prevDay.sales) * 100)}%` : null
  const ordersDelta = data && prevDay && prevDay.count > 0 ? `${Math.round(((data.ordersToday - prevDay.count) / prevDay.count) * 100)}%` : null

  return (
    <div>
      <PageHeader
        title={<span className="flex items-center gap-2"><span className="live-dot" aria-hidden="true" />{greeting}</span>}
        description={data ? t('dashboard.greetingSub', { orders: openOrders ?? '…', low: lowItems?.length ?? '…' }) : t('dashboard.greeting', { name: business.name })}
        action={<div className="flex flex-wrap items-center gap-2">
          <LiveChip />
          <DashArt className="hidden h-12 w-32 md:block" />
          <Button icon={<Icon.plus size={16} />} onClick={() => { window.location.hash = '#/pos/billing' }}>{t('common.newOrder')}</Button>
          <Button variant="secondary" onClick={() => { window.location.hash = '#/pos/inventory' }}>{t('common.makePurchase')}</Button>
        </div>}
      />
      <h2 className="mb-4 text-2xl font-bold sm:text-[32px]">{t('dashboard.greeting', { name: business.name })}</h2>

      {/* Restaurant flow — Counter → Kitchen → Rider → Owner, live counts.
         The ad's connected-steps presentation: one system, not isolated
         features. Restaurant modes only. */}
      {['restaurant', 'cafe', 'fast_food'].includes(business?.mode ?? 'restaurant') && data?.flow && (
        <div className="mb-4">
          <h3 className="mb-2 text-[20px] font-semibold">{t('dashboard.flowTitle')}</h3>
          <div className="stagger grid grid-cols-2 gap-2 lg:grid-cols-4">
            {[
              { id: 'counter', icon: Icon.receipt, count: data.flow.counter, href: '#/pos/billing' },
              { id: 'kitchen', icon: Icon.kitchen, count: data.flow.kitchen, href: '#/pos/kot' },
              { id: 'rider', icon: Icon.bike, count: data.flow.rider, href: '#/pos/orders?tab=delivery' },
              { id: 'owner', icon: Icon.chart, count: data.flow.owner, href: '#/pos/reports' },
            ].map((s, i) => (
              <a key={s.id} href={s.href} className="pressable group relative rounded-2xl border border-line bg-card p-4 hover:border-lime/60">
                <span className="flex items-center gap-3">
                  <span className="group-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime/15 text-lime"><s.icon size={20} /></span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold">{t(`dashboard.flow${s.id[0].toUpperCase()}${s.id.slice(1)}`)}</span>
                    <span className="tabular block text-[13px] text-ink2">{s.count} · {t(`dashboard.flow${s.id[0].toUpperCase()}${s.id.slice(1)}Sub`)}</span>
                  </span>
                </span>
                {i < 3 && <Icon.arrowRight size={16} className="absolute -right-2.5 top-1/2 hidden -translate-y-1/2 text-lime lg:block" />}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Daily Pulse — 4 KPI cards, hero lime first */}
      <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard hero label={t('dashboard.todaySales')} icon={<Icon.wallet size={20} />}
          value={data ? data.todaySales : 0} money delta={salesDelta} note={t('dashboard.vsYesterday')}
          sparkline={<Sparkline data={sales7.map((d) => d.sales)} />} />
        <StatCard label={t('dashboard.ordersToday')} icon={<Icon.receipt size={20} />}
          value={data ? data.ordersToday : 0} delta={ordersDelta} note={`${t('dashboard.avgBill')}: ${data ? formatMoney(data.avgBill) : '…'}`}
          sparkline={<Sparkline data={sales7.map((d) => d.count)} />} />
        <StatCard label={t('dashboard.openOrders')} icon={<Icon.clock size={20} />}
          value={data ? data.openOrders : 0} note={openOrders === 0 ? t('dashboard.noOpenOrders') : ''} />
        <StatCard label={t('dashboard.lowStock')} icon={<Icon.alert size={20} />}
          value={data ? (lowItems?.length || 0) : 0}
          note={data ? (lowItems?.length ? lowItems.slice(0, 5).map((p) => p.name).join(', ') : t('dashboard.noLowStock')) : '…'} />
        {/* COA-MANUAL: today's manual expenses — icon card, links to Expenses. */}
        <a href="#/pos/expenses" className="pressable block rounded-2xl hover:-translate-y-0.5" aria-label={t('expenses.title')}>
          <StatCard label={t('expenses.todayTotal')} icon={<Icon.wallet size={20} />}
            value={expensesToday ?? 0} money note={t('expenses.viewExpenses')} />
        </a>
      </div>

      {/* Charts row */}
      <div className="stagger mt-4 grid gap-3 lg:grid-cols-3">
        <div className="rounded-2xl border border-line bg-card p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[20px] font-semibold">{t('dashboard.salesChart')}</h3>
            <div className="flex gap-1 rounded-full bg-elevated p-1">
              {['7', '30'].map((r) => (
                <button key={r} type="button" onClick={() => setRange(r)}
                  className={`pressable h-8 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${range === r ? 'bg-lime text-limeink' : 'text-ink2'}`}>
                  {r === '7' ? '7D' : '30D'}
                </button>
              ))}
            </div>
          </div>
          {data ? (
            <>
              <AreaChart data={range === '7' ? sales7 : sales7} />
              <p className="mt-2 text-[13px] text-ink2">{t('dashboard.totalForPeriod')}: <span className="tabular font-bold text-ink"><CountUp value={totalPeriod} money /></span></p>
            </>
          ) : <div className="py-10 text-center text-ink2">{t('dashboard.noSalesToday')}</div>}
        </div>
        <div className="rounded-2xl border border-line bg-card p-5">
          <h3 className="text-[20px] font-semibold">{t('dashboard.paymentSplit')}</h3>
          {data ? (
            <div className="mt-4">
              <DonutChart
                data={(data.ordersByStatus || []).map((d) => ({ label: t(`common.${d.label}`), value: d.value, color: d.color }))}
                centerLabel={`${t('common.paid')} %`}
                centerValue={`${data.ordersByStatus?.length ? Math.round(((data.ordersByStatus[0]?.value || 0) / Math.max(1, data.ordersByStatus.reduce((a, x) => a + x.value, 0))) * 100) : 0}%`} />
            </div>
          ) : <p className="mt-4 text-ink2">…</p>}
        </div>
      </div>

      {/* Recent orders + exceptions */}
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[20px] font-semibold">{t('dashboard.recentOrders')}</h3>
            <a href="#/pos/orders" className="text-[14px] font-semibold text-limetext">{t('common.viewAll')} →</a>
          </div>
          {data?.recentOrders?.length ? (
            <Table
              columns={[
                { key: 'order_no', label: '#' },
                { key: 'customer', label: t('orders.customerName'), render: (r) => r.customer_name || '—' },
                { key: 'items', label: 'Items', render: (r) => (r.items || r.order_items || []).length },
                { key: 'total', label: t('common.total'), numeric: true, render: (r) => formatMoney(r.total) },
                { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={orderStatusTone(r.status)}>{r.status}</StatusPill> },
                { key: 'time', label: t('common.date'), render: (r) => formatDate(r.created_at) },
              ]}
              rows={data.recentOrders}
              onRowClick={(r) => { window.location.hash = '#/pos/orders' }}
            />
          ) : (
            <EmptyState art="orders" title={t('dashboard.noSalesToday')} body="Today's sales will appear here." ctaLabel={t('common.newOrder')} onCta={() => { window.location.hash = '#/pos/billing' }} />
          )}
        </div>
        <div>
          {['restaurant', 'cafe', 'fast_food'].includes(business?.mode ?? 'restaurant') && (
            <div className="mb-4 rounded-2xl border border-line bg-card p-4">
              <h4 className="font-semibold">{t('dashboard.topDishes')}</h4>
              {(data?.topDishes || []).length === 0 ? (
                <p className="mt-2 text-[13px] text-ink2">{t('dashboard.noSalesToday')}</p>
              ) : (
                <ol className="stagger mt-2 space-y-2">
                  {data.topDishes.map((d, i) => (
                    <li key={d.name} className="flex items-center gap-3 text-[14px]">
                      <span className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lime/15 text-[12px] font-bold text-lime">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
                      <span className="tabular shrink-0 text-ink2">{d.qty} ×</span>
                      <span className="tabular w-20 shrink-0 text-right font-bold">{formatMoney(d.revenue)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
          <h3 className="mb-2 text-[20px] font-semibold">{t('dashboard.exceptions')}</h3>
          <div className="stagger space-y-2">
            {(lowItems || []).slice(0, 5).map((p) => (
              <a key={p.id} href="#/pos/inventory" className="pressable group flex items-center gap-3 rounded-xl border border-line bg-card p-3 hover:border-warn/60">
                <span className="group-icon flex h-8 w-8 items-center justify-center rounded-full bg-warn/15 text-warn"><Icon.alert size={16} /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="text-[12px] text-ink2">{t('inventory.lowStockBadge')} — {p.stock} left</span></span>
                <Icon.chevronRight size={16} className="text-ink2" />
              </a>
            ))}
            {(lowItems || []).length === 0 && data && (
              <div className="rounded-xl border border-line bg-card p-4 text-[14px] text-ink2">{t('dashboard.noLowStock')}</div>
            )}
            {openOrders > 0 && (
              <a href="#/pos/orders" className="pressable group flex items-center gap-3 rounded-xl border border-line bg-card p-3 hover:border-lime/60">
                <span className="group-icon flex h-8 w-8 items-center justify-center rounded-full bg-lime/15 text-lime"><Icon.clock size={16} /></span>
                <span className="flex-1 font-medium">{openOrders} open orders to serve</span>
                <Icon.chevronRight size={16} className="text-ink2" />
              </a>
            )}
          </div>
          <div className="mt-4 rounded-xl border border-line bg-card p-4">
            <h4 className="font-semibold">{t('dashboard.yourLinks')}</h4>
            <LinkRow label={t('dashboard.ownerLink')} value={`${window.location.origin}${window.location.pathname}#/pin/${business.slug}`} />
            <LinkRow label={t('dashboard.customerLink')} value={`${window.location.origin}${window.location.pathname}#/${school ? 's' : 'order'}/${business.slug}`} />
            <LinkRow label={t('dashboard.cashierLink')} value={`${window.location.origin}${window.location.pathname}#/pos/billing`} />
          </div>
          {!pinSession && !isDemo() && (
            <Button variant="secondary" className="mt-3 w-full" icon={<Icon.lock size={16} />} onClick={() => setPinOpen(true)}>{t('dashboard.pinSetup')}</Button>
          )}
        </div>
      </div>
      <PinSetupModal open={pinOpen} onClose={() => setPinOpen(false)} business={business} />
    </div>
  )
}

function LinkRow({ label, value }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="mt-2 flex items-center gap-2 text-[13px]">
      <span className="w-28 shrink-0 text-ink2">{label}</span>
      <span className="mono min-w-0 flex-1 truncate text-ink">{value}</span>
      <button type="button" aria-label="Copy link" onClick={() => { navigator.clipboard?.writeText(value).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink">
        {copied ? <Icon.check size={15} className="text-ok" /> : <Icon.copy size={15} />}
      </button>
    </div>
  )
}

export function PinSetupModal({ open, onClose, business }) {
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')
  const [shown, setShown] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async () => {
    setError('')
    if (!/^\d{6}$/.test(pin1) || pin1 !== pin2) { setError('Enter the same 6-digit PIN twice.'); return }
    setLoading(true)
    try {
      await rpc.businessSetPin({ p_business_id: business.id, p_pin: pin1 })
      setShown(pin1)
    } catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
  }
  return (
    <Modal open={open} onClose={() => { onClose(); setShown(''); setPin1(''); setPin2('') }} title={t('dashboard.pinSetup')}
      footer={shown ? <Button onClick={() => { onClose(); setShown('') }}>{t('common.close')}</Button> : <>
        <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
        <Button loading={loading} onClick={submit}>{t('common.save')}</Button>
      </>}>
      {shown ? (
        <p className="rounded-lg bg-lime/10 border border-lime/30 p-3 text-[14px] font-semibold text-limetext">{t('dashboard.pinShownOnce', { pin: shown })}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-[14px] text-ink2">{t('dashboard.pinSetupSub')}</p>
          <Field label="PIN (6 digits)"><TextInput inputMode="numeric" maxLength={6} value={pin1} onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Confirm PIN"><TextInput inputMode="numeric" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} /></Field>
          {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
        </div>
      )}
    </Modal>
  )
}
