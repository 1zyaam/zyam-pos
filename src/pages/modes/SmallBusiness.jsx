// ZYAM POS v4 — Small Business POS (master list): order board with
// advances & delivery, café stock, visits & khata, partner baker margins.
import { useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, CollectModal, useModeStore, formatMoney as fm, localToday } from './shared.jsx'

export default function SmallBusiness() {
  const [store, update] = useModeStore()
  const [tab, setTab] = useState('orders')
  const tabs = [
    { id: 'orders', label: t('mx.small.orders'), icon: Icon.receipt, count: (store.smallOrders || []).filter((o) => o.status !== 'delivered').length },
    { id: 'stock', label: t('mx.small.stock'), icon: Icon.box },
    { id: 'visits', label: t('mx.small.visits'), icon: Icon.users },
    { id: 'partners', label: t('mx.small.partners'), icon: Icon.users },
  ]
  return (
    <ModeShell title={t('mx.small.title')} sub={t('mx.small.sub')} icon={<Icon.box size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      <ModeStats stats={[
        { label: t('mx.small.openOrders'), icon: <Icon.receipt size={18} />, value: (store.smallOrders || []).filter((o) => o.status !== 'delivered').length },
        { label: t('mx.small.advancesHeld'), icon: <Icon.wallet size={18} />, value: (store.smallOrders || []).filter((o) => o.status !== 'delivered').reduce((a, o) => a + (o.advance || 0), 0), money: true },
        { label: t('mx.small.balancesDue'), icon: <Icon.wallet size={18} />, value: (store.smallOrders || []).reduce((a, o) => a + (o.balance || 0), 0), money: true },
        { label: t('mx.small.partnerMargin'), icon: <Icon.chart size={18} />, value: (store.smallPartners || []).reduce((a, p) => a + (p.margin || 0), 0), money: true },
      ]} />
      {tab === 'orders' && <OrdersTab store={store} update={update} />}
      {tab === 'stock' && (
        <Crud collection="smallStock" rows={store.smallStock}
          columns={[
            { key: 'name', label: t('mx.small.item') },
            { key: 'stock', label: t('mx.small.stock'), numeric: true, render: (r) => <b className={(r.stock || 0) <= 3 ? 'text-bad' : ''}>{r.stock}</b> },
            { key: 'unit', label: t('mx.small.unit') },
          ]}
          fields={[
            { key: 'name', label: t('mx.small.item'), required: true },
            { key: 'stock', label: t('mx.small.stock'), type: 'number' },
            { key: 'unit', label: t('mx.small.unit'), type: 'select', options: ['bag', 'tray', 'kg', 'piece'] },
          ]}
          addLabel={t('mx.small.addStock')} defaults={{ stock: 0 }} />
      )}
      {tab === 'visits' && (
        <Crud collection="smallVisits" rows={store.smallVisits}
          columns={[
            { key: 'customer', label: t('mx.small.customer') },
            { key: 'date', label: t('common.date') },
            { key: 'note', label: t('mx.small.note') },
            { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          ]}
          fields={[
            { key: 'customer', label: t('mx.small.customer'), required: true },
            { key: 'date', label: t('common.date'), type: 'date', required: true },
            { key: 'note', label: t('mx.small.note') },
            { key: 'balance', label: t('common.balance'), type: 'number' },
          ]}
          addLabel={t('mx.small.addVisit')} defaults={{ date: localToday(), balance: 0 }}
          actions={[{ label: t('mx.small.clearBalance'), when: (r) => (r.balance || 0) > 0, onClick: (r, update2) => {
            update2((s) => { const x = (s.smallVisits || []).find((v) => v.id === r.id); if (x) x.balance = 0 })
            pushToast(t('common.saved'), { success: true })
          } }]} />
      )}
      {tab === 'partners' && (
        <Crud collection="smallPartners" rows={store.smallPartners}
          columns={[
            { key: 'name', label: t('mx.small.partner') },
            { key: 'share', label: t('mx.small.share'), numeric: true, render: (r) => `${r.share}%` },
            { key: 'orders', label: t('mx.small.orders'), numeric: true },
            { key: 'margin', label: t('mx.small.margin'), numeric: true, render: (r) => fm(r.margin) },
          ]}
          fields={[
            { key: 'name', label: t('mx.small.partner'), required: true },
            { key: 'share', label: t('mx.small.share'), type: 'number' },
            { key: 'orders', label: t('mx.small.orders'), type: 'number' },
            { key: 'margin', label: t('mx.small.margin'), type: 'number' },
          ]}
          addLabel={t('mx.small.addPartner')} defaults={{ share: 0, orders: 0, margin: 0 }} />
      )}
    </ModeShell>
  )
}

function OrdersTab({ store, update }) {
  const [collect, setCollect] = useState(null)
  return (
    <div>
      <Crud collection="smallOrders" rows={store.smallOrders}
        columns={[
          { key: 'customer', label: t('mx.small.customer') },
          { key: 'phone', label: t('common.phone') },
          { key: 'item', label: t('mx.small.item') },
          { key: 'advance', label: t('mx.small.advance'), numeric: true, render: (r) => fm(r.advance) },
          { key: 'total', label: t('common.total'), numeric: true, render: (r) => fm(r.total) },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          { key: 'delivery', label: t('mx.small.delivery') },
          { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'delivered' ? 'green' : r.status === 'ready' ? 'amber' : 'grey'}>{r.status}</StatusPill> },
        ]}
        fields={[
          { key: 'customer', label: t('mx.small.customer'), required: true },
          { key: 'phone', label: t('common.phone') },
          { key: 'item', label: t('mx.small.item'), required: true },
          { key: 'advance', label: t('mx.small.advance'), type: 'number' },
          { key: 'total', label: t('common.total'), type: 'number', required: true },
          { key: 'delivery', label: t('mx.small.delivery'), type: 'date' },
          { key: 'status', label: t('common.status'), type: 'select', options: ['in-progress', 'ready', 'delivered'] },
        ]}
        addLabel={t('mx.small.addOrder')} defaults={{ delivery: localToday(), status: 'in-progress' }}
        onAdded={(item) => {
          // Balance starts as total − advance (advance is the first payment).
          update((s) => {
            const x = (s.smallOrders || []).find((o) => o.id === item.id)
            if (x) x.balance = Math.max(0, (x.total || 0) - (x.advance || 0))
          })
        }}
        actions={[
          { label: t('mx.small.markReady'), when: (r) => r.status === 'in-progress', onClick: (r, update2) => {
            update2((s) => { const x = (s.smallOrders || []).find((o) => o.id === r.id); if (x) x.status = 'ready' })
          } },
          { label: t('mx.small.markDelivered'), when: (r) => r.status === 'ready', onClick: (r, update2) => {
            update2((s) => { const x = (s.smallOrders || []).find((o) => o.id === r.id); if (x) x.status = 'delivered' })
            pushToast(t('common.saved'), { success: true })
          } },
          { label: t('mx.collect'), when: (r) => (r.balance || 0) > 0, onClick: (r) => setCollect(r) },
        ]} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.collect')} — ${collect?.customer || ''} · ${collect?.item || ''}`}
        balance={collect?.balance || 0}
        onCollect={(amount) => {
          update((s) => {
            const o = (s.smallOrders || []).find((x) => x.id === collect.id)
            if (o) { o.balance -= amount; if (o.balance <= 0) o.balance = 0 }
          })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
    </div>
  )
}
