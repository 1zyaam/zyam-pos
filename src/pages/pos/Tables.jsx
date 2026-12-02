import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs, startOfTodayISO } from '../../hooks/useBusiness'
import PosNav from '../../components/PosNav'

// Tables — table map (T1–T8 from pos_tables). Each card shows the label,
// status, and the current open/paid order for today, with its waiter name.
// Tapping a table opens a billing draft for it (#/pos/billing?table=<id>).
// PIN sessions: read-only view.
export default function Tables() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const [tables, setTables] = useState([])
  const [ordersByTable, setOrdersByTable] = useState({})
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!business?.id || pinSession) return
    let cancelled = false
    async function load() {
      try {
        const { data: tbls, error: terr } = await supabase
          .from('pos_tables').select('id, label, status, waiter_name')
          .eq('business_id', business.id).order('label')
        if (terr) throw terr
        if (cancelled) return
        setTables(tbls || [])
        const ids = (tbls || []).map((t) => t.id)
        if (ids.length) {
          const { data: ords } = await supabase
            .from('orders').select('id, table_id, order_no, total, status, waiter_name, created_at')
            .eq('business_id', business.id).in('table_id', ids)
            .in('status', ['open', 'paid']).gte('created_at', startOfTodayISO())
            .order('created_at', { ascending: false })
          const map = {}
          for (const o of ords || []) {
            if (!map[o.table_id]) map[o.table_id] = o
          }
          if (!cancelled) setOrdersByTable(map)
        }
      } catch (e) {
        if (!cancelled) setErr(e.message || 'Tables load nahi ho sake.')
      }
    }
    load()
    return () => { cancelled = true }
  }, [business?.id, pinSession])

  const statusCls = (s) =>
    s === 'occupied' ? 'border-warn/50 bg-warn/10 text-warn'
    : s === 'reserved' ? 'border-white/30 bg-white/10 text-white/80'
    : 'border-ok/40 bg-ok/10 text-ok'

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Tables</h1>
        <p className="mt-1 text-white/60">
          {pinSession ? 'PIN session — sirf dekh sakte hain, order nahi le sakte.' : 'Table tap karein — us table ke liye billing khul jayegi.'}
        </p>
        {loading ? (
          <p className="mt-6 text-white/60">Loading…</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">Tables dekhne ke liye pehle <a href="#/login" className="font-semibold text-lime">login karein</a>.</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">Tables PIN session mein read-only hain — table orders dekhne ke liye email login chahiye.</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login karein</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 text-sm text-white/70">{err}</p>}
            {tables.length === 0 ? (
              <p className="mt-6 text-sm text-white/50">Abhi koi table nahi hai — tables Supabase mein pos_tables mein banti hain (seed mein T1–T8).</p>
            ) : (
              <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {tables.map((t) => {
                  const o = ordersByTable[t.id]
                  const waiter = o?.waiter_name || t.waiter_name
                  const inner = (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="font-display text-2xl font-extrabold">{t.label}</span>
                        <span className={`rounded-full border px-3 py-1 text-xs font-bold ${statusCls(o ? 'occupied' : t.status)}`}>
                          {o ? 'Occupied' : t.status === 'free' ? 'Free' : t.status === 'reserved' ? 'Reserved' : t.status}
                        </span>
                      </div>
                      {o ? (
                        <div className="mt-3 text-sm">
                          <div>Order #{o.order_no} · <span className="tnum font-semibold text-lime">{fmtRs(o.total)}</span></div>
                          <div className="mt-1 text-white/60">Status: {o.status}{waiter ? ` · Waiter: ${waiter}` : ''}</div>
                        </div>
                      ) : (
                        <div className="mt-3 text-sm text-white/50">Koi open order nahi{waiter ? ` · Waiter: ${waiter}` : ''}</div>
                      )}
                    </>
                  )
                  return (
                    <a key={t.id} href={`#/pos/billing?table=${t.id}`} className="block rounded-2xl bg-midnight-card p-4 hover:outline hover:outline-lime">
                      {inner}
                    </a>
                  )
                })}
              </div>
            )}
          </>
        )}
        <p className="mt-6"><a href="#/pos" className="text-lime">← Back to dashboard</a></p>
      </div>
    </div>
  )
}
