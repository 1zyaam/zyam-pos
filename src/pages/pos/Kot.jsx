import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { setKotStatus } from '../../lib/api'
import { useBusiness, fmtRs, startOfTodayISO } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import { Icon } from '../../components/icons'

// KOT board — kot_tickets joined with orders + order_items, grouped by
// status columns New → Preparing → Ready → Served. Advance button calls the
// set_kot_status RPC (added by the SQL agent). Auto-refresh every 15s.
// TODAY ONLY: old tickets (and voided orders' tickets) used to pile up on
// the board forever. KOT is always dark (kot-dark class).
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts/times render with fmtNum so Urdu mode shows Urdu-Indic digits.
export default function Kot() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const { t, fmtNum } = useLang()
  const [tickets, setTickets] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [err, setErr] = useState('')
  const [advancing, setAdvancing] = useState('')

  const COLUMNS = [
    { key: 'new', label: t('kot.col_new'), icon: 'plus', next: 'preparing', nextLabel: t('kot.next_preparing') },
    { key: 'preparing', label: t('kot.col_preparing'), icon: 'clock', next: 'ready', nextLabel: t('kot.next_ready') },
    { key: 'ready', label: t('kot.col_ready'), icon: 'checkCircle', next: 'served', nextLabel: t('kot.next_served') },
    { key: 'served', label: t('kot.col_served'), icon: 'check', next: null, nextLabel: null },
  ]

  // Order-type label with a data fallback (never show a raw key).
  function typeLabel(value) {
    const k = `bill.type_${value || ''}`
    const s = t(k)
    return s === k ? value : s
  }

  // Time only (HH:MM:SS) — built from fmtNum so Urdu mode shows Urdu digits.
  function timeStr(value) {
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return '—'
    const p = (n) => fmtNum(n, { minimumIntegerDigits: 2 })
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  }

  // Stale-data guard (Pass 2): the effect-driven load takes a
  // cancellation predicate, so a late response for the old business can
  // never overwrite the new business's tickets. Interval ticks and the
  // advance button call load() with no predicate — they always fetch
  // for the business that is current when they run.
  const load = useCallback(async (isCancelled = () => false) => {
    if (!business?.id || pinSession) return
    try {
      const { data, error } = await supabase
        .from('kot_tickets')
        .select('id, status, fired_at, orders!inner(id, order_no, business_id, waiter_name, type, status, created_at)')
        .eq('orders.business_id', business.id)
        .order('fired_at', { ascending: true })
        .limit(200)
      if (error) throw error
      if (isCancelled()) return
      // Today only, and never a voided order's ticket.
      const todayStart = startOfTodayISO()
      const list = (data || []).filter(
        (t) => t.orders?.status !== 'voided' && (!t.orders?.created_at || t.orders.created_at >= todayStart),
      )
      const orderIds = list.map((t) => t.orders.id)
      let itemsByOrder = {}
      if (orderIds.length) {
        const { data: items } = await supabase
          .from('order_items').select('order_id, qty, products(name)').in('order_id', orderIds)
        if (isCancelled()) return
        for (const it of items || []) {
          if (!itemsByOrder[it.order_id]) itemsByOrder[it.order_id] = []
          itemsByOrder[it.order_id].push(it)
        }
      }
      setTickets(list.map((t) => ({ ...t, items: itemsByOrder[t.orders.id] || [] })))
      setErr('')
    } catch (e) {
      if (!isCancelled()) setErr(e.message || t('kot.load_failed'))
    }
  }, [business?.id, pinSession])

  useEffect(() => {
    if (!business?.id || pinSession) { setListLoading(false); return undefined }
    let cancelled = false
    setListLoading(true)
    load(() => cancelled).finally(() => { if (!cancelled) setListLoading(false) })
    const id = setInterval(load, 15000)
    return () => { cancelled = true; clearInterval(id) }
  }, [load])

  async function advance(ticket, next) {
    setAdvancing(ticket.id)
    try {
      await setKotStatus(ticket.id, next)
      await load()
    } catch (e) {
      setErr(t('kot.status_failed', { msg: e.message }))
    } finally {
      setAdvancing('')
    }
  }

  return (
    <div className="kot-dark min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <PageHeader icon="kot" title={t('kot.title')} subtitle={t('kot.subtitle')} />
        {loading ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">{t('kot.login_prefix')}<a href="#/login" className="font-semibold text-lime">{t('kot.login_link')}</a>{t('kot.login_suffix')}</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('kot.pin_unavailable')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            {listLoading ? (
              <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-hidden>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="space-y-3 rounded-2xl bg-midnight-card p-4">
                    <div className="skeleton h-5 w-1/2" />
                    <div className="skeleton h-16 w-full" />
                    <div className="skeleton h-16 w-full" />
                  </div>
                ))}
              </div>
            ) : tickets.length === 0 && !err ? (
              <EmptyState icon="kot" vector="EmptyOrders" title={t('kot.no_tickets')} />
            ) : (
              <div className="anim-stagger mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {COLUMNS.map((col) => (
                  <div key={col.key} className="rounded-2xl bg-midnight-card p-4">
                    <h2 className="flex items-center gap-2 font-display text-lg font-extrabold"><Icon name={col.icon} size={18} className="text-lime" />{col.label} <span className="tnum text-sm text-white/50">({fmtNum(tickets.filter((t) => t.status === col.key).length)})</span></h2>
                    <div className="mt-3 space-y-3">
                      {tickets.filter((t) => t.status === col.key).map((tk) => (
                        <div key={tk.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                          <div className="flex justify-between text-sm">
                            <span className="inline-flex items-center gap-1.5 font-bold"><Icon name="receipt" size={14} className="text-lime" />{t('kot.order_no', { no: tk.orders.order_no })}</span>
                            <span className="text-white/50">{typeLabel(tk.orders.type)}</span>
                          </div>
                          {tk.orders.waiter_name && <div className="mt-1 text-xs text-white/50">{t('kot.waiter', { name: tk.orders.waiter_name })}</div>}
                          <ul className="mt-2 space-y-1 text-sm">
                            {tk.items.map((it, i) => (
                              <li key={i} className="flex justify-between">
                                <span>{fmtNum(it.qty)} × {it.products?.name || t('kot.item_fallback')}</span>
                              </li>
                            ))}
                          </ul>
                          <div className="mt-2 text-xs text-white/40">{timeStr(tk.fired_at)}</div>
                          {col.next && (
                            <button onClick={() => advance(tk, col.next)} disabled={advancing === tk.id} className="btn-press mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-lime py-2 text-sm font-bold text-ink disabled:opacity-50">
                              {advancing === tk.id ? t('kot.updating') : col.nextLabel}
                              {advancing !== tk.id && <Icon name="chevronRight" size={16} />}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        <p className="mt-6"><a href="#/pos" className="inline-flex items-center gap-1.5 text-lime"><Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}</a></p>
      </div>
    </div>
  )
}
