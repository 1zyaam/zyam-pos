// ZYAM POS v2 — Orders list (latest 100) + tabs + inline Receipt detail + Payment Received.
import { useEffect, useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { listOrders, voidOrder, recordPayment } from '../../lib/data.js'
import { PageHeader } from '../../components/chrome.jsx'
import { Table, StatusPill, orderStatusTone } from '../../components/Table.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, ConfirmModal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Receipt } from '../../components/Receipt.jsx'
import { TableSkeleton, pushToast } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { PinBlocked, usePinBlocked, useList } from './shared.jsx'

const TABS = [
  ['all', 'tabAll'], ['running', 'tabRunning'], ['completed', 'tabCompleted'],
  ['bill', 'tabBillPending'], ['payment', 'tabPaymentPending'], ['online', 'tabOnline'], ['delivery', 'tabDelivery'],
]

export default function Orders({ business }) {
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [detail, setDetail] = useState(null)
  const [voidTarget, setVoidTarget] = useState(null)
  const [settle, setSettle] = useState(null)
  const { rows, setRows } = useList(() => business ? listOrders(business.id, 100) : Promise.resolve([]), [business?.id])
  const pinBlocked = usePinBlocked()

  const filtered = useMemo(() => {
    let list = rows || []
    const q = search.trim().toLowerCase()
    if (q) list = list.filter((o) => String(o.order_no).includes(q) || (o.customer_name || '').toLowerCase().includes(q) || (o.waiter_name || '').toLowerCase().includes(q) || (o.rider_name || '').toLowerCase().includes(q))
    if (tab === 'running') list = list.filter((o) => o.status === 'open' && o.type === 'dinein')
    if (tab === 'completed') list = list.filter((o) => o.status === 'paid')
    if (tab === 'bill') list = list.filter((o) => o.status === 'open' && o.type !== 'dinein')
    if (tab === 'payment') list = list.filter((o) => o.type === 'whatsapp' && o.payment_method && !o.payment_received && o.status !== 'voided')
    if (tab === 'online') list = list.filter((o) => o.type === 'whatsapp')
    if (tab === 'delivery') list = list.filter((o) => o.type === 'delivery')
    return list
  }, [rows, tab, search])

  if (pinBlocked) return <PinBlocked message={t('reports.pinBlocked')} />
  return (
    <div>
      <PageHeader title={t('orders.title')} description={`${filtered.length} orders`} />
      <div className="mb-3 flex flex-wrap gap-2">
        {TABS.map(([id, key]) => (
          <button key={id} type="button" onClick={() => setTab(id)}
            className={`pressable h-9 cursor-pointer rounded-full px-3.5 text-[13px] font-semibold ${tab === id ? 'bg-lime text-limeink' : 'border border-line bg-card text-ink'}`}>
            {t(`orders.${key}`)}
          </button>
        ))}
      </div>
      <div className="relative mb-3 max-w-md">
        <Icon.search size={18} className="absolute top-3.5 left-3 text-ink2" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('orders.searchPh')} className="h-11 w-full pl-10" />
      </div>
      {!rows && <TableSkeleton />}
      {rows && (
        <Table
          columns={[
            { key: 'order_no', label: '#', render: (r) => `#${r.order_no}` },
            { key: 'customer', label: t('orders.customerName'), render: (r) => r.customer_name || '—' },
            { key: 'items', label: 'Items', render: (r) => (r.items || r.order_items || []).length },
            { key: 'total', label: t('common.total'), numeric: true, render: (r) => formatMoney(r.total) },
            { key: 'rider', label: t('orders.rider'), render: (r) => r.rider_name || '—' },
            { key: 'method', label: t('common.method'), render: (r) => r.payment_method || '—' },
            { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={orderStatusTone(r.status)}>{r.status}</StatusPill> },
            { key: 'date', label: t('common.date'), render: (r) => formatDate(r.created_at) },
          ]}
          rows={filtered}
          onRowClick={(r) => setDetail(r)}
        />
      )}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `Order #${detail.order_no}` : ''}
        footer={detail ? <>
          {detail.type === 'whatsapp' && detail.payment_method && !detail.payment_received && detail.status !== 'voided' && (
            <Button variant="secondary" onClick={() => { setSettle(detail); }}>{t('orders.paymentReceived')}</Button>
          )}
          {detail.status !== 'voided' && <Button variant="danger" onClick={() => { setVoidTarget(detail); setDetail(null) }}>{t('billing.voidOrder')}</Button>}
          <Button onClick={() => setDetail(null)}>{t('common.close')}</Button>
        </> : null}>
        {detail && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-[13px]">
              <StatusPill tone={detail.payment_proof_status === 'received' ? 'green' : detail.payment_proof_status === 'sent' ? 'amber' : 'grey'}>
                {detail.payment_proof_status === 'received' ? t('orders.proofReceived') : detail.payment_proof_status === 'sent' ? t('orders.proofSent') : t('orders.proofNone')}
              </StatusPill>
              {detail.customer_phone && <span className="text-ink2">{detail.customer_phone}</span>}
              {detail.delivery_address && <span className="text-ink2">{detail.delivery_address}</span>}
              {detail.rider_name && <span className="text-ink2">Rider: {detail.rider_name}</span>}
            </div>
            <Receipt order={detail} business={business} onPrint={() => window.print()} />
          </div>
        )}
      </Modal>
      <SettleModal order={settle} business={business} onClose={() => setSettle(null)} onDone={(updated) => {
        setRows((rs) => rs.map((x) => x.id === updated.id ? { ...x, status: 'paid', payment_received: true } : x))
        setSettle(null); setDetail(null); pushToast(t('orders.paymentReceived'))
      }} />
      <ConfirmModal open={!!voidTarget} onClose={() => setVoidTarget(null)}
        onConfirm={async () => { await voidOrder(business.id, voidTarget.id); setRows((rs) => rs.map((x) => x.id === voidTarget.id ? { ...x, status: 'voided' } : x)); pushToast('Order voided — stock restored.') }}
        title={t('billing.voidOrder')} body={t('billing.voidConfirm')} confirmLabel={t('billing.voidOrder')} danger />
    </div>
  )
}

function SettleModal({ order, business, onClose, onDone }) {
  const [amount, setAmount] = useState(order ? order.total : 0)
  const [method, setMethod] = useState(order?.payment_method || 'cash')
  const [loading, setLoading] = useState(false)
  // Same mounted-but-null pattern as CollectModal: reset per order.
  useEffect(() => {
    if (order) { setAmount(order.total); setMethod(order.payment_method || 'cash'); setLoading(false) }
  }, [order?.id])
  if (!order) return null
  return (
    <Modal open onClose={onClose} title={`${t('billing.settleBalance')} — #${order.order_no}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
        <Button loading={loading} onClick={async () => {
          setLoading(true)
          try { const updated = await recordPayment(business.id, order.id, Number(amount), method); onDone(updated || { ...order, status: 'paid' }) }
          catch (e) { pushToast(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
        }}>{t('orders.paymentReceived')}</Button>
      </>}>
      <div className="space-y-3">
        <Field label={t('common.amount')}><TextInput type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label={t('common.method')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {['cash', 'card', 'jazzcash', 'easypaisa', 'raast'].map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
        </Field>
      </div>
    </Modal>
  )
}
