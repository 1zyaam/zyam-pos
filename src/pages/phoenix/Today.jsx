// ZYAM POS v4 — Studio: Today. Greeting + KPIs + 7-day chart + due today +
// today's orders + sales by item + low stock. All computed from the store.
import { useMemo } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { BarChart } from '../../components/charts.jsx'
import { CountUp, pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxKpiRow } from '../../components/phx.jsx'
import { TODAY, last7Days, salesByItem, OrderCard, money } from './studio-shared.jsx'

export default function Today() {
  const { store, update, summary } = usePhxStore()
  const orders = store.orders
  const settings = store.settings
  const hour = new Date().getHours()
  const greet = hour < 12 ? t('phx.today.morning') : hour < 17 ? t('phx.today.afternoon') : t('phx.today.evening')
  const owner = store.staff.find((s) => s.role === 'owner')?.name || 'Wajid Ali'
  const days = useMemo(() => last7Days(orders), [orders])
  const byItem = useMemo(() => salesByItem(orders.filter((o) => o.date >= days[0].date)), [orders, days])
  const todayOrders = orders.filter((o) => o.date === TODAY)
  const tomorrow = orders.filter((o) => o.date === '2026-12-04')
  const online = todayOrders.filter((o) => o.channel === 'website' || o.channel === 'whatsapp')
  const onlineSales = online.reduce((s, o) => s + o.total, 0)
  const partnerOrders = todayOrders.filter((o) => o.maker === 'partner')
  const partnerMargin = partnerOrders.reduce((s, o) => s + Math.round(o.total * 0.15), 0)
  const lowStock = store.products.filter((p) => p.type === 'ready' && p.stock <= p.lowStockAt)
  const dueToday = todayOrders.filter((o) => o.status !== 'delivered')
  const spark = days.map((d) => d.sales)

  return (
    <div>
      <PhxPageHead
        title={`${greet}, ${owner}`}
        subtitle={`${formatDate(new Date(`${TODAY}T12:00:00`))} · ${t('phx.today.subtitle')}`}
        icon={Icon.home} live
        actions={<Button icon={<Icon.plus size={16} />} onClick={() => { window.location.hash = '#/pos/phx/orders/new' }}>{t('phx.studio.newOrder')}</Button>}
      />
      <PhxKpiRow stats={[
        { label: t('phx.today.salesToday'), value: summary.salesToday, money: true, hero: true, icon: <Icon.wallet size={18} />, sub: `${t('phx.today.cashInDrawer')}: ${money(summary.collectedToday)}`, sparkData: spark },
        { label: t('phx.today.online'), value: onlineSales, money: true, icon: <Icon.globe size={18} />, sub: `${online.length} ${t('phx.today.onlineSub')}`, sparkData: spark },
        { label: t('phx.today.outlets'), value: store.outlets.length, icon: <Icon.cart size={18} />, sub: `${store.outlets.length} ${t('phx.today.outletsSub')}` },
        { label: t('phx.today.partners'), value: partnerMargin, money: true, icon: <Icon.users size={18} />, sub: `${partnerOrders.length} ${t('phx.today.partnersSub')}` },
        { label: t('phx.today.toCollect'), value: summary.toCollect, money: true, icon: <Icon.receipt size={18} />, sub: `${store.customers.filter((c) => (c.balance || 0) > 0).length} ${t('phx.today.toCollectSub')}` },
      ]} />
      <div className="stagger grid gap-4 lg:grid-cols-3">
        <PhxCard title={t('phx.today.salesLast7')} className="lg:col-span-2">
          <BarChart data={days.map((d) => ({ label: d.label, value: d.sales }))} />
          <p className="mt-2 text-[13px] text-ink2">
            {t('phx.today.salesMonth')}: <span className="tabular font-bold text-ink"><CountUp value={summary.salesMonth} money /></span>
            {' · '}{t('phx.today.target')}: {formatMoney(settings.salesTarget)}
            {' · '}{t('phx.today.newOrders')}: {summary.newOrdersToday} · {t('phx.today.itemsSold')}: {summary.itemsSold}
          </p>
        </PhxCard>
        <PhxCard title={t('phx.today.dueToday')} icon={undefined}>
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-xl bg-elevated p-3">
              <span className="flex items-center gap-2 text-[14px] font-medium"><Icon.clock size={16} className="text-lime" />{t('phx.today.todayCount')}</span>
              <span className="tabular text-[16px] font-bold"><CountUp value={dueToday.length} /></span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-elevated p-3">
              <span className="flex items-center gap-2 text-[14px] font-medium"><Icon.clock size={16} className="text-lime" />{t('phx.today.tomorrowCount')}</span>
              <span className="tabular text-[16px] font-bold"><CountUp value={tomorrow.length} /></span>
            </div>
            {dueToday.length === 0 && tomorrow.length === 0 && (
              <p className="rounded-xl border border-dashed border-line p-4 text-center text-[13px] text-ink2">
                <span className="block font-semibold text-ink">{t('phx.today.calmDay')}</span>{t('phx.today.nothingDue')}
              </p>
            )}
          </div>
        </PhxCard>
      </div>
      <div className="stagger mt-4 grid gap-4 lg:grid-cols-3">
        <PhxCard title={t('phx.today.todaysOrders')} className="lg:col-span-2"
          actions={<Button variant="secondary" size="s" onClick={() => { window.location.hash = '#/pos/phx/orders' }}>{t('phx.today.viewAllOrders')}</Button>}>
          {todayOrders.length ? (
            <div className="stagger grid gap-2 sm:grid-cols-2">
              {todayOrders.map((o) => (
                <OrderCard key={o.id} order={o} onAdvance={(ord, next) => { update('orders', ord.id, { status: next }); pushToast(t('phx.kanban.moved'), { success: true }) }} />
              ))}
            </div>
          ) : (
            <PhxEmpty kind="orders" title={t('phx.today.noOrdersToday')} body={t('phx.today.noOrdersBody')}
              ctaLabel={t('phx.studio.newOrder')} onCta={() => { window.location.hash = '#/pos/phx/orders/new' }} />
          )}
        </PhxCard>
        <div className="space-y-4">
          <PhxCard title={t('phx.today.salesByItem')}>
            {byItem.length ? (
              <ul className="space-y-2">
                {byItem.slice(0, 5).map((it) => (
                  <li key={it.name} className="flex items-center justify-between gap-2 text-[14px]">
                    <span className="min-w-0 truncate">{it.name} <span className="text-ink2">×{it.qty}</span></span>
                    <span className="tabular shrink-0 font-semibold">{money(it.sales)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[14px] text-ink2">{t('phx.today.noSalesYet')}</p>}
          </PhxCard>
          <PhxCard title={t('phx.today.almostOut')}
            actions={<Button variant="secondary" size="s" icon={<Icon.plus size={14} />} onClick={() => { window.location.hash = '#/pos/phx/products' }}>{t('phx.today.addProducts')}</Button>}>
            {lowStock.length ? (
              <ul className="space-y-2">
                {lowStock.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 text-[14px]">
                    <span className="flex min-w-0 items-center gap-2 truncate"><Icon.alert size={15} className="shrink-0 text-warn" />{p.name}</span>
                    <span className="tabular shrink-0 font-semibold text-warn">{p.stock} {t('phx.counter.stockLeft')}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[14px] text-ink2"><span className="font-semibold text-ok">{t('phx.today.allStocked')}</span> — {t('phx.today.noLowStock')}</p>}
          </PhxCard>
        </div>
      </div>
      <div className="stagger mt-4 grid gap-4 sm:grid-cols-2">
        <PhxCard title={t('phx.today.cafesShops')}>
          {store.outlets.length ? (
            <ul className="space-y-2">
              {store.outlets.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2 text-[14px]">
                  <span className="flex items-center gap-2"><Icon.cart size={15} className="text-lime" />{o.name} <span className="text-ink2">· {o.type}</span></span>
                  <span className="tabular font-semibold">{o.commission}%</span>
                </li>
              ))}
            </ul>
          ) : <PhxEmpty kind="customers" title={t('phx.outlets.noOutlets')} body={t('phx.outlets.noOutletsBody')} />}
        </PhxCard>
        <PhxCard title={t('phx.today.partnersDue')}>
          {store.partners.length ? (
            <ul className="space-y-2">
              {store.partners.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 text-[14px]">
                  <span className="flex items-center gap-2"><Icon.users size={15} className="text-lime" />{p.name}</span>
                  <span className="tabular font-semibold">{money(p.stillToPay)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[14px] text-ink2">{t('phx.partners.noPartners')}</p>}
          <p className="mt-3 text-[13px] text-ink2">{t('phx.today.partnersDueSub')}: <span className="tabular font-bold text-ink">{money(store.partners.reduce((s, p) => s + (p.stillToPay || 0), 0))}</span></p>
        </PhxCard>
      </div>
    </div>
  )
}
