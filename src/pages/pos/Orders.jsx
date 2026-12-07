// ZYAM POS v2 — Orders list (latest 100) + tabs + inline Receipt detail + Payment Received.
import { useEffect, useMemo, useState } from 'react'
import { t, formatMoney, formatDate, formatTime } from '../../lib/i18n/index.js'
import { listOrders, listKot, voidOrder, recordPayment } from '../../lib/data.js'
import { PageHeader } from '../../components/chrome.jsx'
import { Table, StatusPill, orderStatusTone } from '../../components/Table.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, ConfirmModal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Receipt, receiptPhone } from '../../components/Receipt.jsx'
import { TableSkeleton, pushToast, EmptyState } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { PinBlocked, usePinBlocked, useList } from './shared.jsx'

const TABS = [
  ['all', 'tabAll'], ['running', 'tabRunning'], ['completed', 'tabCompleted'],
  ['bill', 'tabBillPending'], ['payment', 'tabPaymentPending'], ['online', 'tabOnline'], ['delivery', 'tabDelivery'],
]

export default function Orders({ business, initialTab }) {
  const [tab, setTab] = useState(TABS.some(([id]) => id === initialTab) ? initialTab : 'all')
  const [search, setSearch] = useState('')
  const [detail, setDetail] = useState(null)
  const [voidTarget, setVoidTarget] = useState(null)
  const [settle, setSettle] = useState(null)
  const [kotTicket, setKotTicket] = useState(null)
  useEffect(() => {
    if (!detail || !business) { setKotTicket(null); return undefined }
    let alive = true
    listKot(business.id)
      .then((ks) => { if (alive) setKotTicket((ks || []).find((k) => k.order_id === detail.id || String(k.order_no) === String(detail.order_no)) || null) })
      .catch(() => { if (alive) setKotTicket(null) })
    return () => { alive = false }
  }, [detail?.id, business?.id])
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
      {rows && filtered.length === 0 && <EmptyState art="orders" title={t('common.noData')} />}
      {rows && filtered.length > 0 && (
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
            <OrderTimeline order={detail} kot={kotTicket} />
            {detail.type === 'delivery' && <DeliveryPanel order={detail} />}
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

// --- Live order-status timeline -------------------------------------------
// Placed → Accepted → Cooking → Packed/Ready → On its way → Delivered/Paid.
// The stage comes from the order status + its kitchen ticket; times are
// shown ONLY where they are known (placed = created_at, accepted = ticket
// fired_at) — later stages never get an invented timestamp.
const TIMELINE_STAGES = ['placed', 'accepted', 'cooking', 'packed', 'onway', 'delivered']
function OrderTimeline({ order, kot }) {
  const stageIdx = (() => {
    if (order.status === 'voided') return -1
    if (order.status === 'paid') return 5
    if (!kot) return 0
    return { new: 1, preparing: 2, ready: 3, served: 4 }[kot.status] ?? 1
  })()
  return (
    <div className="rounded-xl border border-line bg-elevated p-4">
      <h4 className="mb-3 font-semibold">{t('orders.timelineTitle')}</h4>
      {stageIdx === -1 ? (
        <p className="text-[14px] font-medium text-bad">{t('orders.voidedOrder')}</p>
      ) : (
        <ol className="space-y-0">
          {TIMELINE_STAGES.map((s, i) => {
            const done = i < stageIdx
            const current = i === stageIdx
            return (
              <li key={s} className="relative flex gap-3 pb-4 last:pb-0">
                {i < TIMELINE_STAGES.length - 1 && (
                  <span className={`absolute top-6 left-[11px] h-[calc(100%-16px)] w-0.5 ${done || current ? 'bg-lime grow-y' : 'bg-line'}`} aria-hidden="true" />
                )}
                <span className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${done ? 'bg-lime text-limeink' : current ? 'bg-lime/20 text-lime ring-2 ring-lime' : 'bg-card text-ink3 ring-1 ring-line'}`}>
                  {done ? <Icon.check size={13} /> : <span className={`h-2 w-2 rounded-full bg-current ${current ? 'pulse-dot' : ''}`} />}
                </span>
                <span className="min-w-0 pt-0.5">
                  <span className={`block text-[14px] font-medium ${current ? 'text-ink' : done ? 'text-ink' : 'text-ink2'}`}>{t(`orders.stage${s[0].toUpperCase()}${s.slice(1)}`)}</span>
                  {s === 'placed' && order.created_at && <span className="tabular block text-[12px] text-ink2">{formatDate(order.created_at)} · {formatTime(order.created_at)}</span>}
                  {s === 'accepted' && kot?.fired_at && <span className="tabular block text-[12px] text-ink2">{formatDate(kot.fired_at)} · {formatTime(kot.fired_at)}</span>}
                  {current && s !== 'placed' && s !== 'accepted' && <span className="block text-[12px] font-medium text-limetext">{t('orders.stageNow')}</span>}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

// --- Delivery detail (rider view) -----------------------------------------
// Delivery number, rider, address, item count, cash to collect + collected
// state — the rider's card, as in the reference ad. Every value comes from
// the order row; nothing is invented (missing rider/address shows as such).
function DeliveryPanel({ order }) {
  const items = order.items || order.order_items || []
  const paid = order.status === 'paid' ? order.total : 0
  const toCollect = Math.max(0, (order.total || 0) - paid)
  const collected = order.payment_received || order.status === 'paid'
  // Rider actions from the order's own data only: call/WhatsApp from the
  // customer's phone. Shown only when that data exists — never a dead
  // button. No map option: the delivery address is plain text only.
  const phone = receiptPhone(order)
  const waUrl = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(`Order #${order.order_no} — ${t('orders.deliveryTitle')} — ${formatMoney(order.total)}`)}` : null
  return (
    <div className="rounded-xl border border-line bg-elevated p-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 font-semibold"><Icon.bike size={18} className="text-lime" />{t('orders.deliveryTitle')} #{order.order_no}</h4>
        <StatusPill tone={collected ? 'green' : 'amber'}>{collected ? t('orders.collected') : `${t('orders.toCollect')} ${formatMoney(toCollect)}`}</StatusPill>
      </div>
      {/* Rider hero: cash to collect, as in the reference ad. */}
      <div className="mt-3 flex items-center justify-between rounded-xl bg-card px-4 py-3">
        <span className="text-[14px] font-medium text-ink2">{t('orders.collectCash')}</span>
        <span className="tabular text-[22px] font-bold text-ink">{formatMoney(toCollect)}</span>
      </div>
      <div className="mt-3 space-y-1.5 text-[14px]">
        <div className="flex justify-between gap-2"><span className="text-ink2">{t('orders.rider')}</span><span className="font-medium">{order.rider_name || t('orders.notAssigned')}</span></div>
        <div className="flex justify-between gap-2"><span className="text-ink2">{t('orders.deliveryAddress')}</span><span className="text-right font-medium">{order.delivery_address || '—'}</span></div>
        <div className="flex justify-between gap-2"><span className="text-ink2">{t('orders.itemsLabel', { n: items.length })}</span><span className="tabular font-medium">{items.reduce((a, l) => a + (l.qty || 0), 0)} ×</span></div>
        <div className="flex justify-between gap-2"><span className="text-ink2">{t('orders.cashToCollect')}</span><span className="tabular font-bold">{formatMoney(toCollect)}</span></div>
      </div>
      {phone && (
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={`tel:+${phone}`} className="pressable inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-card px-3 text-[14px] font-semibold whitespace-nowrap text-ink">
            <Icon.phone size={16} />{t('orders.call')}
          </a>
          {waUrl && (
            <a href={waUrl} target="_blank" rel="noreferrer" className="pressable inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-card px-3 text-[14px] font-semibold whitespace-nowrap text-ink">
              <Icon.whatsapp size={16} />{t('orders.whatsapp')}
            </a>
          )}
        </div>
      )}
    </div>
  )
}
