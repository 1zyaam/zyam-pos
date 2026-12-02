import { useState } from 'react'
import { supabase, isBackendConfigured } from '../lib/supabase'
import { businessSetPin, ensureBusiness, withTimeout } from '../lib/api'
import { PENDING_PIN_KEY } from '../lib/links'
import { MODES } from '../lib/modes'
import { TRIAL_DAYS } from '../theme/tokens'
import { useLang } from '../lib/i18n'
import { HeroArt } from '../components/vectors'
import PinSetupModal from '../components/PinSetupModal'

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
//
// ONBOARDING FLOW (Zyam, 2026-12-02): after Register the client does NOT
// get a plain text link under the form. A "Setup PIN" popup opens right
// away: PIN, then the same PIN again to verify. After the PIN is set, the
// owner dashboard opens automatically.
// - Session exists: the PIN is saved at once (business_set_pin) and the
//   dashboard opens immediately.
// - No session (email confirmation ON): the PIN is kept as a pending PIN
//   (localStorage, see lib/links.js — confirmation usually opens in a new
//   tab, so sessionStorage would not survive it) and applied automatically
//   by the Dashboard after the first login; the client sees the
//   confirmation message + Log in link instead. No extra setup screens.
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
  const [busy, setBusy] = useState(false)
  // Onboarding state: did register succeed, and is there a session?
  const [registered, setRegistered] = useState(false)
  const [hasSession, setHasSession] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)

  // Mode label: translated when the mode has a dict key, else the English
  // label from lib/modes (data fallback, never a raw key).
  function modeLabel(key) {
    const k = `mode.${key || ''}`
    const v = t(k)
    return v !== k ? v : (MODES.find((m) => m.key === key)?.label || key || '—')
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (!isBackendConfigured) return setMsg('Backend not configured yet — see README.md § Deploy.')
    setBusy(true)
    setAlreadyRegistered(false)
    setRegistered(false)
    setHasSession(false)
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
        // trigger should already have created the business; if not, the
        // RPC creates it now — never a client-side insert.
        try {
          const { data: rows } = await supabase
            .from('businesses')
            .select('slug')
            .eq('owner_id', userId)
            .order('created_at', { ascending: true })
            .limit(1)
          if (!rows?.[0]?.slug) await ensureBusiness(businessName, mode)
        } catch {
          // Business will be created by the trigger / setup screen; the
          // account itself is already created, so do not block the user.
        }
        setRegistered(true)
        setHasSession(true)
        setMsg(t('signup.created', { days: TRIAL_DAYS }))
        setPinOpen(true)
        return
      }
      // Confirmation ON: no session yet. The trigger already created the
      // business row server-side; the PIN popup still opens right away
      // (the PIN is kept pending and applied after the first login), and
      // after confirming the email and logging in, the POS opens
      // directly on the owner dashboard.
      setRegistered(true)
      setHasSession(false)
      setMsg(t('signup.confirm_email', { days: TRIAL_DAYS }))
      setPinOpen(true)
    } catch (err) {
      setMsg(err.message || t('signup.failed'))
    } finally {
      setBusy(false)
    }
  }

  // PIN popup save. Session case: save on the server now. No-session
  // case: keep the PIN pending for the Dashboard to apply after login.
  // Throws on failure so the popup shows the error.
  async function savePin(pin) {
    if (hasSession) {
      const res = await businessSetPin(pin)
      if (!res?.ok) throw new Error(t('signup.failed'))
      return
    }
    try {
      localStorage.setItem(
        PENDING_PIN_KEY,
        JSON.stringify({ email: email.trim().toLowerCase(), pin, at: Date.now() }),
      )
    } catch {
      throw new Error(t('signup.failed'))
    }
  }

  // After a successful PIN save: session case goes straight to the owner
  // dashboard; no-session case shows the confirmation message.
  function pinDone() {
    setPinOpen(false)
    if (hasSession) {
      setMsg(t('signup.pin_saved'))
      window.location.hash = '#/pos'
    } else {
      setMsg(t('signup.pin_pending'))
    }
  }

  // Skipped the popup: session case can still open the dashboard (the
  // Dashboard has the PIN form); no-session case sees the confirmation
  // message again.
  function pinSkipped() {
    setPinOpen(false)
    if (hasSession) setMsg(t('signup.pin_setup_later'))
    else setMsg(t('signup.confirm_email', { days: TRIAL_DAYS }))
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
          {registered && !pinOpen && (
            <div className="mt-4 flex flex-wrap gap-3">
              {hasSession ? (
                <a href="#/pos" className="rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('signup.open_dashboard')}</a>
              ) : (
                <a href="#/login" className="rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('signup.login_link')}</a>
              )}
            </div>
          )}
          <p className="mt-6 text-center text-sm text-white/50">
            {t('signup.have_account')} <a href="#/login" className="font-semibold text-lime">{t('common.login')}</a>
          </p>
        </div>
      </div>

      {/* Setup PIN popup — opens right after Register, before any link. */}
      <PinSetupModal
        open={pinOpen}
        onClose={pinSkipped}
        onSave={savePin}
        onDone={pinDone}
      />
    </div>
  )
}
