import { useState } from 'react'
import { supabase, isBackendConfigured } from '../lib/supabase'
import { ensureBusiness, withTimeout } from '../lib/api'
import { MODES } from '../lib/modes'
import { TRIAL_DAYS } from '../theme/tokens'
import { useLang } from '../lib/i18n'
import { HeroArt } from '../components/vectors'

// Signup — creates the Supabase Auth user; the BUSINESSES row is created
// server-side (migration 009): a trigger on auth.users reads the business
// name + mode from the signUp metadata, so signup works whether email
// confirmation is ON (no session returned) or OFF. The browser NEVER
// inserts into businesses itself — with confirmation ON that insert ran as
// anon and failed 42501 "permission denied for table businesses".
// If a session IS returned (confirmation OFF) and the trigger somehow did
// not create the business, the ensure_business RPC is the fallback.
// If the account already exists, show a friendly message + Log in link
// instead of Supabase's raw error.
// Language (i18n, 2026-12-02): every label/message goes through t().
// Mode options use the mode.* keys with the lib/modes label as fallback.
export default function Signup() {
  const { t } = useLang()
  const [businessName, setBusinessName] = useState('')
  const [mode, setMode] = useState('restaurant_one')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [alreadyRegistered, setAlreadyRegistered] = useState(false)
  const [quickSlug, setQuickSlug] = useState('')
  const [busy, setBusy] = useState(false)

  // Mode label: translated when the mode has a dict key, else the English
  // label from lib/modes (data fallback, never a raw key).
  function modeLabel(key) {
    const k = `mode.${key || ''}`
    const v = t(k)
    return v !== k ? v : (MODES.find((m) => m.key === key)?.label || key || '—')
  }

  function slugify(name) {
    const s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    return s || 'business'
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (!isBackendConfigured) return setMsg('Backend not configured yet — see README.md § Deploy.')
    setBusy(true)
    setAlreadyRegistered(false)
    setQuickSlug('')
    setMsg('')
    try {
      const { data, error } = await withTimeout(
        supabase.auth.signUp({
          email,
          password,
          options: { data: { business_name: businessName, mode } },
        }),
        'Signup',
      )
      if (error) {
        if (error.message.toLowerCase().includes('already registered')) {
          setAlreadyRegistered(true)
          return setMsg(t('signup.already'))
        }
        return setMsg(error.message)
      }
    const userId = data.user?.id
    if (data.session && userId) {
      // Confirmation OFF (or already confirmed): we are logged in. The
      // trigger should already have created the business; if not, the RPC
      // creates it now — never a client-side insert.
      try {
        let { data: rows } = await supabase
          .from('businesses')
          .select('slug')
          .eq('owner_id', userId)
          .order('created_at', { ascending: true })
          .limit(1)
        let slug = rows?.[0]?.slug
        if (!slug) {
          const created = await ensureBusiness(businessName, mode)
          slug = created?.slug || slugify(businessName)
        }
        setQuickSlug(slug)
        setMsg(t('signup.created', { days: TRIAL_DAYS }))
      } catch (err) {
        // Business will be created by the trigger / setup screen; the
        // account itself is already created, so do not block the user.
        setQuickSlug(slugify(businessName))
        setMsg(t('signup.created_setup', { days: TRIAL_DAYS }))
      }
      return
    }
    // Confirmation ON: no session yet. The trigger already created the
    // business row server-side; after confirming the email and logging in,
    // the POS opens. (If anything went wrong, the Dashboard shows a
    // "Complete your setup" form instead of a dead end.)
    // The trial starts at signup, so the message says so — and the quick
    // PIN link is shown right away (slug matches the server's slugify;
    // on a rare slug collision the login link still works).
    setQuickSlug(slugify(businessName))
    setMsg(t('signup.confirm_email', { days: TRIAL_DAYS }))
    } catch (err) {
      setMsg(err.message || t('signup.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      {/* Ambient motion background — same as Login (slow drifting lime glow orbs) */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="animate-drift-slow absolute -top-24 -left-24 h-96 w-96 rounded-full bg-lime/25 blur-3xl" />
        <div className="animate-drift-slower absolute top-1/3 -right-32 h-[28rem] w-[28rem] rounded-full bg-lime/15 blur-3xl" />
        <div className="animate-drift-slow absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
      </div>

      <div className="animate-fade-up relative w-full max-w-md">
        {/* Frosted glass card — same as Login; fields stagger in */}
        <div className="anim-stagger rounded-3xl border border-white/10 bg-white/[0.06] p-8 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-lime font-display text-xl font-extrabold text-ink shadow-lg shadow-lime/25">Z</div>
            <div>
              <p className="font-display text-lg font-extrabold leading-none">ZYAM POS</p>
              <p className="mt-1 text-xs text-white/50">Zyam Tech Agency</p>
            </div>
          </div>

          <div aria-hidden className="mt-6 flex justify-center">
            <HeroArt className="h-24 w-auto text-white/70" />
          </div>

          <h1 className="mt-6 font-display text-3xl font-extrabold">{t('signup.title')}</h1>
          <p className="mt-2 text-sm text-white/60">{t('signup.subtitle', { days: TRIAL_DAYS })}</p>
          <form onSubmit={submit} className="anim-stagger mt-6 space-y-3">
            <input required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder={t('signup.ph_business')} className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-white/30 focus:border-lime/60 focus:bg-white/[0.07]" />
            <select value={mode} onChange={(e) => setMode(e.target.value)} className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition focus:border-lime/60 focus:bg-white/[0.07]">
              {MODES.map((m) => (
                <option key={m.key} value={m.key}>{modeLabel(m.key)}</option>
              ))}
            </select>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('common.email')} className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-white/30 focus:border-lime/60 focus:bg-white/[0.07]" />
            <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('login.password')} className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-white/30 focus:border-lime/60 focus:bg-white/[0.07]" />
            <button disabled={busy} className="w-full rounded-full bg-lime py-3 font-bold text-ink shadow-lg shadow-lime/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50">{busy ? t('signup.creating') : t('signup.submit')}</button>
          </form>
          {msg && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{msg}</p>}
          {alreadyRegistered && (
            <p className="mt-4 text-sm">
              <a href="#/login" className="font-semibold text-lime">{t('signup.login_link')}</a>
            </p>
          )}
          {quickSlug && (
            <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">
              {t('signup.quick_link')} <a href={`#/pin/${quickSlug}`} className="break-all font-semibold text-lime">{window.location.origin}/#/pin/{quickSlug}</a>
              <br />{t('signup.quick_note')}
            </p>
          )}
          <p className="mt-6 text-center text-sm text-white/50">
            {t('signup.have_account')} <a href="#/login" className="font-semibold text-lime">{t('common.login')}</a>
          </p>
        </div>
      </div>
    </div>
  )
}
