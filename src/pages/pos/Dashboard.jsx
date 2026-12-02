import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { businessSetPin, checkAccess, ensureBusiness } from '../../lib/api'
import { MODES } from '../../lib/modes'
import { useBusiness, fmtRs, startOfTodayISO } from '../../hooks/useBusiness'
import PosNav from '../../components/PosNav'

// Dashboard — REAL KPIs from Supabase. No hardcoded numbers anywhere:
// today's sale + orders today come from orders, low stock from products,
// pending orders from open orders. PIN sessions read pin_dashboard RPC data.
export default function Dashboard() {
  const { business, businesses, switchBusiness, pinSession, pinKpis, loading, error, authed } = useBusiness()
  const [kpis, setKpis] = useState(null)
  const [kpiLoading, setKpiLoading] = useState(false)
  const [access, setAccess] = useState(null)
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')
  const [pinMsg, setPinMsg] = useState('')
  const [copied, setCopied] = useState(false)
  // "Complete your setup" — for accounts created before migration 009
  // (e.g. Zyam's 1.zyaam test signup): logged in but no business row yet.
  const [setupName, setSetupName] = useState('')
  const [setupMode, setSetupMode] = useState('restaurant_one')
  const [setupMsg, setSetupMsg] = useState('')

  async function completeSetup(e) {
    e.preventDefault()
    if (!setupName.trim()) return setSetupMsg('Business ka naam likhein.')
    try {
      const res = await ensureBusiness(setupName.trim(), setupMode)
      if (res?.ok) window.location.reload()
      else setSetupMsg('Setup complete nahi ho saka — dobara koshish karein.')
    } catch (err) {
      setSetupMsg(err.message || 'Setup complete nahi ho saka.')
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

  const quickLink = business?.slug ? `${window.location.origin}/#/pin/${business.slug}` : ''

  async function savePin(e) {
    e.preventDefault()
    if (!/^[0-9]{6}$/.test(pin1)) return setPinMsg('PIN sirf 6 digits ka hona chahiye.')
    if (pin1 !== pin2) return setPinMsg('Dono PIN match nahi kar rahe.')
    try {
      const res = await businessSetPin(pin1)
      if (res?.ok) {
        setPinMsg('PIN save ho gaya — ab apne special link se sirf PIN se login hoga.')
        setPin1('')
        setPin2('')
      }
    } catch (err) {
      setPinMsg(err.message)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(quickLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setPinMsg('Copy nahi hua — link ko khud select kar ke copy kar lein.')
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
    access?.reason === 'frozen' ? 'Aapka account frozen hai — data safe hai, dobara payment par wahin se continue hoga. Access ke liye Zyam Tech Agency se rabta karein.'
    : access?.reason === 'suspended' ? 'Aapka account suspended hai — access ke liye Zyam Tech Agency se rabta karein.'
    : access?.reason === 'trial_expired' ? 'Aapka 7-day free trial khatam ho gaya — continue karne ke liye subscription lein.'
    : access?.reason === 'business_not_found' ? 'Business nahi mila.'
    : ''

  const cards = pinSession
    ? [
        ['Today’s sale', pinSale != null ? fmtRs(pinSale) : '—'],
        ['Orders today', pinOrders != null ? String(pinOrders) : '—'],
        ['Low stock', pinLow ? (pinLow.length ? pinLow.join(', ') : 'Koi nahi') : '—'],
        ['Pending orders', pinPending != null ? String(pinPending) : '—'],
      ]
    : [
        ['Today’s sale', kpis ? fmtRs(kpis.sale) : '—'],
        ['Orders today', kpis ? String(kpis.orders) : '—'],
        ['Low stock', kpis ? (kpis.low.length ? kpis.low.join(', ') : 'Koi nahi') : '—'],
        ['Pending orders', kpis ? String(kpis.pending) : '—'],
      ]

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        {loading ? (
          <p className="text-white/60">Loading…</p>
        ) : error && !business ? (
          // A failed business load used to fall through to the generic
          // "Login karein" card with no error shown. Show the error + Retry.
          <div className="rounded-2xl bg-midnight-card p-6">
            <h1 className="font-display text-2xl font-extrabold">Load nahi ho saka</h1>
            <p className="mt-2 text-sm text-white/70">{error}</p>
            <button onClick={() => window.location.reload()} className="mt-4 rounded-full bg-lime px-5 py-3 font-bold text-ink">Dobara try karein</button>
            <a href="#/login" className="ml-3 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">Email se login</a>
          </div>
        ) : !business && authed && !pinSession ? (
          <div className="rounded-2xl bg-midnight-card p-6">
            <h1 className="font-display text-2xl font-extrabold">Complete your setup</h1>
            <p className="mt-2 text-sm text-white/60">Aapka account ban gaya hai, lekin business abhi set nahi hua. Neeche apne business ka naam aur type likhein — aapka 7-day free trial shuru ho jayega.</p>
            <form onSubmit={completeSetup} className="mt-4 space-y-3">
              <input required value={setupName} onChange={(e) => setSetupName(e.target.value)} placeholder="Business name" className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none" />
              <select value={setupMode} onChange={(e) => setSetupMode(e.target.value)} className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none">
                {MODES.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>
              <button className="w-full rounded-full bg-lime py-3 font-bold text-ink">Setup complete karein — free trial shuru karein</button>
            </form>
            {setupMsg && <p className="mt-3 text-sm text-white/80">{setupMsg}</p>}
          </div>
        ) : !business ? (
          <div className="rounded-2xl bg-midnight-card p-6">
            <h1 className="font-display text-2xl font-extrabold">Login karein</h1>
            <p className="mt-2 text-sm text-white/60">Dashboard dekhne ke liye pehle login karein.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a href="#/login" className="rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login</a>
              <a href="#/" className="rounded-full border border-white/20 px-5 py-3 font-semibold">Back to website</a>
            </div>
          </div>
        ) : (
          <>
            <h1 className="font-display text-3xl font-extrabold">Dashboard — {business.name}</h1>
            <p className="mt-1 text-white/60">
              {pinSession ? 'PIN session — KPIs PIN dashboard se aa rahe hain. Billing ke liye email login chahiye.' : 'Aaj ki live sale, orders aur stock — sab Supabase se.'}
            </p>
            {error && <p className="mt-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{error}</p>}
            {accessBlocked && (
              <div className="mt-4 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm font-semibold text-warn">
                {accessMsg}
              </div>
            )}
            {pinSession && !pinKpis && (
              <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/70">
                PIN KPIs abhi load nahi ho sake (server update pending) — poora dashboard dekhne ke liye <a href="#/login" className="font-semibold text-lime">email se login karein</a>.
              </p>
            )}
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {cards.map(([label, value]) => (
                <div key={label} className="rounded-2xl bg-midnight-card p-4">
                  <div className="text-sm text-white/60">{label}</div>
                  <div className="tnum mt-1 text-2xl font-bold text-lime">{kpiLoading && !pinSession ? '…' : value}</div>
                </div>
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#/pos/billing" className="rounded-full bg-lime px-5 py-3 font-bold text-ink">Open billing →</a>
              <a href="#/pos/reports" className="rounded-full border border-white/20 px-5 py-3 font-semibold">Reports</a>
              <a href="#/" className="rounded-full border border-white/20 px-5 py-3 font-semibold">Back to website</a>
            </div>

            {/* Quick PIN login — owner sets a 6-digit PIN once; the special link
                #/pin/<slug> then opens the dashboard with just the PIN. */}
            <div className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
              <h2 className="font-display text-xl font-extrabold">Quick PIN login</h2>
              <p className="mt-1 text-sm text-white/60">
                Apna 6-digit PIN set karein — phir apne special link se har dafa sirf PIN likhna hoga, email/password nahi.
              </p>
              {pinSession ? (
                <p className="mt-4 text-sm text-white/70">
                  Aap abhi PIN session mein hain — PIN badalne ke liye <a href="#/login" className="font-semibold text-lime">email/password se login karein</a>.
                </p>
              ) : (
                <>
                  <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                    <span className="break-all text-sm text-white/80">{quickLink}</span>
                    <button onClick={copyLink} className="ml-auto shrink-0 rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink">
                      {copied ? 'Copied ✓' : 'Copy link'}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-white/40">Is link ko desktop par bookmark kar lein — yahi aapke POS ka shortcut hai.</p>
                  <form onSubmit={savePin} className="mt-4 flex flex-wrap gap-2">
                    <input value={pin1} onChange={(e) => setPin1(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="New 6-digit PIN" className="w-44 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60" />
                    <input value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="PIN dobara likhein" className="w-44 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60" />
                    <button className="rounded-full bg-lime px-5 py-3 font-bold text-ink">PIN save karein</button>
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
