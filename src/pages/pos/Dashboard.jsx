import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { businessSetPin, checkAccess, ensureBusiness } from '../../lib/api'
import { getBusinessLinks, PENDING_PIN_KEY, PENDING_PIN_MAX_AGE_MS } from '../../lib/links'
import { MODES } from '../../lib/modes'
import { useBusiness, fmtRs, fmtDateTime, startOfTodayISO } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import CountUp from '../../components/CountUp'
import Sparkline from '../../components/Sparkline'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/icons'

// One shareable link row: icon + label + note + the link itself + a copy
// button of its own (each row tracks its own "Copied" state).
function LinkRow({ icon, label, note, url }) {
  const { t } = useLang()
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)

  async function copy() {
    setCopyFailed(false)
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // No clipboard access: the link text below stays selectable, so the
      // user can still copy it by hand.
      setCopyFailed(true)
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime">
          <Icon name={icon} size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{label}</p>
          <p className="text-xs text-white/50">{note}</p>
        </div>
        <button onClick={copy} className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink transition hover:brightness-110 active:scale-[0.98]">
          <Icon name={copied ? 'check' : 'copy'} size={14} />
          {copied ? t('dash.link_copied') : t('dash.copy_link')}
        </button>
      </div>
      <p className="mt-2 break-all text-sm text-white/80">{url}</p>
      {copyFailed && <p className="mt-1 text-xs text-white/60">{t('dash.pin_copy_failed')}</p>}
    </div>
  )
}

// --- Real-data helpers (client-side aggregation of the bounded 30-day
// orders query — nothing here is invented) --------------------------------

function dayKey(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function dayLabel(key) {
  // 'Mon 12' style short label from a local YYYY-MM-DD key.
  const d = new Date(`${key}T12:00:00`)
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })
}

// Last `days` days (oldest → today) with paid sale + paid count + open
// orders created each day, aggregated from the orders rows.
function buildDaySeries(orders, days) {
  const out = []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    out.push({ key: dayKey(d), label: dayLabel(dayKey(d)), sale: 0, count: 0, open: 0 })
  }
  const byKey = new Map(out.map((d) => [d.key, d]))
  for (const o of orders || []) {
    const slot = byKey.get(dayKey(new Date(o.created_at)))
    if (!slot) continue
    if (o.status === 'paid') {
      slot.sale += Number(o.total || 0)
      slot.count += 1
    } else if (o.status === 'open') {
      slot.open += 1
    }
  }
  return out
}

// % change of `now` vs `before`; null when there is no honest baseline
// (previous period was 0 — a % would be invented).
function pctChange(now, before) {
  if (!before || before <= 0) return null
  return Math.round(((now - before) / before) * 100)
}

const DONUT_COLORS = { paid: '#C6F135', open: '#F59E0B', voided: '#EF4444' }

