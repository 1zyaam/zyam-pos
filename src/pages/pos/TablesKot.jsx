// ZYAM POS v2 — Tables map + Kitchen display (KDS).
import { useEffect, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { listTables, listOrders, listKot, advanceKot } from '../../lib/data.js'
import { PageHeader } from '../../components/chrome.jsx'
import { StatusPill } from '../../components/Table.jsx'
import { EmptyState, TableSkeleton, Skeleton } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { PinBlocked, usePinBlocked } from './shared.jsx'
import { formatMoney, formatTime } from '../../lib/i18n/index.js'

export function Tables({ business }) {
  const [tables, setTables] = useState(null)
  const [orders, setOrders] = useState([])
  useEffect(() => {
    if (!business) return undefined
    let alive = true
    listTables(business.id).then((x) => { if (alive) setTables(x) }).catch(() => { if (alive) setTables([]) })
    listOrders(business.id, 100).then((o) => { if (alive) setOrders(o) }).catch(() => {})
    return () => { alive = false }
  }, [business])
  if (usePinBlocked()) return <PinBlocked message={t('tables.pinReadOnly')} />
  const today = new Date().toISOString().slice(0, 10)
  const orderFor = (tb) => orders.find((o) => o.table_id === tb.id && String(o.created_at).slice(0, 10) === today && o.status !== 'voided')
  return (
    <div>
      <PageHeader title={t('tables.title')} description={t('tables.tapToOpen')} />
      {!tables && <TableSkeleton />}
      {tables && tables.length === 0 && <EmptyState art="data" title={t('tables.noTables')} />}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {(tables || []).map((tb) => {
          const o = orderFor(tb)
          const status = o ? (o.status === 'paid' ? 'occupied' : 'occupied') : (tb.status || 'free')
          const tone = status === 'free' ? 'green' : status === 'reserved' ? 'grey' : 'amber'
          const label = status === 'free' ? t('tables.free') : status === 'reserved' ? t('tables.reserved') : t('tables.occupied')
          return (
            <button key={tb.id} type="button" onClick={() => { window.location.hash = `#/pos/billing?table=${tb.id}` }}
              className={`cursor-pointer rounded-2xl border p-4 text-left transition-all active:scale-[0.98] ${status === 'free' ? 'border-ok/40 bg-card' : status === 'reserved' ? 'border-line bg-card' : 'border-warn/40 bg-card'}`}>
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold">{tb.label}</span>
                <StatusPill tone={tone}>{label}</StatusPill>
              </div>
              {o ? (
                <div className="mt-2 text-[13px] text-ink2">
                  <div>#{o.order_no} · {formatMoney(o.total)}</div>
                  <div>{o.waiter_name || ''} · {o.status}</div>
                </div>
              ) : <div className="mt-2 text-[13px] text-ink2">—</div>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const KOT_COLUMNS = ['new', 'preparing', 'ready', 'served']
const KOT_NEXT = { new: 'preparing', preparing: 'ready', ready: 'served' }

export function Kot({ business }) {
  const [tickets, setTickets] = useState(null)
  const [error, setError] = useState('')
  const load = () => listKot(business.id).then(setTickets).catch(() => setError(t('errors.loadFailed')))
  useEffect(() => {
    if (!business) return undefined
    load()
    const iv = setInterval(load, 15000) // auto-refresh every 15s
    return () => clearInterval(iv)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business])
  if (usePinBlocked()) return <PinBlocked message={t('kot.pinBlocked')} />
  return (
    <div className="kot-dark -m-4 rounded-none bg-canvas p-4 lg:-m-6 lg:p-6">
      <PageHeader title={t('kot.title')} description="Auto-refreshes every 15 seconds · Today only" action={<Button variant="secondary" size="s" icon={<Icon.refresh size={15} />} onClick={load}>{t('common.refresh')}</Button>} />
      {error && <p className="mb-3 text-bad">{error}</p>}
      {!tickets && <div className="grid gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40 w-full" />)}</div>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {KOT_COLUMNS.map((col) => {
          const list = (tickets || []).filter((k) => k.status === col)
          return (
            <div key={col} className="rounded-2xl border border-line bg-card p-3">
              <div className="flex items-center justify-between px-1 py-2">
                <span className="flex items-center gap-2 font-semibold">
                  <span className={`h-2 w-2 rounded-full ${col === 'new' ? 'bg-info' : col === 'preparing' ? 'bg-warn' : col === 'ready' ? 'bg-ok' : 'bg-ink3'}`} />
                  {t(`kot.col${col[0].toUpperCase()}${col.slice(1)}`)}
                </span>
                <span className="tabular rounded-full bg-elevated px-2 py-0.5 text-[12px] font-bold">{list.length}</span>
              </div>
              <div className="space-y-2">
                {list.map((k) => (
                  <div key={k.id} className="rounded-xl border border-line bg-elevated p-3">
                    <div className="flex items-center justify-between">
                      <span className="mono font-bold">#{k.order_no || k.order_id}</span>
                      <span className="text-[12px] text-ink2">{formatTime(k.fired_at)}</span>
                    </div>
                    <div className="mt-1 text-[13px] text-ink2">{k.type} · {k.waiter_name || ''}</div>
                    <ul className="mt-2 space-y-0.5 text-[14px]">
                      {(k.items || []).map((it, i) => <li key={i}>{it.qty} × {it.name || it.product_name}</li>)}
                    </ul>
                    {KOT_NEXT[col] && (
                      <Button size="s" className="mt-3 w-full" onClick={async () => { await advanceKot(k.id, KOT_NEXT[col]); load() }}>
                        {t('kot.advance')} → {t(`kot.col${KOT_NEXT[col][0].toUpperCase()}${KOT_NEXT[col].slice(1)}`)}
                      </Button>
                    )}
                  </div>
                ))}
                {list.length === 0 && <p className="px-1 py-4 text-center text-[13px] text-ink2">{t('kot.noTickets')}</p>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
