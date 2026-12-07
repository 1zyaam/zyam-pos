// ZYAM POS v4 — Restaurant POS System Two (BizPOS-style, master list):
// Walk In / Take Away / Delivery, photo menu, auto order confirm,
// receipt + KOT auto print, petty cash accounts, online order approval
// workflow, live ETA, AI stock forecast.
// AI STOCK FORECAST IS MARKED VERIFY PENDING (master list): the video
// frames did not clearly show it. The table below is a velocity-based
// estimate from real sales data — it is labelled as such and must NOT be
// presented as a confirmed AI forecast.
// Owner + Customer sides are THE SAME as System One; only the POS differs.
// No separate waiter account/tab in either system.
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { Icon, foodIconFor } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, useModeStore, formatMoney as fm, localToday } from './shared.jsx'

const ETA_STEPS = ['15 min', '25 min', '35 min', '45 min', '60 min']

export default function RestaurantTwo() {
  const [store, update, add] = useModeStore()
  const [tab, setTab] = useState('orderTypes')
  const [autoConfirm, setAutoConfirm] = useState(true)
  const [autoPrint, setAutoPrint] = useState(true)
  const pending = (store.onlineOrders || []).filter((o) => o.status === 'pending').length
  const tabs = [
    { id: 'orderTypes', label: t('mx.rest2.orderTypes'), icon: Icon.cart },
    { id: 'approval', label: t('mx.rest2.approval'), icon: Icon.check, count: pending },
    { id: 'petty', label: t('mx.rest2.pettyCash'), icon: Icon.wallet },
    { id: 'eta', label: t('mx.rest2.liveEta'), icon: Icon.clock },
    { id: 'forecast', label: t('mx.rest2.forecast'), icon: Icon.chart },
  ]
  return (
    <ModeShell title={t('mx.rest2.title')} sub={t('mx.rest2.sub')} icon={<Icon.cart size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      <ModeStats stats={[
        { label: t('mx.rest2.pendingApproval'), icon: <Icon.clock size={18} />, value: pending },
        { label: t('mx.rest2.approvedToday'), icon: <Icon.check size={18} />, value: (store.onlineOrders || []).filter((o) => o.status === 'approved').length },
        { label: t('mx.rest2.pettyBalance'), icon: <Icon.wallet size={18} />, value: (store.pettyCash || []).reduce((a, p) => a + (p.balance || 0), 0), money: true },
        { label: t('mx.rest2.liveOrders'), icon: <Icon.bike size={18} />, value: (store.onlineOrders || []).filter((o) => o.status === 'approved' || o.status === 'pending').length },
      ]} />
      {tab === 'orderTypes' && <OrderTypesTab store={store} autoConfirm={autoConfirm} setAutoConfirm={setAutoConfirm} autoPrint={autoPrint} setAutoPrint={setAutoPrint} />}
      {tab === 'approval' && <ApprovalTab store={store} update={update} add={add} autoConfirm={autoConfirm} autoPrint={autoPrint} />}
      {tab === 'petty' && <PettyTab store={store} update={update} />}
      {tab === 'eta' && <EtaTab store={store} update={update} />}
      {tab === 'forecast' && <ForecastTab store={store} />}
    </ModeShell>
  )
}

function OrderTypesTab({ store, autoConfirm, setAutoConfirm, autoPrint, setAutoPrint }) {
  const [type, setType] = useState('walkin')
  const types = [
    { id: 'walkin', label: t('mx.rest2.walkIn'), icon: Icon.home },
    { id: 'takeaway', label: t('mx.rest2.takeAway'), icon: Icon.cart },
    { id: 'delivery', label: t('mx.rest2.delivery'), icon: Icon.bike },
  ]
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {types.map((x) => {
          const Ico = x.icon
          return (
            <button key={x.id} type="button" onClick={() => setType(x.id)}
              className={`flex h-12 cursor-pointer items-center gap-2 rounded-xl px-5 text-[15px] font-semibold ${type === x.id ? 'bg-lime text-limeink' : 'border border-line bg-card text-ink hover:border-lime/60'}`}>
              <Ico size={18} /> {x.label}
            </button>
          )
        })}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-card p-4">
        <Toggle checked={autoConfirm} label={t('mx.rest2.autoConfirm')} onChange={setAutoConfirm} />
        <span className="text-[14px] font-medium">{t('mx.rest2.autoConfirm')}</span>
        <span className="text-[13px] text-ink2">{t('mx.rest2.autoConfirmNote')}</span>
        <span className="flex-1" />
        <Toggle checked={autoPrint} label={t('mx.rest2.autoPrint')} onChange={setAutoPrint} />
        <span className="text-[14px] font-medium">{t('mx.rest2.autoPrint')}</span>
      </div>
      <h3 className="mb-3 font-semibold">{t('mx.rest2.photoMenu')} — {types.find((x) => x.id === type)?.label}</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(store.products || []).slice(0, 8).map((p) => {
          const Ico = foodIconFor(p)
          return (
            <button key={p.id} type="button" onClick={() => { window.location.hash = '#/pos/billing' }}
              className="cursor-pointer rounded-2xl border border-line bg-card p-4 text-left hover:border-lime/60">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lime/15 text-lime"><Ico size={30} /></span>
              <span className="mt-3 block font-semibold">{p.name}</span>
              <span className="mt-0.5 block text-[13px] text-ink2">{p.category}</span>
              <span className="tabular mt-1 block font-bold text-limetext">{formatMoney(p.price)}</span>
            </button>
          )
        })}
      </div>
      <p className="mt-3 text-[13px] text-ink2">{t('mx.rest2.photoMenuNote')}</p>
    </div>
  )
}

