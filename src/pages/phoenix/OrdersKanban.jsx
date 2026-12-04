// ZYAM POS v4 — Studio: Orders kanban. 5 columns (New → Out & delivered),
// date pills, maker pills, advance-by-button, + New order.
import { useMemo, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxEmpty } from '../../components/phx.jsx'
import { TODAY, ORDER_STATUSES, OrderCard, statusLabel } from './studio-shared.jsx'

export default function OrdersKanban() {
  const { store, update } = usePhxStore()
  const [dateFilter, setDateFilter] = useState('today')
  const [makerFilter, setMakerFilter] = useState('all')
  const orders = useMemo(() => store.orders.filter((o) => {
    if (dateFilter === 'today') {
      const d = new Date(`${TODAY}T12:00:00`)
      const tomorrow = new Date(d); tomorrow.setDate(d.getDate() + 1)
      if (!(o.date === TODAY || o.date === tomorrow.toISOString().slice(0, 10))) return false
    }
    if (dateFilter === 'week') {
      const d = new Date(`${TODAY}T12:00:00`)
      const weekAgo = new Date(d); weekAgo.setDate(d.getDate() - 7)
      if (o.date < weekAgo.toISOString().slice(0, 10)) return false
    }
    if (makerFilter === 'in-house' && o.maker !== 'in-house') return false
    if (makerFilter === 'partners' && o.maker !== 'partner') return false
    return true
  }), [store.orders, dateFilter, makerFilter])

  const advance = (order, next) => {
    update('orders', order.id, { status: next })
    pushToast(t('phx.kanban.moved'), { success: true })
  }
  const pill = (active) => `pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${active ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`

  return (
    <div>
      <PhxPageHead
        title={t('phx.nav.orders')}
        subtitle={t('phx.kanban.subtitle')}
        icon={Icon.receipt}
        actions={<Button icon={<Icon.plus size={16} />} onClick={() => { window.location.hash = '#/pos/phx/orders/new' }}>{t('phx.studio.newOrder')}</Button>}
      />
      <div className="mb-4 flex flex-wrap gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Date">
          {[{ id: 'today', label: t('phx.kanban.dateToday') }, { id: 'week', label: t('phx.kanban.dateWeek') }, { id: 'all', label: t('phx.kanban.dateAll') }].map((p) => (
            <button key={p.id} type="button" onClick={() => setDateFilter(p.id)} className={pill(dateFilter === p.id)}>{p.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Maker">
          {[{ id: 'all', label: t('phx.kanban.makerAll') }, { id: 'in-house', label: t('phx.kanban.makerInHouse') }, { id: 'partners', label: t('phx.kanban.makerPartners') }].map((p) => (
            <button key={p.id} type="button" onClick={() => setMakerFilter(p.id)} className={pill(makerFilter === p.id)}>{p.label}</button>
          ))}
        </div>
      </div>
      <div className="stagger grid items-start gap-3 md:grid-cols-3 xl:grid-cols-5">
        {ORDER_STATUSES.map((status) => {
          const col = orders.filter((o) => o.status === status)
          return (
            <section key={status} className="rounded-2xl border border-line bg-elevated/60 p-3">
              <header className="mb-3 flex items-center justify-between px-1">
                <h2 className="text-[14px] font-bold text-ink">{statusLabel(status)}</h2>
                <span className="tabular rounded-full bg-lime/15 px-2 py-0.5 text-[12px] font-bold text-lime">{col.length}</span>
              </header>
              <div className="space-y-2">
                {col.length ? col.map((o) => <OrderCard key={o.id} order={o} onAdvance={advance} />) : (
                  <div className="rounded-xl border border-dashed border-line bg-card p-4 text-center text-[13px] text-ink2">{t('phx.kanban.nothingHere')}</div>
                )}
              </div>
            </section>
          )
        })}
      </div>
      {orders.length === 0 && (
        <div className="mt-4"><PhxEmpty kind="orders" title={t('phx.kanban.nothingHere')} body={t('phx.today.noOrdersBody')}
          ctaLabel={t('phx.studio.newOrder')} onCta={() => { window.location.hash = '#/pos/phx/orders/new' }} /></div>
      )}
    </div>
  )
}
