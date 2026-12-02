import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness } from '../../hooks/useBusiness'
import { FEATURE_FLAGS } from '../../lib/modes'
import PosNav from '../../components/PosNav'

// Settings — business profile, branding (receipt footer, invoice prefix,
// currency, GST tax rate), feature toggles (settings.features — PosNav reads
// the same settings in real time), printer option.
// GST rate lives in branding.tax_rate — this is the rate place_order reads.
// Theme note: dark theme is the current design; light mode comes later —
// no fake light theme here.
const FLAG_LABELS = {
  billing: 'Billing', kot: 'KOT', tables: 'Tables', inventory: 'Inventory',
  customers: 'Customers', udhaar: 'Udhaar ledger', loyalty: 'Loyalty',
  deals: 'Deals', staff: 'Staff', reports: 'Reports', accounts: 'Chart of Accounts',
  appointments: 'Appointments', leads: 'Leads', whatsapp_orders: 'WhatsApp orders',
  multi_branch: 'Multi-branch', printer: 'Printer', website: 'Free website',
  ai_assistant: 'AI assistant',
}

export default function Settings() {
  const { business, businesses, switchBusiness, pinSession, loading, refetch } = useBusiness()
  const [profile, setProfile] = useState({ name: '', phone: '', whatsapp: '', email: '', address: '', ntn_strn: '' })
  const [branding, setBranding] = useState({ receipt_footer: '', invoice_prefix: '', currency: 'Rs', tax_rate: 5 })
  const [taxOff, setTaxOff] = useState(false)
  const [features, setFeatures] = useState({})
  const [printer, setPrinter] = useState({ enabled: false, size: '80' })
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!business?.id) return
    setProfile({
      name: business.name || '',
      phone: business.phone || '',
      whatsapp: business.whatsapp || '',
      email: business.email || '',
      address: business.address || '',
      ntn_strn: business.ntn_strn || '',
    })
    const b = business.branding || {}
    // GST field is PERCENT in this form (5 = 5%); the DB stores the
    // fraction (0.05). Storing the raw field value broke tax: typing 5
    // saved 5 = 500%, and 0.05 was rejected by the step-0.5 input. A
    // legacy value > 1 is already a percent, so show it as-is.
    const storedTax = b.tax_rate == null ? 0.05 : Number(b.tax_rate)
    const tax = storedTax > 1 ? storedTax : storedTax * 100
    setBranding({
      receipt_footer: b.receipt_footer || '',
      invoice_prefix: b.invoice_prefix || '',
      currency: b.currency || 'Rs',
      tax_rate: tax,
    })
    setTaxOff(tax === 0)
    const feats = {}
    for (const f of FEATURE_FLAGS) feats[f] = business.settings?.features?.[f] !== false
    setFeatures(feats)
    const pr = business.settings?.printer || {}
    // Printer defaults ON when never set: the receipt Print button is
    // gated on this setting, and a business that never touched it should
    // still be able to print.
    setPrinter({ enabled: pr.enabled !== false, size: pr.size === '58' ? '58' : '80' })
    setReady(true)
  }, [business?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e) {
    e.preventDefault()
    if (!business?.id || pinSession) return
    if (!profile.name.trim()) return setMsg('Business ka naam lazmi hai.')
    // Save percent as a fraction: 5 (%) -> 0.05 in branding.tax_rate.
    const tax = taxOff ? 0 : Math.min(40, Math.max(0, Number(branding.tax_rate) || 0)) / 100
    setBusy(true)
    setMsg('')
    try {
      const nextBranding = {
        ...(business.branding || {}),
        receipt_footer: branding.receipt_footer,
        invoice_prefix: branding.invoice_prefix,
        currency: branding.currency || 'Rs',
        tax_rate: tax,
      }
      const nextSettings = {
        ...(business.settings || {}),
        features,
        printer,
      }
      const { error } = await supabase.from('businesses').update({
        name: profile.name.trim(),
        phone: profile.phone.trim() || null,
        whatsapp: profile.whatsapp.trim() || null,
        email: profile.email.trim() || null,
        address: profile.address.trim() || null,
        ntn_strn: profile.ntn_strn.trim() || null,
        branding: nextBranding,
        settings: nextSettings,
      }).eq('id', business.id)
      if (error) throw error
      // Reload the business so the new toggles apply in PosNav at once —
      // before this, the nav kept the old settings until a page reload.
      if (refetch) refetch()
      setMsg('Settings save ho gayi — feature toggles foran PosNav mein apply hote hain.')
    } catch (e2) {
      setMsg(`Save nahi ho saki: ${e2.message}`)
    } finally {
      setBusy(false)
    }
  }

  const inputCls = 'w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60'
  const labelCls = 'block text-xs font-semibold text-white/60'

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Settings</h1>
        <p className="mt-1 text-white/60">Business profile, branding, GST, features aur printer.</p>
        {loading || !ready ? (
          <p className="mt-6 text-white/60">Loading…</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">Settings ke liye pehle <a href="#/login" className="font-semibold text-lime">login karein</a>.</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">Settings PIN session mein read-only hain — change karne ke liye email login chahiye.</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login karein</a>
          </div>
        ) : (
          <form onSubmit={save} className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Business profile</h2>
                <div className="mt-3 space-y-3">
                  <label className={labelCls}>Business name *
                    <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className={`${inputCls} mt-1`} />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={labelCls}>Phone
                      <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className={`${inputCls} mt-1`} />
                    </label>
                    <label className={labelCls}>WhatsApp
                      <input value={profile.whatsapp} onChange={(e) => setProfile({ ...profile, whatsapp: e.target.value })} className={`${inputCls} mt-1`} />
                    </label>
                  </div>
                  <label className={labelCls}>Email
                    <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} className={`${inputCls} mt-1`} />
                  </label>
                  <label className={labelCls}>Address
                    <input value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} className={`${inputCls} mt-1`} />
                  </label>
                  <label className={labelCls}>NTN / STRN
                    <input value={profile.ntn_strn} onChange={(e) => setProfile({ ...profile, ntn_strn: e.target.value })} className={`${inputCls} mt-1`} />
                  </label>
                </div>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Branding</h2>
                <div className="mt-3 space-y-3">
                  <label className={labelCls}>Receipt footer text
                    <input value={branding.receipt_footer} onChange={(e) => setBranding({ ...branding, receipt_footer: e.target.value })} placeholder="e.g. Shukriya — phir tashreef layein!" className={`${inputCls} mt-1`} />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={labelCls}>Invoice prefix
                      <input value={branding.invoice_prefix} onChange={(e) => setBranding({ ...branding, invoice_prefix: e.target.value })} placeholder="e.g. INV-" className={`${inputCls} mt-1`} />
                    </label>
                    <label className={labelCls}>Currency display
                      <input value={branding.currency} onChange={(e) => setBranding({ ...branding, currency: e.target.value })} className={`${inputCls} mt-1`} />
                    </label>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">GST / Tax rate</h2>
                <p className="mt-1 text-xs text-white/50">Yehi rate place_order har bill par lagata hai (branding.tax_rate, fraction mein save hota hai). Field mein percent likhein — 5 ka matlab 5% hai.</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={taxOff} onChange={(e) => setTaxOff(e.target.checked)} className="h-4 w-4 accent-lime" />
                    Tax off (rate 0)
                  </label>
                  {!taxOff && (
                    <label className="flex items-center gap-2 text-sm">Rate (%)
                      <input type="number" min="0" max="40" step="0.5" value={branding.tax_rate} onChange={(e) => setBranding({ ...branding, tax_rate: e.target.value })} className="w-24 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-lime/60" />
                    </label>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Printer (thermal receipt)</h2>
                <p className="mt-1 text-xs text-white/50">Thermal printing browser print dialog se hoti hai — printer on karne se receipt print option milega.</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={printer.enabled} onChange={(e) => setPrinter({ ...printer, enabled: e.target.checked })} className="h-4 w-4 accent-lime" />
                    Printer on
                  </label>
                  <label className="flex items-center gap-2 text-sm">Size
                    <select value={printer.size} onChange={(e) => setPrinter({ ...printer, size: e.target.value })} className="rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                      <option value="80">80mm</option>
                      <option value="58">58mm</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Theme</h2>
                <p className="mt-2 text-sm text-white/70">Dark theme hi current design hai. Light mode baad ka step hai — abhi sirf dark theme available hai, is liye yahan koi fake light-mode switch nahi diya gaya.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Features on/off</h2>
                <p className="mt-1 text-xs text-white/50">Switch off karte hi wo tab/option is business ke liye band ho jata hai (PosNav yehi settings parhta hai).</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {FEATURE_FLAGS.map((f) => (
                    <label key={f} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm">
                      <span>{FLAG_LABELS[f] || f}</span>
                      <input type="checkbox" checked={features[f] !== false} onChange={(e) => setFeatures({ ...features, [f]: e.target.checked })} className="h-4 w-4 accent-lime" />
                    </label>
                  ))}
                </div>
              </div>
              {err && <p className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
              <button disabled={busy} className="w-full rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50">{busy ? 'Saving…' : 'Save settings'}</button>
              {msg && <p className="text-sm text-white/70">{msg}</p>}
            </div>
          </form>
        )}
        <p className="mt-6"><a href="#/pos" className="text-lime">← Back to dashboard</a></p>
      </div>
    </div>
  )
}
