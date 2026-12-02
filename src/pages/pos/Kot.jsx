import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { setKotStatus } from '../../lib/api'
import { useBusiness, fmtRs, startOfTodayISO } from '../../hooks/useBusiness'
import PosNav from '../../components/PosNav'

// KOT board — kot_tickets joined with orders + order_items, grouped by
// status columns New → Preparing → Ready → Served. Advance button calls the
// set_kot_status RPC (added by the SQL agent). Auto-refresh every 15s.
// TODAY ONLY: old tickets (and voided orders' tickets) used to pile up on
// the board forever. KOT is always dark (kot-dark class).
const COLUMNS = [
  { key: 'new', label: 'New', next: 'preparing', nextLabel: 'Start preparing →' },
  { key: 'preparing', label: 'Preparing', next: 'ready', nextLabel: 'Mark ready →' },
  { key: 'ready', label: 'Ready', next: 'served', nextLabel: 'Mark served →' },
  { key: 'served', label: 'Served', next: null, nextLabel: null },
]

export default function Kot() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const [tickets, setTickets] = useState([])
  const [err, setErr] = useState('')
  const [advancing, setAdvancing] = useState('')

  const load = useCallback(async () => {
    if (!business?.id || pinSession) return
    try {
      const { data, error } = await supabase
        .from('kot_tickets')
        .select('id, status, fired_at, orders!inner(id, order_no, business_id, waiter_name, type, status, created_at)')
        .eq('orders.business_id', business.id)
        .order('fired_at', { ascending: true })
        .limit(200)
      if (error) throw error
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
        for (const it of items || []) {
          if (!itemsByOrder[it.order_id]) itemsByOrder[it.order_id] = []
          itemsByOrder[it.order_id].push(it)
        }
      }
      setTickets(list.map((t) => ({ ...t, items: itemsByOrder[t.orders.id] || [] })))
      setErr('')
    } catch (e) {
      setErr(e.message || 'KOT load nahi ho saka.')
    }
  }, [business?.id, pinSession])

  useEffect(() => {
    load()
    const id = setInterval(load, 15000)
    return () => clearInterval(id)
  }, [load])

  async function advance(ticket, next) {
    setAdvancing(ticket.id)
    try {
      await setKotStatus(ticket.id, next)
      await load()
    } catch (e) {
      setErr(`Status update nahi ho saka: ${e.message}`)
    } finally {
      setAdvancing('')
    }
  }

  return (
    <div className="kot-dark min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">KOT — Kitchen</h1>
        <p className="mt-1 text-white/60">Aaj ke tickets hi dikhaye jate hain. Har 15 second mein auto-refresh. Ticket ko agle status par le jayein.</p>
        {loading ? (
          <p className="mt-6 text-white/60">Loading…</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">KOT dekhne ke liye pehle <a href="#/login" className="font-semibold text-lime">login karein</a>.</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">KOT PIN session mein available nahi — kitchen tickets dekhne ke liye email login chahiye.</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login karein</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            {tickets.length === 0 && !err ? (
              <p className="mt-6 text-sm text-white/50">Abhi koi KOT ticket nahi — restaurant orders par tickets khud ban jate hain.</p>
            ) : (
              <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {COLUMNS.map((col) => (
                  <div key={col.key} className="rounded-2xl bg-midnight-card p-4">
                    <h2 className="font-display text-lg font-extrabold">{col.label} <span className="tnum text-sm text-white/50">({tickets.filter((t) => t.status === col.key).length})</span></h2>
                    <div className="mt-3 space-y-3">
                      {tickets.filter((t) => t.status === col.key).map((t) => (
                        <div key={t.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                          <div className="flex justify-between text-sm">
                            <span className="font-bold">Order #{t.orders.order_no}</span>
                            <span className="text-white/50">{t.orders.type}</span>
                          </div>
                          {t.orders.waiter_name && <div className="mt-1 text-xs text-white/50">Waiter: {t.orders.waiter_name}</div>}
                          <ul className="mt-2 space-y-1 text-sm">
                            {t.items.map((it, i) => (
                              <li key={i} className="flex justify-between">
                                <span>{it.qty} × {it.products?.name || 'Item'}</span>
                              </li>
                            ))}
                          </ul>
                          <div className="mt-2 text-xs text-white/40">{new Date(t.fired_at).toLocaleTimeString('en-PK')}</div>
                          {col.next && (
                            <button onClick={() => advance(t, col.next)} disabled={advancing === t.id} className="mt-3 w-full rounded-full bg-lime py-2 text-sm font-bold text-ink disabled:opacity-50">
                              {advancing === t.id ? 'Updating…' : col.nextLabel}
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
        <p className="mt-6"><a href="#/pos" className="text-lime">← Back to dashboard</a></p>
      </div>
    </div>
  )
}
