import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import CountUp from '../../components/CountUp'
import Sparkline from '../../components/Sparkline'

// Reports — date range (default today, LOCAL date): total sale, orders
// count, profit (total − cost_total), discount given, payment-method
// breakdown, top items, low-stock list, CSV export (built in-browser).
// Sale/orders/profit count PAID orders only — open orders are not sales yet.
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts render with fmtNum so Urdu mode shows Urdu-Indic digits.
// CSV headers are translated too (same keys as the on-screen labels).
function todayStr() {
  // Local date, NOT UTC: toISOString() is UTC, so in PKT mornings it
  // returned yesterday and "today" showed no sales.
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export default function Reports() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const { t, fmtNum } = useLang()
  const [from, setFrom] = useState(todayStr())
  const [to, setTo] = useState(todayStr())
  const [summary, setSummary] = useState(null)
  const [payBreakdown, setPayBreakdown] = useState([])
  const [topItems, setTopItems] = useState([])
  const [lowStock, setLowStock] = useState([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  // Line-chart series toggle: 'sale' | 'profit'. Both series are REAL —
  // derived day by day from the loaded paid orders below — never invented.
  const [chartSeries, setChartSeries] = useState('sale')

  // Stale-data guard (Pass 2): the effect-driven load is cancelled when
  // the business switches mid-fetch, so a late response for the old
  // business can never overwrite the new business's report. Manual
  // reloads (Load button) pass no predicate — they always fetch for the
  // business that is current when they run.
  async function load(isCancelled = () => false) {
    if (!business?.id || pinSession) return
    setBusy(true)
    setErr('')
    try {
      const fromISO = new Date(`${from}T00:00:00`).toISOString()
      const toISO = new Date(`${to}T23:59:59.999`).toISOString()
      const [{ data: orders, error: oerr }, { data: products }] = await Promise.all([
        supabase.from('orders').select('id, order_no, total, cost_total, discount, status, created_at')
          .eq('business_id', business.id).gte('created_at', fromISO).lte('created_at', toISO)
          .order('created_at', { ascending: false }),
        supabase.from('products').select('name, stock, low_stock_at').eq('business_id', business.id),
      ])
      if (oerr) throw oerr
      if (isCancelled()) return
      const valid = (orders || []).filter((o) => o.status === 'paid')
      const ids = valid.map((o) => o.id)
      let payments = []
      let items = []
      if (ids.length) {
        const [payRes, itemRes] = await Promise.all([
          supabase.from('payments').select('order_id, method, amount').in('order_id', ids),
          supabase.from('order_items').select('order_id, qty, price, line_total, products(name)').in('order_id', ids),
        ])
        if (isCancelled()) return
        payments = payRes.data || []
        items = itemRes.data || []
      }
      setSummary({
        sale: valid.reduce((s, o) => s + Number(o.total || 0), 0),
        count: valid.length,
        profit: valid.reduce((s, o) => s + (Number(o.total || 0) - Number(o.cost_total || 0)), 0),
        discount: valid.reduce((s, o) => s + Number(o.discount || 0), 0),
        orders: valid,
      })
      const byMethod = {}
      for (const p of payments) byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount || 0)
      setPayBreakdown(Object.entries(byMethod).map(([method, amount]) => ({ method, amount })).sort((a, b) => b.amount - a.amount))
      const byItem = {}
      for (const it of items) {
        const name = it.products?.name || t('rep.item')
        if (!byItem[name]) byItem[name] = { name, qty: 0, revenue: 0 }
        byItem[name].qty += Number(it.qty || 0)
        byItem[name].revenue += Number(it.line_total || 0)
      }
      setTopItems(Object.values(byItem).sort((a, b) => b.revenue - a.revenue).slice(0, 10))
      setLowStock((products || []).filter((p) => Number(p.stock || 0) <= Number(p.low_stock_at || 0)))
    } catch (e) {
      if (!isCancelled()) setErr(e.message || t('rep.load_failed'))
    } finally {
      if (!isCancelled()) setBusy(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    load(() => cancelled)
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  function exportCsv() {
    if (!summary) return
    const rows = [
      [t('rep.csv_title'), t('rep.csv_range', { from, to }), business?.name || ''],
      [t('rep.csv_total_sale'), summary.sale],
      [t('rep.csv_orders'), summary.count],
      [t('rep.csv_profit'), summary.profit],
      [t('rep.csv_discount'), summary.discount],
      [],
      [t('rep.csv_order_no'), t('rep.csv_date'), t('rep.csv_status'), t('rep.csv_total')],
      ...summary.orders.map((o) => [o.order_no, new Date(o.created_at).toISOString(), o.status, o.total]),
      [],
      [t('rep.csv_method'), t('rep.csv_amount')],
      ...payBreakdown.map((p) => [p.method, p.amount]),
      [],
      [t('rep.csv_top_item'), t('rep.csv_qty'), t('rep.csv_revenue')],
      ...topItems.map((it) => [it.name, it.qty, it.revenue]),
    ]
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `zyam-pos-report-${from}-to-${to}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const inputCls = 'rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-lime/60'

  // Daily line-chart series, derived ONLY from the loaded paid orders
  // (summary.orders): one point per calendar day in the selected range,
  // sale = day's order totals, profit = day's totals − cost totals.
  // Rendered ONLY when the range holds 2–62 days: a 1-day range has no
  // line to draw, and a very long range would crowd 100+ points into one
  // tiny chart. Zero-sale days are real zeros, not gaps.
  const daily = useMemo(() => {
    if (!summary) return null
    const fromD = new Date(`${from}T00:00:00`)
    const toD = new Date(`${to}T00:00:00`)
    const days = Math.round((toD - fromD) / 86400000) + 1
    if (!Number.isFinite(days) || days < 2 || days > 62) return null
    const byDay = {}
    for (const o of summary.orders) {
      const d = new Date(o.created_at)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      if (!byDay[key]) byDay[key] = { sale: 0, profit: 0 }
      byDay[key].sale += Number(o.total || 0)
      byDay[key].profit += Number(o.total || 0) - Number(o.cost_total || 0)
    }
    const labels = []
    const sale = []
    const profit = []
    for (let i = 0; i < days; i++) {
      const d = new Date(fromD)
      d.setDate(d.getDate() + i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      labels.push(key)
      sale.push(byDay[key]?.sale || 0)
      profit.push(byDay[key]?.profit || 0)
    }
    return { labels, sale, profit }
  }, [summary, from, to])

  // Proportional bars scale against the largest real value in the list.
  const maxPay = payBreakdown.reduce((m, p) => Math.max(m, p.amount), 0) || 1
  const maxItem = topItems.reduce((m, it) => Math.max(m, it.revenue), 0) || 1

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <PageHeader icon="chart" title={t('nav.reports')} subtitle={t('rep.subtitle')} />
        {loading ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">{t('rep.login_prompt')} <a href="#/login" className="font-semibold text-lime">{t('rep.login_link')}</a></p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('rep.pin_blocked')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap items-end gap-2">
              <label className="text-xs text-white/60">{t('rep.from')}
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} ml-2`} />
              </label>
              <label className="text-xs text-white/60">{t('rep.to')}
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} ml-2`} />
              </label>
              <button onClick={load} disabled={busy} className="rounded-full bg-lime px-5 py-2 font-bold text-ink disabled:opacity-50">{busy ? t('common.loading') : t('rep.load_button')}</button>
              <button onClick={exportCsv} disabled={!summary} className="rounded-full border border-white/20 px-5 py-2 font-semibold disabled:opacity-50">{t('rep.csv_export')}</button>
            </div>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            {busy && !summary ? (
              <div className="anim-stagger mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-hidden>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="space-y-2 rounded-2xl bg-midnight-card p-4">
                    <div className="skeleton h-4 w-1/2" />
                    <div className="skeleton h-7 w-2/3" />
                  </div>
                ))}
              </div>
            ) : null}
            {summary && (
              <>
                <div className="anim-stagger mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: t('rep.total_sale'), value: summary.sale, format: fmtRs },
                    { label: t('rep.orders'), value: summary.count, format: fmtNum },
                    { label: t('rep.profit'), value: summary.profit, format: fmtRs },
                    { label: t('rep.discount'), value: summary.discount, format: fmtRs },
                  ].map((card) => (
                    <div key={card.label} className="card-lift rounded-2xl bg-midnight-card p-4">
                      <div className="text-sm text-white/60">{card.label}</div>
                      <div className="tnum mt-1 text-2xl font-bold text-lime">
                        <CountUp value={card.value} format={card.format} />
                      </div>
                    </div>
                  ))}
                </div>
                {daily && (
                  <div className="mt-6 rounded-2xl bg-midnight-card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="font-bold">{chartSeries === 'sale' ? t('rep.total_sale') : t('rep.profit')}</h2>
                      {/* Pill toggle — two REAL series (daily sale vs daily
                          profit from the loaded orders); the thumb slides
                          between them. No toggle is shown when there is no
                          chart (see `daily` above). */}
                      <div className="relative flex rounded-full bg-white/5 p-1">
                        <span
                          aria-hidden
                          className="pill-thumb absolute left-1 top-1 bottom-1 w-[calc(50%-4px)] rounded-full bg-lime"
                          style={{ transform: chartSeries === 'profit' ? 'translateX(100%)' : 'translateX(0)' }}
                        />
                        {[
                          { key: 'sale', label: t('rep.total_sale') },
                          { key: 'profit', label: t('rep.profit') },
                        ].map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setChartSeries(opt.key)}
                            className={`relative z-10 flex-1 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${chartSeries === opt.key ? 'text-ink' : 'text-white/70 hover:text-white'}`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="mt-4">
                      <Sparkline
                        key={chartSeries}
                        points={chartSeries === 'sale' ? daily.sale : daily.profit}
                        labels={daily.labels.map((d, i) => `${d}: ${fmtRs((chartSeries === 'sale' ? daily.sale : daily.profit)[i])}`)}
                        width={560}
                        height={160}
                        color={chartSeries === 'sale' ? '#c6f135' : '#4ade80'}
                      />
                    </div>
                    <div className="mt-2 flex justify-between text-xs text-white/40">
                      <span className="tnum">{daily.labels[0]}</span>
                      <span className="tnum">{daily.labels[daily.labels.length - 1]}</span>
                    </div>
                  </div>
                )}
                <div className="anim-stagger mt-6 grid gap-6 lg:grid-cols-3">
                  <div className="rounded-2xl bg-midnight-card p-4">
                    <h2 className="font-bold">{t('rep.payment_methods')}</h2>
                    {payBreakdown.length === 0 ? (
                      <EmptyState icon="wallet" title={t('rep.no_payments')} />
                    ) : payBreakdown.map((p, i) => (
                      <div key={p.method} className="mt-3">
                        <div className="flex justify-between text-sm">
                          <span className="capitalize">{p.method}</span>
                          <span className="tnum">{fmtRs(p.amount)}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
                          <div
                            className="anim-bar-grow-x h-full rounded-full bg-lime/70"
                            style={{ width: `${(p.amount / maxPay) * 100}%`, animationDelay: `${i * 60}ms` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-2xl bg-midnight-card p-4">
                    <h2 className="font-bold">{t('rep.top_items')}</h2>
                    {topItems.length === 0 ? (
                      <EmptyState icon="chart" title={t('rep.no_sales')} />
                    ) : topItems.map((it, i) => (
                      <div key={it.name} className="mt-3">
                        <div className="flex justify-between gap-2 text-sm">
                          <span className="min-w-0 flex-1">{it.name} <span className="text-white/40">× {fmtNum(it.qty)}</span></span>
                          <span className="tnum shrink-0">{fmtRs(it.revenue)}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
                          <div
                            className="anim-bar-grow-x h-full rounded-full bg-lime/70"
                            style={{ width: `${(it.revenue / maxItem) * 100}%`, animationDelay: `${i * 60}ms` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-2xl bg-midnight-card p-4">
                    <h2 className="font-bold">{t('rep.low_stock')}</h2>
                    {lowStock.length === 0 ? (
                      <EmptyState icon="box" title={t('rep.no_low_stock')} />
                    ) : lowStock.map((p) => (
                      <div key={p.name} className="mt-2 flex justify-between text-sm">
                        <span>{p.name}</span>
                        <span className="tnum text-warn">{t('rep.left', { count: Number(p.stock || 0) })}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </>
        )}
        <p className="mt-6"><a href="#/pos" className="text-lime">← {t('common.back_to_dashboard')}</a></p>
      </div>
    </div>
  )
}