function ApprovalTab({ store, update, add, autoConfirm, autoPrint }) {
  const simulate = () => {
    const order = add('onlineOrders', {
      customer: 'New Website Customer', phone: '0300 0000000', type: 'delivery',
      items: 'Chicken Biryani × 1, Cold Drink (345ml) × 2', total: 550,
      status: autoConfirm ? 'approved' : 'pending', eta: '45 min', placedAt: new Date().toISOString(),
    })
    pushToast(autoConfirm ? t('mx.rest2.autoApproved') : t('mx.rest2.needsApproval'), { success: autoConfirm })
    if (autoConfirm && autoPrint) pushToast(t('mx.rest2.printed'), { success: true })
    return order
  }
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[14px] text-ink2">{t('mx.rest2.approvalNote')}</p>
        <Button variant="secondary" icon={<Icon.plus size={16} />} onClick={simulate}>{t('mx.rest2.simulateOrder')}</Button>
      </div>
      <Table
        columns={[
          { key: 'customer', label: t('mx.rest2.customer') },
          { key: 'phone', label: t('common.phone') },
          { key: 'type', label: t('mx.rest2.orderType') },
          { key: 'items', label: t('mx.rest2.items') },
          { key: 'total', label: t('common.total'), numeric: true, render: (r) => fm(r.total) },
          { key: 'eta', label: t('mx.rest2.eta') },
          { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'amber'}>{r.status}</StatusPill> },
          { key: 'action', label: '', render: (r) => r.status === 'pending' ? (
            <span className="flex gap-1.5">
              <Button size="s" onClick={() => {
                update((s) => { const x = (s.onlineOrders || []).find((o) => o.id === r.id); if (x) x.status = 'approved' })
                pushToast(t('mx.rest2.approved'), { success: true })
                if (autoPrint) pushToast(t('mx.rest2.printed'), { success: true })
              }}>{t('mx.rest2.approve')}</Button>
              <Button size="s" variant="secondary" onClick={() => {
                update((s) => { const x = (s.onlineOrders || []).find((o) => o.id === r.id); if (x) x.status = 'rejected' })
              }}>{t('mx.rest2.reject')}</Button>
            </span>
          ) : null },
        ]}
        rows={store.onlineOrders || []} />
    </div>
  )
}

function PettyTab({ store, update }) {
  return (
    <div className="space-y-6">
      <Crud collection="pettyCash" rows={store.pettyCash}
        columns={[
          { key: 'account', label: t('mx.rest2.account') },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
        ]}
        fields={[
          { key: 'account', label: t('mx.rest2.account'), required: true },
          { key: 'balance', label: t('common.balance'), type: 'number' },
        ]}
        addLabel={t('mx.rest2.addAccount')} defaults={{ balance: 0 }} />
      <Crud collection="pettyEntries" rows={store.pettyEntries}
        columns={[
          { key: 'account', label: t('mx.rest2.account') },
          { key: 'type', label: t('mx.rest2.entryType') },
          { key: 'amount', label: t('common.amount'), numeric: true, render: (r) => fm(r.amount) },
          { key: 'note', label: t('common.notes') },
          { key: 'date', label: t('common.date') },
        ]}
        fields={[
          { key: 'account', label: t('mx.rest2.account'), type: 'select', options: (store.pettyCash || []).map((p) => p.account), required: true },
          { key: 'type', label: t('mx.rest2.entryType'), type: 'select', options: ['expense', 'add'] },
          { key: 'amount', label: t('common.amount'), type: 'number', required: true },
          { key: 'note', label: t('common.notes') },
        ]}
        addLabel={t('mx.rest2.addEntry')} defaults={{ date: localToday(), type: 'expense' }}
        onAdded={(item) => {
          update((s) => {
            const acc = (s.pettyCash || []).find((p) => p.account === item.account)
            if (acc) acc.balance = (acc.balance || 0) + (item.type === 'add' ? item.amount : -item.amount)
          })
        }} />
    </div>
  )
}

