// ZYAM POS v2 — Tables map + Kitchen display (KDS).
// Tables: tap to open the bill; occupied tables can Merge into one bill or
// Split items onto a free table (real orders via data.js — void sources,
// place one combined / one moved open order; KOT tickets follow).
import { useEffect, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { listTables, listOrders, listKot, advanceKot, listProducts, mergeTableOrders, splitTableOrder } from '../../lib/data.js'
import { demoStore } from '../../lib/demo.js'
import { localToday } from '../../lib/dates.js'
import { PageHeader } from '../../components/chrome.jsx'
import { StatusPill } from '../../components/Table.jsx'
import { EmptyState, TableSkeleton, Skeleton, pushToast } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { PinBlocked, usePinBlocked } from './shared.jsx'
import { formatMoney, formatTime } from '../../lib/i18n/index.js'

const minsSince = (iso) => {
  const ms = Date.now() - new Date(iso || Date.now()).getTime()
  return Math.max(0, Math.round(ms / 60000))
}

/** System One shift management (master list): open a shift with a drawer
 *  count, close it with expected vs counted cash + variance. The shift
 *  record persists in the demo store (local-first, same as day closes). */
function ShiftCard({ orders }) {
  const [shifts, setShifts] = useState(() => demoStore.get().shifts || [])
  const [counted, setCounted] = useState('')
  const [opening, setOpening] = useState('')
  const open = (shifts || []).find((s) => s.status === 'open')
  const today = localToday()
  const paidToday = (orders || []).filter((o) => o.status === 'paid' && String(o.created_at || '').slice(0, 10) === today)
  const salesToday = paidToday.reduce((a, o) => a + (o.total || 0), 0)
  const expected = open ? (open.openingCash || 0) + salesToday : 0
  const refresh = () => setShifts(demoStore.get().shifts || [])
  const openShift = () => {
    if (Number(opening) < 0 || opening === '') return
    demoStore.update((s) => {
      s.shifts = s.shifts || []
      s.shifts.unshift({ id: `sh-${Date.now()}`, openedBy: 'Ahmed (Owner)', openedAt: new Date().toISOString(), openingCash: Number(opening), status: 'open', expectedCash: 0, countedCash: 0, variance: 0, closedAt: null })
    })
    setOpening('')
    refresh()
    pushToast(t('tables.shiftOpened'), { success: true })
  }
  const closeShift = () => {
    if (!open || counted === '') return
    const countedCash = Number(counted)
    demoStore.update((s) => {
      const x = (s.shifts || []).find((v) => v.id === open.id)
      if (x) {
        x.status = 'closed'; x.expectedCash = expected; x.countedCash = countedCash
        x.variance = countedCash - expected; x.closedAt = new Date().toISOString()
      }
    })
    setCounted('')
    refresh()
    pushToast(t('tables.shiftClosed', { variance: formatMoney(countedCash - expected) }), { success: true })
  }
  const lastClosed = (shifts || []).find((s) => s.status === 'closed')
  return (
    <div className="mb-4 rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">{t('tables.shift')}</h3>
          {open ? (
            <p className="mt-0.5 text-[13px] text-ink2">
              {t('tables.shiftOpenSince', { time: formatTime(open.openedAt) })} · {t('tables.openingCash')}: {formatMoney(open.openingCash)} · {t('tables.salesToday')}: {formatMoney(salesToday)} · {t('tables.expectedCash')}: {formatMoney(expected)}
            </p>
          ) : (
            <p className="mt-0.5 text-[13px] text-ink2">{t('tables.noOpenShift')}</p>
          )}
        </div>
        {open ? (
          <div className="flex items-center gap-2">
            <TextInput type="number" min="0" value={counted} onChange={(e) => setCounted(e.target.value)} placeholder={t('tables.countedCash')} className="w-36" />
            <Button disabled={counted === ''} onClick={closeShift}>{t('tables.closeShift')}</Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <TextInput type="number" min="0" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder={t('tables.openingCash')} className="w-36" />
            <Button disabled={opening === ''} onClick={openShift}>{t('tables.openShift')}</Button>
          </div>
        )}
      </div>
      {lastClosed && (
        <p className="mt-2 text-[13px] text-ink2">
          {t('tables.lastShift')}: {t('tables.expectedCash')} {formatMoney(lastClosed.expectedCash)} · {t('tables.countedCash')} {formatMoney(lastClosed.countedCash)} · {t('tables.variance')} <b className={lastClosed.variance === 0 ? 'text-ok' : 'text-bad'}>{formatMoney(lastClosed.variance)}</b>
        </p>
      )}
    </div>
  )
}

export function Tables({ business }) {
  const [tables, setTables] = useState(null)
  const [orders, setOrders] = useState([])
  const [products, setProducts] = useState([])
  const [mergeSrc, setMergeSrc] = useState(null)
  const [mergeTarget, setMergeTarget] = useState('')
  const [splitSrc, setSplitSrc] = useState(null)
  const [splitTarget, setSplitTarget] = useState('')
  const [splitMove, setSplitMove] = useState({})
  const [busy, setBusy] = useState(false)
  const load = () => {
    if (!business) return
    listTables(business.id).then(setTables).catch(() => setTables([]))
    listOrders(business.id, 100).then(setOrders).catch(() => {})
    listProducts(business.id).then(setProducts).catch(() => {})
  }
  useEffect(() => {
    if (!business) return undefined
    load()
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business])
  if (usePinBlocked()) return <PinBlocked message={t('tables.pinReadOnly')} />
  const today = new Date().toISOString().slice(0, 10)
  const orderFor = (tb) => orders.find((o) => o.table_id === tb.id && String(o.created_at).slice(0, 10) === today && o.status !== 'voided')
  const occupied = (tables || []).filter((tb) => orderFor(tb))
  // Merge/split void the sources first (stock comes back), so the stock
  // check counts what the void restores — otherwise the last items on a
  // table could never be merged.
  const stockShortFor = (items, voidedOrders) => {
    for (const it of items) {
      const p = (products || []).find((x) => x.id === it.product_id)
      if (!p || p.track_stock === false) continue
      const restored = voidedOrders.flatMap((o) => o.items || o.order_items || [])
        .filter((l) => l.product_id === it.product_id).reduce((a, l) => a + (l.qty || 0), 0)
      if (it.qty > (p.stock || 0) + restored) return p.name
    }
    return null
  }
  const doMerge = async () => {
    if (!mergeSrc || !mergeTarget || busy) return
    const targetOrder = orderFor((tables || []).find((tb) => tb.id === mergeTarget))
    if (!targetOrder) return
    const srcOrder = orderFor((tables || []).find((tb) => tb.id === mergeSrc.table_id))
    if (!srcOrder) return
    const combined = [...(srcOrder.items || srcOrder.order_items || []), ...(targetOrder.items || targetOrder.order_items || [])]
      .map((l) => ({ product_id: l.product_id, qty: l.qty }))
    const short = stockShortFor(combined, [srcOrder, targetOrder])
    if (short) { pushToast(t('tables.stockShort', { name: short })); return }
    setBusy(true)
    try {
      const placed = await mergeTableOrders(business.id, { sourceOrders: [srcOrder, targetOrder], targetTableId: mergeSrc.table_id })
      pushToast(t('tables.mergeDone', { no: placed.order_no }), { success: true })
      setMergeSrc(null); setMergeTarget('')
      load()
    } catch (e) { pushToast(e.message || t('errors.tryAgain')) } finally { setBusy(false) }
  }
  const splitLines = splitSrc ? (splitSrc.items || splitSrc.order_items || []) : []
  const splitMoved = splitLines.map((l, i) => ({
    product_id: l.product_id, name: l.name || l.product_name, qty: splitMove[i] || 0, size: l.size || 'Regular',
  })).filter((m) => m.qty > 0)
  const doSplit = async () => {
    if (!splitSrc || !splitTarget || busy) return
    if (!splitMoved.length) { pushToast(t('tables.nothingToMove')); return }
    const short = stockShortFor(splitMoved, [splitSrc])
    if (short) { pushToast(t('tables.stockShort', { name: short })); return }
    setBusy(true)
    try {
      const placed = await splitTableOrder(business.id, { sourceOrder: splitSrc, moved: splitMoved, targetTableId: splitTarget })
      const targetTable = (tables || []).find((tb) => tb.id === splitTarget)
      pushToast(t('tables.splitDone', { no: placed.order_no, table: targetTable?.label || '' }), { success: true })
      setSplitSrc(null); setSplitTarget(''); setSplitMove({})
      load()
    } catch (e) { pushToast(e.message || t('errors.tryAgain')) } finally { setBusy(false) }
  }
  return (
    <div>
      <PageHeader title={t('tables.title')} description={t('tables.tapToOpen')} />
      <ShiftCard orders={orders} />
      {!tables && <TableSkeleton />}
      {tables && tables.length === 0 && <EmptyState art="data" title={t('tables.noTables')} />}
      <div className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {(tables || []).map((tb) => {
          const o = orderFor(tb)
          const status = o ? 'occupied' : (tb.status || 'free')
          const tone = status === 'free' ? 'green' : status === 'reserved' ? 'grey' : 'amber'
          const label = status === 'free' ? t('tables.free') : status === 'reserved' ? t('tables.reserved') : t('tables.occupied')
          const items = o ? (o.items || o.order_items || []) : []
          const itemCount = items.reduce((a, l) => a + (l.qty || 0), 0)
          return (
            <div key={tb.id} role="button" tabIndex={0}
              onClick={() => { window.location.hash = `#/pos/billing?table=${tb.id}` }}
              onKeyDown={(e) => { if (e.key === 'Enter') window.location.hash = `#/pos/billing?table=${tb.id}` }}
              className={`cursor-pointer rounded-2xl border p-4 text-left transition-all active:scale-[0.98] ${status === 'free' ? 'border-ok/40 bg-card' : status === 'reserved' ? 'border-line bg-card' : 'border-warn/40 bg-card'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-lg font-bold"><Icon.table size={19} className="text-lime" />{tb.label}</span>
                <span className="flex items-center gap-2">
                  {o && <span className="live-dot-amber" aria-hidden="true" title={label} />}
                  <StatusPill tone={tone}>{label}</StatusPill>
                </span>
              </div>
              {o ? (
                <div className="mt-2 text-[13px] text-ink2">
                  <div className="flex justify-between gap-2"><span className="mono font-bold text-ink">#{o.order_no}</span><span className="tabular font-bold text-ink">{formatMoney(o.total)}</span></div>
                  <div>{o.waiter_name || ''}{o.waiter_name ? ' · ' : ''}{t('tables.itemsCount', { n: itemCount })} · {t('tables.openedAgo', { n: minsSince(o.created_at) })}</div>
                  <div>{o.status}</div>
                </div>
              ) : <div className="mt-2 text-[13px] text-ink2">—</div>}
              {o && (
                <div className="mt-3 flex gap-2" onClick={(e) => e.stopPropagation()}>
                  <button type="button" onClick={() => { setMergeSrc({ table_id: tb.id }); setMergeTarget('') }}
                    className="flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-elevated text-[13px] font-semibold text-ink hover:text-limetext">
                    <Icon.merge size={15} />{t('tables.merge')}
                  </button>
                  <button type="button" onClick={() => { setSplitSrc(o); setSplitTarget(''); setSplitMove({}) }}
                    className="flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-elevated text-[13px] font-semibold text-ink hover:text-limetext">
                    <Icon.split size={15} />{t('tables.split')}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <Modal open={!!mergeSrc} onClose={() => setMergeSrc(null)} title={t('tables.mergeTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setMergeSrc(null)}>{t('common.cancel')}</Button>
          <Button loading={busy} disabled={!mergeTarget} onClick={doMerge}>{t('tables.merge')}</Button>
        </>}>
        <p className="text-[14px] text-ink2">{t('tables.mergeNote', { table: (tables || []).find((tb) => tb.id === mergeSrc?.table_id)?.label || '' })}</p>
        <div className="mt-3 space-y-2">
          {occupied.filter((tb) => tb.id !== mergeSrc?.table_id).map((tb) => {
            const o = orderFor(tb)
            return (
              <button key={tb.id} type="button" onClick={() => setMergeTarget(tb.id)}
                className={`flex w-full cursor-pointer items-center justify-between rounded-xl border p-3 text-left ${mergeTarget === tb.id ? 'border-lime bg-lime/10' : 'border-line bg-card'}`}>
                <span className="flex items-center gap-2 font-semibold"><Icon.table size={17} />{tb.label}</span>
                <span className="tabular text-[13px] text-ink2">#{o?.order_no} · {formatMoney(o?.total || 0)}</span>
              </button>
            )
          })}
          {occupied.filter((tb) => tb.id !== mergeSrc?.table_id).length === 0 && (
            <p className="text-[14px] text-ink2">{t('tables.noOtherOccupied')}</p>
          )}
        </div>
      </Modal>

      <Modal open={!!splitSrc} onClose={() => setSplitSrc(null)} title={t('tables.splitTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setSplitSrc(null)}>{t('common.cancel')}</Button>
          <Button loading={busy} disabled={!splitTarget || !splitMoved.length} onClick={doSplit}>{t('tables.split')}</Button>
        </>}>
        <p className="text-[14px] text-ink2">{t('tables.splitNote')}</p>
        <div className="mt-3 space-y-2">
          {splitLines.map((l, i) => {
            const move = splitMove[i] || 0
            return (
              <div key={i} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-elevated p-3">
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{l.name || l.product_name} <span className="text-ink2">×{l.qty}</span></span>
                <span className="flex shrink-0 items-center gap-1">
                  <button type="button" aria-label="Move fewer" onClick={() => setSplitMove((m) => ({ ...m, [i]: Math.max(0, (m[i] || 0) - 1) }))}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-card"><Icon.minus size={14} /></button>
                  <span className="tabular w-8 text-center text-[14px] font-bold">{move}</span>
                  <button type="button" aria-label="Move more" onClick={() => setSplitMove((m) => ({ ...m, [i]: Math.min(l.qty, (m[i] || 0) + 1) }))}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-card"><Icon.plus size={14} /></button>
                </span>
              </div>
            )
          })}
        </div>
        <p className="mt-4 mb-2 text-[13px] font-medium text-ink2">{t('tables.splitPick')}</p>
        <div className="grid grid-cols-3 gap-2">
          {(tables || []).filter((tb) => !orderFor(tb) && tb.status !== 'reserved').map((tb) => (
            <button key={tb.id} type="button" onClick={() => setSplitTarget(tb.id)}
              className={`flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-[14px] font-semibold ${splitTarget === tb.id ? 'border-lime bg-lime/10 text-limetext' : 'border-line bg-card text-ink'}`}>
              <Icon.table size={15} />{tb.label}
            </button>
          ))}
        </div>
        {(tables || []).filter((tb) => !orderFor(tb) && tb.status !== 'reserved').length === 0 && (
          <p className="mt-2 text-[14px] text-ink2">{t('tables.noFreeTable')}</p>
        )}
      </Modal>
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
      <div className="stagger grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {KOT_COLUMNS.map((col) => {
          const list = (tickets || []).filter((k) => k.status === col)
          return (
            <div key={col} className="rounded-2xl border border-line bg-card p-3">
              <div className="flex items-center justify-between px-1 py-2">
                <span className="flex items-center gap-2 font-semibold">
                  <span className={`h-2 w-2 rounded-full ${col === 'new' ? 'bg-info pulse-dot text-info' : col === 'preparing' ? 'bg-warn' : col === 'ready' ? 'bg-ok' : 'bg-ink3'}`} />
                  {t(`kot.col${col[0].toUpperCase()}${col.slice(1)}`)}
                </span>
                <span className="tabular rounded-full bg-elevated px-2 py-0.5 text-[12px] font-bold">{list.length}</span>
              </div>
              <div className="space-y-2">
                {list.map((k) => (
                  <div key={k.id} className="line-in rounded-xl border border-line bg-elevated p-3">
                    <div className="flex items-center justify-between">
                      <span className="mono font-bold">#{k.order_no || k.order_id}</span>
                      <span className="tabular rounded-full bg-lime/15 px-2 py-0.5 text-[12px] font-bold text-lime">{t('kot.elapsedMin', { n: minsSince(k.fired_at) })}</span>
                    </div>
                    <div className="mt-1 text-[13px] text-ink2">{k.type} · {k.waiter_name || ''} · {formatTime(k.fired_at)}</div>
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
