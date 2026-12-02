import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { businessSetPin, checkAccess, ensureBusiness } from '../../lib/api'
import { getBusinessLinks, PENDING_PIN_KEY, PENDING_PIN_MAX_AGE_MS } from '../../lib/links'
import { MODES } from '../../lib/modes'
import { useBusiness, fmtRs, startOfTodayISO } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import CountUp from '../../components/CountUp'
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

// Dashboard — REAL KPIs from Supabase. No hardcoded numbers anywhere:
// today's sale + orders today come from orders, low stock from products,
// pending orders from open orders. PIN sessions read pin_dashboard RPC data.
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts render with fmtNum so Urdu mode shows Urdu-Indic digits.
export default function Dashboard() {
  const { business, businesses, switchBusiness, pinSession, pinKpis, loading, error, authed } = useBusiness()
  const { t, fmtNum } = useLang()
  const [kpis, setKpis] = useState(null)
  const [kpiLoading, setKpiLoading] = useState(false)
  const [access, setAccess] = useState(null)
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
        const [{ data: orders }, { data: products }] = await Promise.all([
          supabase.from('orders').select('total, status, created_at').eq('business_id', business.id).gte('created_at', today),
          supabase.from('products').select('name, stock, low_stock_at').eq('business_id', business.id),
        ])
        if (cancelled) return
        const todays = orders || []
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
  // below as the fallback.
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

  // KPI cards: numeric KPIs count up (Pulso motion pass) via CountUp
  // with the page's own formatters (fmtRs / fmtNum — Urdu digits and the
  // Rs prefix stay exactly as before). Low stock shows item NAMES, not a
  // number, so it stays plain text — counting up a name list would be
  // fake. A null numeric value means "no data yet" and renders '—'.
  // NOTE: no "updated just now" pulse chip — no real updated-at timestamp
  // exists on this data, and a ticking clock would be invented.
  const cards = pinSession
    ? [
        { label: t('dash.today_sale'), value: pinSale, format: fmtRs },
        { label: t('dash.orders_today'), value: pinOrders, format: fmtNum },
        { label: t('dash.low_stock'), text: pinLow ? (pinLow.length ? pinLow.join(', ') : t('dash.none')) : null },
        { label: t('dash.pending_orders'), value: pinPending, format: fmtNum },
      ]
    : [
        { label: t('dash.today_sale'), value: kpis ? kpis.sale : null, format: fmtRs },
        { label: t('dash.orders_today'), value: kpis ? kpis.orders : null, format: fmtNum },
        { label: t('dash.low_stock'), text: kpis ? (kpis.low.length ? kpis.low.join(', ') : t('dash.none')) : null },
        { label: t('dash.pending_orders'), value: kpis ? kpis.pending : null, format: fmtNum },
      ]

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
            <div className="anim-stagger mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {cards.map((card) => (
                <div key={card.label} className="card-lift rounded-2xl bg-midnight-card p-4">
                  <div className="text-sm text-white/60">{card.label}</div>
                  <div className="tnum mt-1 text-2xl font-bold text-lime">
                    {kpiLoading && !pinSession ? '…' : card.value != null ? (
                      <CountUp value={card.value} format={card.format} />
                    ) : (
                      card.text ?? '—'
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#/pos/billing" className="btn-press rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('dash.open_billing')}</a>
              <a href="#/pos/reports" className="btn-press rounded-full border border-white/20 px-5 py-3 font-semibold">{t('dash.reports')}</a>
              <a href="#/" className="btn-press rounded-full border border-white/20 px-5 py-3 font-semibold">{t('common.back_to_website')}</a>
            </div>

            {/* Your links — owner dashboard, customer and cashier links,
                each with its own copy button. The customer link matches
                the business mode (school/academy get the public school
                site, every other mode the customer ordering web). Below
                them the PIN form that makes the owner link work. */}
            <div className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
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
