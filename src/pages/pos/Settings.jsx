import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import { FEATURE_FLAGS } from '../../lib/modes'
import { getTheme, setTheme, toggleThemeWithWipe } from '../../lib/theme'
import { Icon } from '../../components/icons'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'

// Settings — business profile, branding (receipt footer, invoice prefix,
// currency, GST tax rate), feature toggles (settings.features — PosNav reads
// the same settings in real time), printer option, LANGUAGE.
// GST rate lives in branding.tax_rate — this is the rate place_order reads.
// Theme (2026-12-02): real dark / light toggle — the switch uses the
// circle wipe (lib/theme.js) and saves per business in settings.theme.
// Language (i18n, 2026-12-02): the toggle switches the WHOLE POS between
// English (100% English, Western digits) and Urdu (100% Urdu script,
// Urdu-Indic digits). It saves immediately into settings.language
// (per business) and applies at once via the language store.
export default function Settings() {
  const { business, businesses, switchBusiness, pinSession, loading, refetch } = useBusiness()
  const { t, lang, setLang: applyLang } = useLang()
  const [profile, setProfile] = useState({ name: '', phone: '', whatsapp: '', email: '', address: '', ntn_strn: '' })
  const [branding, setBranding] = useState({ receipt_footer: '', invoice_prefix: '', currency: 'Rs', tax_rate: 5 })
  const [taxOff, setTaxOff] = useState(false)
  const [features, setFeatures] = useState({})
  const [printer, setPrinter] = useState({ enabled: false, size: '80' })
// Theme (2026-12-02): dark / light. Dark is the default; the choice
// lives in localStorage (lib/theme.js) AND per business in
// settings.theme — the business value wins on load, mirroring the
// language toggle below. PIN sessions never reach this form (read-only
// card), so they keep the localStorage choice.
const [theme, setThemeState] = useState(getTheme())
const [language, setLanguage] = useState('en')
  // Customer payments (migration 014): per-method enable + the client's own
  // JazzCash / Easypaisa account number + title, saved into
  // business.settings.payments. The public ordering web (#/order/<slug>)
  // shows ONLY the enabled methods' account details to customers.
  const emptyPayMethod = () => ({ enabled: false, account_number: '', account_title: '' })
  const [payments, setPayments] = useState({ jazzcash: emptyPayMethod(), easypaisa: emptyPayMethod() })
  const [linkCopied, setLinkCopied] = useState(false)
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
    setLanguage(business.settings?.language === 'ur' ? 'ur' : 'en')
    // Theme: the business's saved settings.theme wins over localStorage;
    // with nothing saved, keep the localStorage choice (default dark).
    const savedTheme = business.settings?.theme
    if (savedTheme === 'light' || savedTheme === 'dark') {
      setTheme(savedTheme)
      setThemeState(savedTheme)
    } else {
      setThemeState(getTheme())
    }
    const pay = business.settings?.payments || {}
    const readPay = (m) => ({
      enabled: pay[m]?.enabled === true,
      account_number: pay[m]?.account_number || '',
      account_title: pay[m]?.account_title || '',
    })
    setPayments({ jazzcash: readPay('jazzcash'), easypaisa: readPay('easypaisa') })
    setReady(true)
  }, [business?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Language toggle: applies at once (store + localStorage) AND saves
  // immediately into settings.language, so the choice survives reloads
  // and follows this business on any device. No need to press Save.
  async function saveLanguage(next) {
    if (!business?.id || pinSession || next === language) return
    const prev = language
    setLanguage(next)
    applyLang(next)
    setMsg('')
    try {
      const { error } = await supabase.from('businesses').update({
        settings: { ...(business.settings || {}), language: next },
      }).eq('id', business.id)
      if (error) throw error
      if (refetch) refetch()
      setMsg(t('set.language_saved'))
    } catch (e2) {
      setLanguage(prev)
      applyLang(prev)
      setMsg(t('set.language_failed', { msg: e2.message }))
    }
  }

  // Theme toggle: switches at once with the circle wipe (lib/theme.js)
  // AND saves immediately into settings.theme, so the choice survives
  // reloads and follows this business on any device — same pattern as
  // saveLanguage above. No need to press Save. On failure the previous
  // theme is restored instantly (plain setTheme, no wipe).
  async function saveTheme(e, next) {
    if (!business?.id || pinSession || next === theme) return
    const prev = theme
    setThemeState(next)
    toggleThemeWithWipe(e, next)
    setMsg('')
    try {
      const { error } = await supabase.from('businesses').update({
        settings: { ...(business.settings || {}), theme: next },
      }).eq('id', business.id)
      if (error) throw error
      if (refetch) refetch()
      setMsg(t('set.theme_saved'))
    } catch (e2) {
      setThemeState(prev)
      setTheme(prev)
      setMsg(t('set.theme_failed', { msg: e2.message }))
    }
  }

  async function save(e) {
    e.preventDefault()
    if (!business?.id || pinSession) return
    if (!profile.name.trim()) return setMsg(t('set.name_required'))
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
        language,
        theme,
        payments: {
          jazzcash: {
            enabled: payments.jazzcash.enabled,
            account_number: payments.jazzcash.account_number.trim(),
            account_title: payments.jazzcash.account_title.trim(),
          },
          easypaisa: {
            enabled: payments.easypaisa.enabled,
            account_number: payments.easypaisa.account_number.trim(),
            account_title: payments.easypaisa.account_title.trim(),
          },
        },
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
      setMsg(t('set.saved'))
    } catch (e2) {
      setMsg(t('set.save_failed', { msg: e2.message }))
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
        <PageHeader icon="gear" title={t('set.title')} subtitle={t('set.subtitle')} />
        {loading || !ready ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">{t('set.login_first')} <a href="#/login" className="font-semibold text-lime">{t('common.login_email')}</a></p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('set.pin_readonly')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <form onSubmit={save} className="anim-stagger mt-6 grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">{t('set.language')}</h2>
                <p className="mt-1 text-xs text-white/50">{t('set.language_note')}</p>
                <div className="mt-3 flex gap-2" role="group" aria-label={t('set.language')}>
                  <button
                    type="button"
                    onClick={() => saveLanguage('en')}
                    aria-pressed={language === 'en'}
                    className={language === 'en' ? 'rounded-full bg-lime px-5 py-2.5 text-sm font-bold text-ink' : 'rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white/80 hover:border-lime/50'}
                  >
                    {t('set.language_en')}
                  </button>
                  <button
                    type="button"
                    onClick={() => saveLanguage('ur')}
                    aria-pressed={language === 'ur'}
                    className={language === 'ur' ? 'rounded-full bg-lime px-5 py-2.5 text-sm font-bold text-ink' : 'rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white/80 hover:border-lime/50'}
                  >
                    {t('set.language_ur')}
                  </button>
                </div>
                <p className="mt-2 text-xs text-white/40">{t('set.language_current')}</p>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">{t('set.profile')}</h2>
                <div className="mt-3 space-y-3">
                  <label className={labelCls}>{t('set.business_name')} *
                    <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className={`${inputCls} mt-1`} />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={labelCls}>{t('common.phone')}
                      <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className={`${inputCls} mt-1`} />
                    </label>
                    <label className={labelCls}>{t('common.whatsapp')}
                      <input value={profile.whatsapp} onChange={(e) => setProfile({ ...profile, whatsapp: e.target.value })} className={`${inputCls} mt-1`} />
                    </label>
                  </div>
                  <label className={labelCls}>{t('common.email')}
                    <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} className={`${inputCls} mt-1`} />
                  </label>
                  <label className={labelCls}>{t('common.address')}
                    <input value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} className={`${inputCls} mt-1`} />
                  </label>
                  <label className={labelCls}>NTN / STRN
                    <input value={profile.ntn_strn} onChange={(e) => setProfile({ ...profile, ntn_strn: e.target.value })} className={`${inputCls} mt-1`} />
                  </label>
                </div>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">{t('set.branding')}</h2>
                <div className="mt-3 space-y-3">
                  <label className={labelCls}>{t('set.receipt_footer')}
                    <input value={branding.receipt_footer} onChange={(e) => setBranding({ ...branding, receipt_footer: e.target.value })} placeholder={t('set.footer_example')} className={`${inputCls} mt-1`} />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={labelCls}>{t('set.invoice_prefix')}
                      <input value={branding.invoice_prefix} onChange={(e) => setBranding({ ...branding, invoice_prefix: e.target.value })} placeholder="e.g. INV-" className={`${inputCls} mt-1`} />
                    </label>
                    <label className={labelCls}>{t('set.currency')}
                      <input value={branding.currency} onChange={(e) => setBranding({ ...branding, currency: e.target.value })} className={`${inputCls} mt-1`} />
                    </label>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">{t('set.gst')}</h2>
                <p className="mt-1 text-xs text-white/50">{t('set.gst_note')}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={taxOff} onChange={(e) => setTaxOff(e.target.checked)} className="h-4 w-4 accent-lime" />
                    {t('set.tax_off')}
                  </label>
                  {!taxOff && (
                    <label className="flex items-center gap-2 text-sm">{t('set.rate')}
                      <input type="number" min="0" max="40" step="0.5" value={branding.tax_rate} onChange={(e) => setBranding({ ...branding, tax_rate: e.target.value })} className="w-24 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-lime/60" />
                    </label>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">{t('set.printer')}</h2>
                <p className="mt-1 text-xs text-white/50">{t('set.printer_note')}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={printer.enabled} onChange={(e) => setPrinter({ ...printer, enabled: e.target.checked })} className="h-4 w-4 accent-lime" />
                    {t('set.printer_on')}
                  </label>
                  <label className="flex items-center gap-2 text-sm">{t('set.size')}
                    <select value={printer.size} onChange={(e) => setPrinter({ ...printer, size: e.target.value })} className="rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                      <option value="80">80mm</option>
                      <option value="58">58mm</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">{t('set.theme')}</h2>
                <p className="mt-1 text-xs text-white/50">{t('set.theme_note')}</p>
                <div className="mt-3 flex gap-2" role="group" aria-label={t('set.theme')}>
                  <button
                    type="button"
                    onClick={(e) => saveTheme(e, 'dark')}
                    aria-pressed={theme === 'dark'}
                    className={theme === 'dark' ? 'inline-flex items-center gap-1.5 rounded-full bg-lime px-5 py-2.5 text-sm font-bold text-ink' : 'inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white/80 hover:border-lime/50'}
                  >
                    {theme === 'dark' && <Icon name="check" size={16} />}
                    {t('set.theme_dark')}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => saveTheme(e, 'light')}
                    aria-pressed={theme === 'light'}
                    className={theme === 'light' ? 'inline-flex items-center gap-1.5 rounded-full bg-lime px-5 py-2.5 text-sm font-bold text-ink' : 'inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white/80 hover:border-lime/50'}
                  >
                    {theme === 'light' && <Icon name="check" size={16} />}
                    {t('set.theme_light')}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">{t('set.payments')}</h2>
                <p className="mt-1 text-xs text-white/50">{t('set.payments_note')}</p>
                <div className="mt-3 space-y-3">
                  {(['jazzcash', 'easypaisa']).map((m) => (
                    <div key={m} className="rounded-xl border border-white/10 bg-white/5 p-3">
                      <label className="flex items-center justify-between gap-2 text-sm font-semibold">
                        <span>{m === 'jazzcash' ? 'JazzCash' : 'Easypaisa'}</span>
                        <span className="flex items-center gap-2 text-xs font-normal text-white/60">
                          {t('set.pay_enabled')}
                          <input
                            type="checkbox"
                            checked={payments[m].enabled}
                            onChange={(e) => setPayments({ ...payments, [m]: { ...payments[m], enabled: e.target.checked } })}
                            className="h-4 w-4 accent-lime"
                          />
                        </span>
                      </label>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <label className={labelCls}>{t('set.pay_account_number')}
                          <input
                            value={payments[m].account_number}
                            onChange={(e) => setPayments({ ...payments, [m]: { ...payments[m], account_number: e.target.value } })}
                            placeholder={t('set.pay_account_number_ph')}
                            className={`${inputCls} mt-1`}
                          />
                        </label>
                        <label className={labelCls}>{t('set.pay_account_title')}
                          <input
                            value={payments[m].account_title}
                            onChange={(e) => setPayments({ ...payments, [m]: { ...payments[m], account_title: e.target.value } })}
                            placeholder={t('set.pay_account_title_ph')}
                            className={`${inputCls} mt-1`}
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
                <h3 className="mt-4 text-sm font-bold">{t('set.pay_link')}</h3>
                <p className="mt-1 text-xs text-white/50">{t('set.pay_link_note')}</p>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    readOnly
                    value={`${window.location.origin}/#/order/${business.slug}`}
                    className={`${inputCls} min-w-0 flex-1 truncate`}
                    onFocus={(e) => e.target.select()}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const link = `${window.location.origin}/#/order/${business.slug}`
                      const done = () => { setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000) }
                      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).then(done, done)
                      else done()
                    }}
                    className="shrink-0 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold hover:border-lime/50"
                  >
                    {linkCopied ? t('set.pay_link_copied') : t('common.copy')}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">{t('set.features')}</h2>
                <p className="mt-1 text-xs text-white/50">{t('set.features_note')}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {FEATURE_FLAGS.map((f) => (
                    <label key={f} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm">
                      <span>{t(`feature.${f}`) !== `feature.${f}` ? t(`feature.${f}`) : f}</span>
                      <input type="checkbox" checked={features[f] !== false} onChange={(e) => setFeatures({ ...features, [f]: e.target.checked })} className="h-4 w-4 accent-lime" />
                    </label>
                  ))}
                </div>
              </div>
              {err && <p className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
              <button disabled={busy} className="w-full rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50">{busy ? t('common.saving') : t('set.save')}</button>
              {msg && <p className="text-sm text-white/70">{msg}</p>}
            </div>
          </form>
        )}
        <p className="mt-6"><a href="#/pos" className="text-lime">← {t('common.back_to_dashboard')}</a></p>
      </div>
    </div>
  )
}
