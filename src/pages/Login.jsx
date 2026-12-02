import { useEffect, useState } from 'react'
import { supabase, isBackendConfigured } from '../lib/supabase'
import { withTimeout } from '../lib/api'
import { MONTHLY_PRICE_PKR, TRIAL_DAYS } from '../theme/tokens'
import { useLang } from '../lib/i18n'
import { HeroArt } from '../components/vectors'

// Language (i18n, 2026-12-02): every label/message goes through t();
// the price renders with fmtRs so Urdu mode shows Urdu-Indic digits.
export default function Login() {
  const { t, fmtRs } = useLang()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  // Already logged in (e.g. just confirmed the signup email — Supabase
  // stores the session from the confirmation link): go straight to the
  // owner dashboard instead of showing the login form again.
  useEffect(() => {
    let cancelled = false
    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled && data?.session) window.location.hash = '#/pos'
    })
    return () => { cancelled = true }
  }, [])

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (!isBackendConfigured) return setMsg('Backend not configured yet — see README.md § Deploy.')
    setBusy(true)
    setMsg('')
    try {
      const { error } = await withTimeout(
        supabase.auth.signInWithPassword({ email, password }),
        'Login',
      )
      if (error) return setMsg(error.message)
      window.location.hash = '#/pos'
    } catch (err) {
      setMsg(err.message || t('login.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      {/* Ambient motion background — slow drifting lime glow orbs */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="animate-drift-slow absolute -top-24 -left-24 h-96 w-96 rounded-full bg-lime/25 blur-3xl" />
        <div className="animate-drift-slower absolute top-1/3 -right-32 h-[28rem] w-[28rem] rounded-full bg-lime/15 blur-3xl" />
        <div className="animate-drift-slow absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
      </div>

      <div className="animate-fade-up relative w-full max-w-md">
        {/* Frosted glass card — fields stagger in (Pulso entrance) */}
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

          <h1 className="mt-6 font-display text-3xl font-extrabold">{t('login.welcome')}</h1>
          <p className="mt-2 text-sm text-white/60">{t('login.subtitle')}</p>

          <form onSubmit={submit} className="anim-stagger mt-6 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">{t('common.email')}</span>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@yourbusiness.com" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-white/30 focus:border-lime/60 focus:bg-white/[0.07]" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">{t('login.password')}</span>
              <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('login.ph_password')} className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-white/30 focus:border-lime/60 focus:bg-white/[0.07]" />
            </label>
            <button disabled={busy} className="w-full rounded-full bg-lime py-3 font-bold text-ink shadow-lg shadow-lime/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50">{busy ? t('login.logging') : t('login.submit')}</button>
          </form>

          {msg && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{msg}</p>}

          <p className="mt-6 text-center text-sm text-white/50">
            {t('login.new_here')} <a href="#/signup" className="font-semibold text-lime">{t('login.start_trial', { days: TRIAL_DAYS })}</a>
          </p>
        </div>
        <p className="mt-4 text-center text-xs text-white/40">{t('login.price_note', { price: fmtRs(MONTHLY_PRICE_PKR) })}</p>
      </div>
    </div>
  )
}