// Dashboard — REAL KPIs from Supabase. No hardcoded numbers anywhere:
// today's sale + orders today come from orders, low stock from products,
// pending orders from open orders. PIN sessions read pin_dashboard RPC data.
// Charts, sparklines, donut and recent orders all aggregate the same
// bounded 30-day orders query client-side — never invented.
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts render with fmtNum so Urdu mode shows Urdu-Indic digits.
export default function Dashboard() {
  const { business, businesses, switchBusiness, pinSession, pinKpis, loading, error, authed } = useBusiness()
  const { t, fmtNum } = useLang()
  const [kpis, setKpis] = useState(null)
  const [kpiLoading, setKpiLoading] = useState(false)
  const [access, setAccess] = useState(null)
  // Bounded history: last 30 days of orders (one query) + item counts for
  // the most recent orders. Drives the chart, sparklines, donut and the
  // recent-orders list. Authed sessions only — PIN sessions have no
  // direct table access and keep the pin_dashboard KPIs.
  const [history, setHistory] = useState(null)
  const [chartDays, setChartDays] = useState(7)
  const [hoverDay, setHoverDay] = useState(null)
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')
  const [pinMsg, setPinMsg] = useState('')
  // "Complete your setup" — for accounts created before migration 009
  // (e.g. Zyam's 1.zyaam test signup): logged in but no business row yet.
  const [setupName, setSetupName] = useState('')
  const [setupMode, setSetupMode] = useState('restaurant_one')
  const [setupMsg, setSetupMsg] = useState('')

  function modeLabel(key) {
    const k = `mode.${key || ''}`
    return t(k) !== k ? t(k) : (MODES.find((m) => m.key === key)?.label || key || '—')
  }

  async function completeSetup(e) {
    e.preventDefault()
    if (!setupName.trim()) return setSetupMsg(t('dash.setup_name_required'))
    try {
      const res = await ensureBusiness(setupName.trim(), setupMode)
      if (res?.ok) window.location.reload()
      else setSetupMsg(t('dash.setup_failed'))
    } catch (err) {
      setSetupMsg(err.message || t('dash.setup_failed'))
    }
  }

  useEffect(() => {
    if (!business?.id || pinSession) return
    let cancelled = false
    async function load() {
      setKpiLoading(true)
      try {
        const today = startOfTodayISO()
        const thirtyDaysAgo = new Date()
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
        thirtyDaysAgo.setHours(0, 0, 0, 0)
        const [{ data: orders }, { data: products }] = await Promise.all([
          supabase.from('orders').select('id, order_no, total, status, type, payment_method, created_at').eq('business_id', business.id).gte('created_at', thirtyDaysAgo.toISOString()).order('created_at', { ascending: false }).limit(1000),
          supabase.from('products').select('name, stock, low_stock_at').eq('business_id', business.id),
        ])
        if (cancelled) return
        const all = orders || []
        const todays = all.filter((o) => o.created_at >= today)
        // Sale = PAID orders only. Open (unpaid) orders are not sales yet —
        // counting them inflated "Today's sale" with money not received.
        const paidToday = todays.filter((o) => o.status === 'paid')
        const sale = paidToday.reduce((s, o) => s + Number(o.total || 0), 0)
        const low = (products || [])
          .filter((p) => Number(p.stock || 0) <= Number(p.low_stock_at || 0))
          .map((p) => p.name)
          .slice(0, 5)
        setKpis({
          sale,
          orders: paidToday.length,
          low,
          pending: todays.filter((o) => o.status === 'open').length,
        })
        // Recent orders (latest 6) + how many items each one has, from
        // order_items — one small bounded query on those 6 ids only.
        const recent = all.slice(0, 6)
        let itemCounts = {}
        if (recent.length) {
          const ids = recent.map((o) => o.id)
          const { data: items } = await supabase.from('order_items').select('order_id, qty').in('order_id', ids)
          if (cancelled) return
          for (const it of items || []) itemCounts[it.order_id] = (itemCounts[it.order_id] || 0) + Number(it.qty || 0)
        }
        if (cancelled) return
        setHistory({ orders: all, recent, itemCounts })
        try {
          const acc = await checkAccess(business.id)
          if (!cancelled) setAccess(acc)
        } catch { /* access check is advisory here */ }
      } finally {
        if (!cancelled) setKpiLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [business?.id, pinSession])

  // Pending PIN from signup (see Signup.jsx + lib/links.js): when the
  // client registered while email confirmation was ON, the PIN popup
  // collected the PIN but there was no session to save it with. Apply it
  // once, here, on the first Dashboard load after login — only when the
  // pending email matches the logged-in user, and only while it is fresh
  // (7 days). Cleared on success; a failure leaves the inline PIN form
  // below as the fallback. KEPT in the split deploy (Jobs 2+3): the old
  // link-based signup still sets this pending PIN, so the new dashboard
  // must still apply it — otherwise a new client's signup PIN would
  // silently never be set.
  const pendingPinTried = useRef(false)
  useEffect(() => {
    if (!business?.id || pinSession || pendingPinTried.current) return
    let raw = null
    try { raw = localStorage.getItem(PENDING_PIN_KEY) } catch { raw = null }
    if (!raw) return
    let pending = null
    try { pending = JSON.parse(raw) } catch { pending = null }
    if (!pending?.pin || !/^[0-9]{6}$/.test(pending.pin)) {
      try { localStorage.removeItem(PENDING_PIN_KEY) } catch { /* ignore */ }
      return
    }
    if (pending.at && Date.now() - Number(pending.at) > PENDING_PIN_MAX_AGE_MS) {
      try { localStorage.removeItem(PENDING_PIN_KEY) } catch { /* ignore */ }
      return
    }
    pendingPinTried.current = true
    ;(async () => {
      try {
        const { data } = await supabase.auth.getUser()
        const loggedEmail = data?.user?.email ? String(data.user.email).toLowerCase() : ''
        if (pending.email && loggedEmail && loggedEmail !== String(pending.email).toLowerCase()) return
        const res = await businessSetPin(pending.pin)
        if (res?.ok) {
          try { localStorage.removeItem(PENDING_PIN_KEY) } catch { /* ignore */ }
          setPinMsg(t('dash.pin_applied'))
        }
      } catch {
        setPinMsg(t('dash.pin_apply_failed'))
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  async function savePin(e) {
    e.preventDefault()
    if (!/^[0-9]{6}$/.test(pin1)) return setPinMsg(t('dash.pin_only_digits'))
    if (pin1 !== pin2) return setPinMsg(t('dash.pin_mismatch'))
    try {
      const res = await businessSetPin(pin1)
      if (res?.ok) {
        setPinMsg(t('dash.pin_saved'))
        setPin1('')
        setPin2('')
      }
    } catch (err) {
      setPinMsg(err.message)
    }
  }

  // PIN-session KPIs (pin_dashboard RPC) — field names are read defensively.
  const pinSale = pinKpis ? (pinKpis.today_sale ?? pinKpis.todays_sale ?? pinKpis.total_sale ?? pinKpis.sale ?? null) : null
  const pinOrders = pinKpis ? (pinKpis.orders_today ?? pinKpis.orders ?? pinKpis.order_count ?? null) : null
  const pinLowRaw = pinKpis ? (pinKpis.low_stock ?? pinKpis.low_stock_items ?? null) : null
  const pinLow = Array.isArray(pinLowRaw) ? pinLowRaw.map((x) => (typeof x === 'string' ? x : x?.name)).filter(Boolean) : null
  const pinPending = pinKpis ? (pinKpis.pending_orders ?? pinKpis.open_orders ?? pinKpis.pending ?? null) : null

  const accessBlocked = access && access.allowed === false
  const accessMsg =
    access?.reason === 'frozen' ? t('dash.access_frozen')
    : access?.reason === 'suspended' ? t('dash.access_suspended')
    : access?.reason === 'trial_expired' ? t('dash.access_trial_expired')
    : access?.reason === 'business_not_found' ? t('dash.access_not_found')
    : ''

  // 7-day trend series (authed only) + vs-previous-7-days deltas for the
  // sale / orders cards. Low stock has no history table, so it gets no
  // sparkline and no delta — its card shows the item names instead.
  const series7 = useMemo(() => (history ? buildDaySeries(history.orders, 7) : null), [history])
  const series14 = useMemo(() => (history ? buildDaySeries(history.orders, 14) : null), [history])
  const saleDelta = series7 && series14
    ? pctChange(series7.reduce((s, d) => s + d.sale, 0), series14.slice(0, 7).reduce((s, d) => s + d.sale, 0))
    : null
  const ordersDelta = series7 && series14
    ? pctChange(series7.reduce((s, d) => s + d.count, 0), series14.slice(0, 7).reduce((s, d) => s + d.count, 0))
    : null

  // KPI cards: numeric KPIs count up (Pulso motion pass) via CountUp
  // with the page's own formatters (fmtRs / fmtNum — Urdu digits and the
  // Rs prefix stay exactly as before). Low stock shows item NAMES, not a
  // number, so it stays plain text — counting up a name list would be
  // fake. A null numeric value means "no data yet" and renders '—'.
  // NOTE: no "updated just now" pulse chip — no real updated-at timestamp
  // exists on this data, and a ticking clock would be invented.
  const lowNames = pinSession ? pinLow : (kpis ? kpis.low : null)
  const lowText = lowNames ? (lowNames.length ? lowNames.join(', ') : t('dash.none')) : null
  const cards = pinSession
    ? [
        { label: t('dash.today_sale'), icon: 'money', value: pinSale, format: fmtRs, spark: null, delta: null },
        { label: t('dash.orders_today'), icon: 'receipt', value: pinOrders, format: fmtNum, spark: null, delta: null },
        { label: t('dash.low_stock'), icon: 'alert', value: lowNames ? lowNames.length : null, format: fmtNum, text: lowText, spark: null, delta: null },
        { label: t('dash.pending_orders'), icon: 'clock', value: pinPending, format: fmtNum, spark: null, delta: null },
      ]
    : [
        { label: t('dash.today_sale'), icon: 'money', value: kpis ? kpis.sale : null, format: fmtRs, spark: series7 ? series7.map((d) => d.sale) : null, sparkLabels: series7 ? series7.map((d) => `${d.label}: ${fmtRs(d.sale)}`) : null, delta: saleDelta },
        { label: t('dash.orders_today'), icon: 'receipt', value: kpis ? kpis.orders : null, format: fmtNum, spark: series7 ? series7.map((d) => d.count) : null, sparkLabels: series7 ? series7.map((d) => `${d.label}: ${fmtNum(d.count)}`) : null, delta: ordersDelta },
        { label: t('dash.low_stock'), icon: 'alert', value: kpis ? kpis.low.length : null, format: fmtNum, text: lowText, spark: null, delta: null },
        { label: t('dash.pending_orders'), icon: 'clock', value: kpis ? kpis.pending : null, format: fmtNum, spark: series7 ? series7.map((d) => d.open) : null, sparkLabels: series7 ? series7.map((d) => `${d.label}: ${fmtNum(d.open)}`) : null, delta: null },
      ]

  // Sales chart series for the selected period (7 / 30 days), from the
  // same bounded query. Bars = paid sale per day; the drawn line over
  // them = paid orders per day (own scale, normalised to its max).
  const chartSeries = useMemo(
    () => (history ? buildDaySeries(history.orders, chartDays) : null),
    [history, chartDays],
  )
  const chartMaxSale = chartSeries ? Math.max(0, ...chartSeries.map((d) => d.sale)) : 0
  const chartMaxCount = chartSeries ? Math.max(0, ...chartSeries.map((d) => d.count)) : 0
  const chartTotal = chartSeries ? chartSeries.reduce((s, d) => s + d.sale, 0) : null
  const chartHasData = chartSeries ? chartSeries.some((d) => d.sale > 0 || d.count > 0) : false
  const chartLine = chartSeries && chartMaxCount > 0
    ? chartSeries.map((d, i) => `${((i + 0.5) / chartSeries.length * 100).toFixed(1)},${(100 - (d.count / chartMaxCount) * 78 - 8).toFixed(1)}`).join(' ')
    : ''

  // Donut — orders by status in the last 30 days (paid / open / voided),
  // from the same bounded query. Centre = paid share of all orders.
  const donut = useMemo(() => {
    if (!history) return null
    const counts = { paid: 0, open: 0, voided: 0 }
    for (const o of history.orders) {
      if (o.status === 'paid') counts.paid += 1
      else if (o.status === 'open') counts.open += 1
      else if (o.status === 'void' || o.status === 'voided') counts.voided += 1
    }
    const total = counts.paid + counts.open + counts.voided
    return { counts, total, paidShare: total > 0 ? Math.round((counts.paid / total) * 100) : null }
  }, [history])
  const donutR = 56
  const donutC = 2 * Math.PI * donutR

  function statusPill(status) {
    if (status === 'paid') return { icon: 'checkCircle', cls: 'bg-lime/15 text-lime', label: t('bill.status_paid') }
    if (status === 'open') return { icon: 'clock', cls: 'bg-warn/15 text-warn', label: t('bill.status_open') }
    return { icon: 'xCircle', cls: 'bg-bad/15 text-bad', label: t('bill.status_voided') }
  }

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        {loading ? (
          <p className="text-white/60">{t('common.loading')}</p>
        ) : error && !business ? (
          // A failed business load used to fall through to the generic
          // "Login karein" card with no error shown. Show the error + Retry.
          <div className="rounded-2xl bg-midnight-card p-6">
            <h1 className="font-display text-2xl font-extrabold">{t('dash.load_failed')}</h1>
            <p className="mt-2 text-sm text-white/70">{error}</p>
            <button onClick={() => window.location.reload()} className="mt-4 rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('dash.retry')}</button>
            <a href="#/login" className="ml-3 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">{t('common.login_email')}</a>
          </div>
        ) : !business && authed && !pinSession ? (
          <div className="rounded-2xl bg-midnight-card p-6">
            <h1 className="font-display text-2xl font-extrabold">{t('dash.setup_title')}</h1>
            <p className="mt-2 text-sm text-white/60">{t('dash.setup_body')}</p>
            <form onSubmit={completeSetup} className="mt-4 space-y-3">
              <input required value={setupName} onChange={(e) => setSetupName(e.target.value)} placeholder={t('set.business_name')} className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none" />
              <select value={setupMode} onChange={(e) => setSetupMode(e.target.value)} className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none">
                {MODES.map((m) => (
                  <option key={m.key} value={m.key}>{modeLabel(m.key)}</option>
                ))}
              </select>
              <button className="w-full rounded-full bg-lime py-3 font-bold text-ink">{t('dash.setup_button')}</button>
            </form>
            {setupMsg && <p className="mt-3 text-sm text-white/80">{setupMsg}</p>}
          </div>
        ) : !business ? (
          <div className="rounded-2xl bg-midnight-card p-6">
            <h1 className="font-display text-2xl font-extrabold">{t('dash.login_title')}</h1>
            <p className="mt-2 text-sm text-white/60">{t('dash.login_body')}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a href="#/login" className="rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
              <a href="#/" className="rounded-full border border-white/20 px-5 py-3 font-semibold">{t('common.back_to_website')}</a>
            </div>
          </div>
        ) : (
          <>
            <PageHeader
              icon="dashboard"
              title={`${t('nav.dashboard')} — ${business.name}`}
              subtitle={pinSession ? t('dash.subtitle_pin') : t('dash.subtitle_live')}
            />
            {error && <p className="mt-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{error}</p>}
            {accessBlocked && (
              <div className="mt-4 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm font-semibold text-warn">
                {accessMsg}
              </div>
            )}
            {pinSession && !pinKpis && (
              <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/70">
                {t('dash.pin_kpi_note_a')}<a href="#/login" className="font-semibold text-lime">{t('common.login_email')}</a>{t('dash.pin_kpi_note_b')}
              </p>
            )}

            {/* Rich stat cards — icon chip, count-up value, 7-day sparkline
                (real per-day series) and a vs-previous-7-days chip where a
                baseline exists. Low stock shows item names, not a fake
                trend: there is no stock-history table to draw one from. */}
            <div className="anim-stagger mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {cards.map((card) => (
                <div key={card.label} className="card-lift rounded-2xl bg-midnight-card p-4">
                  <div className="flex items-center gap-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime">
                      <Icon name={card.icon} size={18} />
                    </span>
                    <div className="min-w-0 flex-1 text-sm text-white/60">{card.label}</div>
                    {card.delta != null && (
                      <span className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold ${card.delta >= 0 ? 'bg-lime/15 text-lime' : 'bg-bad/15 text-bad'}`}>
                        <Icon name="trend" size={12} />
                        {card.delta >= 0 ? '+' : ''}{fmtNum(card.delta)}%
                      </span>
                    )}
                  </div>
                  <div className="tnum mt-2 text-2xl font-bold text-lime">
                    {kpiLoading && !pinSession ? '…' : card.value != null ? (
                      <CountUp value={card.value} format={card.format} />
                    ) : (
                      card.text ?? '—'
                    )}
                  </div>
                  {card.spark ? (
                    <div className="mt-2 h-9">
                      <Sparkline points={card.spark} labels={card.sparkLabels} color="#c6f135" />
                    </div>
                  ) : (
                    <p className="mt-2 truncate text-xs text-white/50" title={card.text || undefined}>
                      {kpiLoading && !pinSession ? '…' : (card.text ?? '—')}
                    </p>
                  )}
                  {card.delta != null && (
                    <p className="mt-1 text-[11px] text-white/40">{t('dash.vs_prev_7d')}</p>
                  )}
                </div>
              ))}
            </div>

            {/* Quick actions */}
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#/pos/billing" className="btn-press inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 font-bold text-ink"><Icon name="receipt" size={18} />{t('dash.open_billing')}</a>
              <a href="#/pos/reports" className="btn-press inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 font-semibold"><Icon name="chart" size={18} />{t('dash.reports')}</a>
              <a href="#/" className="btn-press inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 font-semibold"><Icon name="arrowLeft" size={18} />{t('common.back_to_website')}</a>
            </div>

            {/* Charts + donut + recent orders — authed sessions only. PIN
                sessions have no direct order-table access, so they keep
                just the KPI cards above (as before). */}
            {!pinSession && (
              <>
                <div className="anim-stagger mt-6 grid gap-3 lg:grid-cols-3">
                  {/* Sales chart — Inventory-style bar chart with a
                      Pulso-style drawing line over it, pill period toggle
                      (7 / 30 days) and a hover tooltip with the real
                      day total + order count. */}
                  <div className="card-lift rounded-2xl bg-midnight-card p-5 lg:col-span-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime">
                        <Icon name="trend" size={18} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h2 className="font-display text-lg font-extrabold">{t('dash.chart_title', { days: fmtNum(chartDays) })}</h2>
                        <p className="text-xs text-white/50">
                          {chartTotal != null ? `${t('dash.chart_total')}: ${fmtRs(chartTotal)}` : '…'}
                        </p>
                      </div>
                      <div className="flex shrink-0 rounded-full border border-white/10 bg-white/5 p-1" role="group" aria-label={t('dash.chart_title', { days: fmtNum(chartDays) })}>
                        {[7, 30].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => { setChartDays(d); setHoverDay(null) }}
                            aria-pressed={chartDays === d}
                            className={chartDays === d ? 'rounded-full bg-lime px-3 py-1 text-xs font-bold text-ink' : 'rounded-full px-3 py-1 text-xs font-semibold text-white/70'}
                          >
                            {d === 7 ? t('dash.chart_7d') : t('dash.chart_30d')}
                          </button>
                        ))}
                      </div>
                    </div>
                    {kpiLoading ? (
                      <p className="py-10 text-sm text-white/60">{t('common.loading')}</p>
                    ) : !chartHasData ? (
                      <EmptyState icon="chart" vector="EmptyOrders" title={t('dash.chart_no_data')} />
                    ) : (
                      <div key={chartDays}>
                        <div className="mt-4 flex items-center gap-4 text-xs text-white/60">
                          <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-lime" />{t('dash.chart_sale_legend')}</span>
                          <span className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 rounded bg-white/70" />{t('dash.chart_orders_legend')}</span>
                          <span className="ml-auto text-white/40">{fmtRs(chartMaxSale)}</span>
                        </div>
                        <div className="relative mt-2">
                          <div className="flex h-44 items-end gap-1 sm:gap-1.5" onMouseLeave={() => setHoverDay(null)}>
                            {chartSeries.map((d, i) => {
                              const pct = chartMaxSale > 0 ? (d.sale / chartMaxSale) * 100 : 0
                              return (
                                <div
                                  key={d.key}
                                  className="relative flex h-full min-w-0 flex-1 items-end"
                                  onMouseEnter={() => setHoverDay(i)}
                                >
                                  {hoverDay === i && (
                                    <div
                                      className="anim-tooltip absolute bottom-full z-10 mb-2 whitespace-nowrap rounded-lg border border-white/10 bg-midnight-card px-2.5 py-1.5 text-xs shadow-lg"
                                      style={i < 2 ? { left: 0 } : i > chartSeries.length - 3 ? { right: 0 } : { left: '50%', transform: 'translateX(-50%)' }}
                                    >
                                      <p className="font-bold">{d.label}</p>
                                      <p className="tnum text-lime">{fmtRs(d.sale)}</p>
                                      <p className="text-white/60">{t('dash.chart_orders_count', { count: fmtNum(d.count) })}</p>
                                    </div>
                                  )}
                                  <div
                                    className={`anim-bar-grow w-full rounded-t-md ${d.sale > 0 ? 'bg-lime' : 'bg-white/10'}`}
                                    style={{ height: `${Math.max(pct, d.sale > 0 ? 4 : 2)}%`, animationDelay: `${i * 25}ms`, opacity: hoverDay === null || hoverDay === i ? 1 : 0.45 }}
                                    title={`${d.label}: ${fmtRs(d.sale)}`}
                                  />
                                </div>
                              )
                            })}
                          </div>
                          {/* Orders-per-day line, drawn over the bars. */}
                          {chartLine && (
                            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-44 w-full text-white" aria-hidden="true">
                              <polyline points={chartLine} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" pathLength={1} vectorEffect="non-scaling-stroke" className="anim-line-draw" opacity={0.85} />
                            </svg>
                          )}
                        </div>
                        <div className="mt-2 flex justify-between text-[11px] text-white/40">
                          {chartSeries.map((d, i) => (
                            <span key={d.key} className="min-w-0 flex-1 text-center">
                              {(chartDays === 7 || i % 5 === 0) ? d.label.split(' ')[1] || d.label : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Donut — orders by status, last 30 days. */}
                  <div className="card-lift rounded-2xl bg-midnight-card p-5">
                    <div className="flex items-center gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime">
                        <Icon name="chart" size={18} />
                      </span>
                      <h2 className="font-display text-lg font-extrabold">{t('dash.donut_title')}</h2>
                    </div>
                    {kpiLoading ? (
                      <p className="py-10 text-sm text-white/60">{t('common.loading')}</p>
                    ) : !donut || donut.total === 0 ? (
                      <EmptyState icon="chart" vector="EmptyOrders" title={t('dash.donut_no_data')} />
                    ) : (
                      <>
                        <div className="relative mx-auto mt-4 h-44 w-44">
                          <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90 text-white" role="img" aria-label={t('dash.donut_title')}>
                            <circle cx="70" cy="70" r={donutR} fill="none" stroke="currentColor" strokeOpacity={0.1} strokeWidth={14} />
                            {(() => {
                              let offset = 0
                              return ['paid', 'open', 'voided'].map((key) => {
                                const n = donut.counts[key]
                                if (n === 0) return null
                                const len = (n / donut.total) * donutC
                                const el = (
                                  <circle
                                    key={key}
                                    cx="70" cy="70" r={donutR} fill="none"
                                    stroke={DONUT_COLORS[key]}
                                    strokeWidth={14}
                                    strokeDasharray={`${Math.max(len - 2, 1)} ${donutC - Math.max(len - 2, 1)}`}
                                    strokeDashoffset={-offset}
                                    strokeLinecap="round"
                                    className="anim-area-fade"
                                  >
                                    <title>{`${key}: ${n}`}</title>
                                  </circle>
                                )
                                offset += len
                                return el
                              })
                            })()}
                          </svg>
                          <div className="absolute inset-0 flex flex-col items-center justify-center">
                            <span className="tnum text-3xl font-extrabold text-lime">{donut.paidShare != null ? `${fmtNum(donut.paidShare)}%` : '—'}</span>
                            <span className="text-xs text-white/50">{t('dash.donut_paid')}</span>
                          </div>
                        </div>
                        <ul className="mt-4 space-y-2">
                          {[
                            { key: 'paid', label: t('dash.donut_paid') },
                            { key: 'open', label: t('dash.donut_open') },
                            { key: 'voided', label: t('dash.donut_voided') },
                          ].map(({ key, label }) => (
                            <li key={key} className="flex items-center gap-2 text-sm">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: DONUT_COLORS[key] }} />
                              <span className="flex-1 text-white/70">{label}</span>
                              <span className="tnum font-bold">{fmtNum(donut.counts[key])}</span>
                              <span className="tnum w-10 text-right text-xs text-white/50">
                                {donut.total > 0 ? `${fmtNum(Math.round((donut.counts[key] / donut.total) * 100))}%` : '—'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </div>

                {/* Recent orders — latest 6, with item count, total, status
                    pill and time; links to the full Orders tab. */}
                <div className="card-lift mt-3 rounded-2xl bg-midnight-card p-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime">
                      <Icon name="receipt" size={18} />
                    </span>
                    <h2 className="min-w-0 flex-1 font-display text-lg font-extrabold">{t('dash.recent_title')}</h2>
                    <a href="#/pos/orders" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/20 px-4 py-1.5 text-sm font-semibold">
                      {t('dash.recent_view_all')}
                      <Icon name="chevronRight" size={14} />
                    </a>
                  </div>
                  {kpiLoading ? (
                    <p className="py-6 text-sm text-white/60">{t('common.loading')}</p>
                  ) : !history || history.recent.length === 0 ? (
                    <EmptyState icon="receipt" vector="EmptyOrders" title={t('dash.recent_no_orders')} />
                  ) : (
                    <ul className="mt-2 divide-y divide-white/5">
                      {history.recent.map((o) => {
                        const pill = statusPill(o.status)
                        const items = history.itemCounts[o.id]
                        return (
                          <li key={o.id} className="flex flex-wrap items-center gap-2 py-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/5 text-lime">
                              <Icon name="receipt" size={16} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold">{t('bill.order_no', { no: o.order_no })}</p>
                              <p className="text-xs text-white/50">
                                {items != null ? t('dash.recent_items', { count: fmtNum(items) }) : '…'}
                                {' · '}
                                {fmtDateTime(o.created_at)}
                              </p>
                            </div>
                            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${pill.cls}`}>
                              <Icon name={pill.icon} size={12} />
                              {pill.label}
                            </span>
                            <span className="tnum w-24 shrink-0 text-right text-sm font-bold text-lime">{fmtRs(o.total)}</span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </>
            )}

            {/* Your links — owner dashboard, customer and cashier links,
                each with its own copy button. The customer link matches
                the business mode (school/academy get the public school
                site, every other mode the customer ordering web). Below
                them the PIN form that makes the owner link work. */}
            <div className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
              <h2 className="font-display text-xl font-extrabold">{t('dash.links_title')}</h2>
              <p className="mt-1 text-sm text-white/60">
                {t('dash.links_body')}
              </p>
              {(() => {
                const links = getBusinessLinks(window.location.origin, business.mode, business.slug)
                return (
                  <>
                    <LinkRow icon="pin" label={t('dash.link_owner')} note={t('dash.link_owner_note')} url={links.owner} />
                    <LinkRow
                      icon={business.mode === 'school' || business.mode === 'academy' ? 'grad' : 'cart'}
                      label={t('dash.link_customer')}
                      note={t('dash.link_customer_note')}
                      url={links.customer}
                    />
                    <LinkRow icon="receipt" label={t('dash.link_cashier')} note={t('dash.link_cashier_note')} url={links.cashier} />
                  </>
                )
              })()}
              {pinSession ? (
                <p className="mt-4 text-sm text-white/70">
                  {t('dash.pin_in_session')}
                </p>
              ) : (
                <>
                  <h3 className="mt-6 font-display text-lg font-extrabold">{t('dash.pin_title')}</h3>
                  <p className="mt-1 text-sm text-white/60">
                    {t('dash.pin_body')}
                  </p>
                  <form onSubmit={savePin} className="mt-4 flex flex-wrap gap-2">
                    <input value={pin1} onChange={(e) => setPin1(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder={t('dash.pin_new')} className="w-44 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60" />
                    <input value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder={t('dash.pin_again')} className="w-44 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60" />
                    <button className="rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('dash.pin_save')}</button>
                  </form>
                  {pinMsg && <p className="mt-3 text-sm text-white/80">{pinMsg}</p>}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