function EtaTab({ store, update }) {
  const live = (store.onlineOrders || []).filter((o) => o.status === 'approved' || o.status === 'pending')
  return (
    <div>
      <p className="mb-3 rounded-xl border border-line bg-card p-3 text-[13px] text-ink2">{t('mx.rest2.etaNote')}</p>
      <Table
        columns={[
          { key: 'customer', label: t('mx.rest2.customer') },
          { key: 'type', label: t('mx.rest2.orderType') },
          { key: 'items', label: t('mx.rest2.items') },
          { key: 'eta', label: t('mx.rest2.eta'), render: (r) => <b className="tabular">{r.eta}</b> },
          { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'approved' ? 'green' : 'amber'}>{r.status}</StatusPill> },
          { key: 'action', label: '', render: (r) => (
            <span className="flex gap-1.5">
              <Button size="s" variant="secondary" onClick={() => {
                update((s) => {
                  const x = (s.onlineOrders || []).find((o) => o.id === r.id)
                  if (x) { const i = ETA_STEPS.indexOf(x.eta); x.eta = ETA_STEPS[Math.min(ETA_STEPS.length - 1, i + 1)] }
                })
              }}>{t('mx.rest2.etaPlus10')}</Button>
              <Button size="s" onClick={() => {
                update((s) => { const x = (s.onlineOrders || []).find((o) => o.id === r.id); if (x) x.status = 'delivered' })
                pushToast(t('common.saved'), { success: true })
              }}>{t('mx.rest2.markDelivered')}</Button>
            </span>
          ) },
        ]}
        rows={live} />
      {live.length === 0 && <p className="mt-3 text-[14px] text-ink2">{t('common.noData')}</p>}
    </div>
  )
}

function ForecastTab({ store }) {
  // Velocity estimate from real demo sales (same idea as BackOffice.jsx):
  // units sold in the last 7 days → daily rate → days of stock left.
  const rows = useMemo(() => {
    const today = localToday()
    const weekAgo = new Date(today)
    weekAgo.setDate(weekAgo.getDate() - 7)
    const sold = {}
    ;(store.orders || []).forEach((o) => {
      if (String(o.created_at || '').slice(0, 10) < weekAgo.toISOString().slice(0, 10)) return
      ;(o.items || o.order_items || []).forEach((l) => {
        sold[l.product_id] = (sold[l.product_id] || 0) + (l.qty || 0)
      })
    })
    return (store.products || []).map((p) => {
      const perDay = (sold[p.id] || 0) / 7
      const daysLeft = perDay > 0 ? Math.floor((p.stock || 0) / perDay) : null
      return { ...p, perDay, daysLeft }
    }).sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999))
  }, [store.orders, store.products])
  return (
    <div>
      <div className="mb-4 rounded-2xl border border-warn/40 bg-warn/10 p-4">
        <p className="font-semibold text-warn">{t('mx.rest2.forecastPending')}</p>
        <p className="mt-1 text-[13px] text-ink2">{t('mx.rest2.forecastPendingNote')}</p>
      </div>
      <Table
        columns={[
          { key: 'name', label: t('mx.rest2.item') },
          { key: 'stock', label: t('mx.rest2.stock'), numeric: true },
          { key: 'perDay', label: t('mx.rest2.soldPerDay'), numeric: true, render: (r) => r.perDay.toFixed(1) },
          { key: 'daysLeft', label: t('mx.rest2.daysLeft'), numeric: true, render: (r) => r.daysLeft == null ? '—' : <b className={r.daysLeft <= 3 ? 'text-bad' : r.daysLeft <= 7 ? 'text-warn' : ''}>{r.daysLeft}</b> },
          { key: 'verdict', label: t('mx.rest2.verdict'), render: (r) => r.daysLeft == null ? t('mx.rest2.noSales') : r.daysLeft <= 3 ? t('mx.rest2.orderNow') : r.daysLeft <= 7 ? t('mx.rest2.orderSoon') : t('mx.rest2.okStock') },
        ]}
        rows={rows} />
    </div>
  )
}
