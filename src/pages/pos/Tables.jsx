import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs, startOfTodayISO } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import { Icon } from '../../components/icons'

// Tables — table map (T1–T8 from pos_tables). Each card shows the label,
// status, and the current open/paid order for today, with its waiter name.
// Tapping a table opens a billing draft for it (#/pos/billing?table=<id>).
// PIN sessions: read-only view.
// Language (i18n, 2026-12-02): every label/message goes through t().
export default function Tables() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const { t } = useLang()
  const [tables, setTables] = useState([])
  const [ordersByTable, setOrdersByTable] = useState({})
  const [err, setErr] = useState('')

  function statusLabel(s) {
    const k = `tables.${s || ''}`
    const v = t(k)
    if (v !== k) return v
    return s
  }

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
        if (!cancelled) setErr(e.message || t('tables.load_failed'))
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
        <PageHeader
          icon="table"
          title={t('nav.tables')}
          subtitle={pinSession ? t('tables.subtitle_pin') : t('tables.subtitle')}
        />
        {loading ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">{t('tables.login_prefix')}<a href="#/login" className="font-semibold text-lime">{t('tables.login_link')}</a>{t('tables.login_suffix')}</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('tables.pin_readonly')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 text-sm text-white/70">{err}</p>}
            {tables.length === 0 ? (
              <EmptyState icon="table" vector="EmptyGeneric" title={t('tables.no_tables')} />
            ) : (
              <div className="anim-stagger mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {tables.map((tb) => {
                  const o = ordersByTable[tb.id]
                  const waiter = o?.waiter_name || tb.waiter_name
                  const inner = (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-2">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name="table" size={20} /></span>
                          <span className="font-display text-2xl font-extrabold">{tb.label}</span>
                        </span>
                        <span className={`rounded-full border px-3 py-1 text-xs font-bold ${statusCls(o ? 'occupied' : tb.status)}`}>
                          {o ? t('tables.occupied') : statusLabel(t.status)}
                        </span>
                      </div>
                      {o ? (
                        <div className="mt-3 text-sm">
                          <div>{t('tables.order_line', { no: o.order_no, total: fmtRs(o.total) })}</div>
                          <div className="mt-1 text-white/60">{t('common.status')}: {statusLabel(o.status)}{waiter ? t('tables.waiter_suffix', { name: waiter }) : ''}</div>
                        </div>
                      ) : (
                        <div className="mt-3 text-sm text-white/50">{t('tables.no_open_order')}{waiter ? t('tables.waiter_suffix', { name: waiter }) : ''}</div>
                      )}
                    </>
                  )
                  return (
                    <a key={tb.id} href={`#/pos/billing?table=${tb.id}`} className="card-lift block rounded-2xl bg-midnight-card p-4 hover:outline hover:outline-lime">
                      {inner}
                    </a>
                  )
                })}
              </div>
            )}
          </>
        )}
        <p className="mt-6"><a href="#/pos" className="inline-flex items-center gap-1.5 text-lime"><Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}</a></p>
      </div>
    </div>
  )
}
