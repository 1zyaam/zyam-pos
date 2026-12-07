// ZYAM POS v2 — Signup / Login / PIN login / OTP modal (kept, on hold).
import { useState } from 'react'
import { t } from '../lib/i18n/index.js'
import { supabase, BACKEND_CONFIGURED } from '../lib/supabase.js'
import { rpc } from '../lib/rpc.js'
import { MODE_KEYS } from '../lib/modes.js'
import { validPassword } from '../lib/security.js'
import { startDemoSession, startFixedDemo } from '../lib/demo.js'
import { Button } from '../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../components/Modal.jsx'
import { LogoMark } from '../components/chrome.jsx'
import { AuthArt } from '../components/vectors.jsx'

function AuthShell({ title, sub, children }) {
  return (
    <div className="mx-auto flex min-h-[80vh] w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-2 flex justify-center"><AuthArt className="art-pop h-[168px] w-[224px]" /></div>
      <div className="mb-6 flex items-center gap-3">
        <LogoMark size={44} />
        <div>
          <div className="text-lg font-bold tracking-wide">ZYAM POS</div>
          <div className="text-[12px] text-ink2">Rs 1,500/month · 7-day free trial</div>
        </div>
      </div>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-1 text-[14px] text-ink2">{sub}</p>
      <div className="mt-6 space-y-4">{children}</div>
    </div>
  )
}

export function Signup() {
  const params = new URLSearchParams(window.location.hash.split('?')[1] || '')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState(params.get('mode') || 'restaurant')
  // Restaurant POS system choice (master list): System One = Phoenix-style
  // (tables, merge/split, KOT, shifts); System Two = BizPOS-style
  // (Walk In / Take Away / Delivery, photo menu, auto confirm, petty cash,
  // approval workflow, live ETA). Owner + Customer sides stay the same.
  const [system, setSystem] = useState(params.get('system') === 'two' ? 'two' : 'one')
  const [error, setError] = useState('')
  const [showPopup, setShowPopup] = useState(false)

  // Trial = the visitor's OWN demo account: no OTP, no email verification, no PIN.
  // Nothing is saved — demo only (demo-trial spec).
  const submit = () => {
    setError('')
    if (!name.trim()) { setError(t('auth.businessName') + ' — ' + t('common.required')); return }
    if (!username.trim()) { setError(t('auth.usernameOnly') + ' — ' + t('common.required')); return }
    if (!/^\S+@\S+\.\S+$/.test(email)) { setError(t('auth.invalidEmail')); return }
    if (!validPassword(password)) { setError(t('auth.passwordMin')); return }
    startDemoSession(name.trim(), username.trim(), email.trim(), mode, { restaurantSystem: system })
    setShowPopup(true)
  }
  const goDashboard = () => { setShowPopup(false); window.location.hash = '#/pos'; window.location.reload() }

  return (
    <AuthShell title={t('auth.signupTitle')} sub={t('auth.trialSub')}>
      <Field label={t('auth.businessName')}><TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Ali's Cafe" /></Field>
      <Field label={t('auth.usernameOnly')}><TextInput value={username} onChange={(e) => setUsername(e.target.value)} placeholder="my-shop" /></Field>
      <Field label={t('auth.email')}><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></Field>
      <Field label={t('auth.password')}><TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></Field>
      <Field label={t('auth.businessType')}>
        <Select value={mode} onChange={(e) => setMode(e.target.value)}>
          {MODE_KEYS.map((k) => <option key={k} value={k}>{t(`modes.${k}`)}</option>)}
        </Select>
      </Field>
      {mode === 'restaurant' && (
        <Field label={t('auth.restaurantSystem')}>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('auth.restaurantSystem')}>
            {[
              { id: 'one', title: t('auth.systemOne'), body: t('auth.systemOneB') },
              { id: 'two', title: t('auth.systemTwo'), body: t('auth.systemTwoB') },
            ].map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={system === s.id} onClick={() => setSystem(s.id)}
                className={`cursor-pointer rounded-xl border p-3 text-left ${system === s.id ? 'border-lime bg-lime/10' : 'border-line bg-card hover:border-lime/60'}`}>
                <span className="block text-[14px] font-semibold text-ink">{s.title}</span>
                <span className="mt-1 block text-[12px] leading-snug text-ink2">{s.body}</span>
              </button>
            ))}
          </div>
        </Field>
      )}
      {error && <p className="text-[13px] font-medium text-bad" role="alert">{error}</p>}
      <Button size="l" className="w-full" onClick={submit}>{t('auth.createDemoAccount')}</Button>
      <button type="button" onClick={() => { startFixedDemo(); window.location.hash = '#/pos'; window.location.reload() }} className="w-full cursor-pointer rounded-lg border border-line py-3 text-[15px] font-medium text-ink hover:border-lime/60">
        {t('landing.tryDemo')}
      </button>
      <p className="text-center text-[14px] text-ink2">
        {t('auth.haveAccount')} <a href="#/login" className="font-semibold text-limetext underline underline-offset-2">{t('landing.login')}</a>
      </p>
      <Modal open={showPopup} onClose={goDashboard} title={t('demo.popupTitle')}
        footer={<Button onClick={goDashboard}>{t('demo.gotIt')}</Button>}>
        <p className="text-[14px] text-ink2">{t('demo.popupBody')}</p>
        <p className="mt-3 rounded-lg bg-lime/10 border border-lime/30 p-3 text-[13px] font-medium text-limetext">{t('demo.banner')}</p>
      </Modal>
    </AuthShell>
  )
}

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async () => {
    setError('')
    if (!BACKEND_CONFIGURED) { setError(t('errors.backendMissing')); return }
    // Client-side lockout mirror of the server rule: 5 failed attempts → 15 min.
    const key = `zyam-login-attempts:${email.trim().toLowerCase()}`
    let rec = { count: 0, until: 0 }
    try { rec = JSON.parse(localStorage.getItem(key) || 'null') || rec } catch { /* ignore */ }
    if (rec.until && Date.now() < rec.until) {
      setError(t('auth.lockedOut', { mins: Math.max(1, Math.ceil((rec.until - Date.now()) / 60000)) }))
      return
    }
    setLoading(true)
    try {
      const { error: err } = await supabase.auth.signInWithPassword({ email, password })
      if (err) {
        const count = (rec.count || 0) + 1
        const until = count >= 5 ? Date.now() + 15 * 60000 : 0
        try { localStorage.setItem(key, JSON.stringify({ count: until ? 0 : count, until })) } catch { /* ignore */ }
        setError(until ? t('auth.lockedOut', { mins: 15 }) : t('auth.loginFailed'))
        return
      }
      try { localStorage.removeItem(key) } catch { /* ignore */ }
      window.location.hash = '#/pos'
    } catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
  }
  return (
    <AuthShell title={t('auth.loginTitle')} sub={t('auth.loginSub')}>
      <Field label={t('auth.username')}><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></Field>
      <Field label={t('auth.password')}><TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" onKeyDown={(e) => { if (e.key === 'Enter') submit() }} /></Field>
      {error && <p className="text-[13px] font-medium text-bad" role="alert">{error}</p>}
      <Button size="l" className="w-full" loading={loading} onClick={submit}>{t('auth.loginBtn')}</Button>
      <div className="rounded-xl border border-dashed border-line bg-card p-4 text-[13px]">
        <p className="font-semibold text-ink">{t('auth.demoTry')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => { setEmail('ali@cafe.pk'); setPassword('AliCafe123'); setError('') }}
            className="pressable cursor-pointer rounded-full bg-lime/15 px-3 py-1.5 font-semibold text-limetext">
            Demo owner · ali@cafe.pk
          </button>
          <a href="#/admin" className="pressable inline-flex cursor-pointer items-center rounded-full bg-elevated px-3 py-1.5 font-semibold text-ink">
            Master admin
          </a>
        </div>
        <p className="mt-2 text-ink2">{t('auth.demoHint')}</p>
      </div>
      <p className="text-center text-[14px] text-ink2">
        {t('auth.noAccount')} <a href="#/signup" className="font-semibold text-limetext underline underline-offset-2">{t('landing.startTrial')}</a>
      </p>
    </AuthShell>
  )
}

export function PinLogin({ slug }) {
  const [digits, setDigits] = useState(['', '', '', '', '', ''])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async (code) => {
    setError('')
    if (!BACKEND_CONFIGURED) { setError(t('errors.backendMissing')); return }
    setLoading(true)
    try {
      const res = await rpc.businessPinLogin({ p_slug: slug, p_pin: code })
      if (res?.error) {
        const map = { wrong_pin: 'auth.pinWrong', pin_locked: 'auth.pinLocked', no_business: 'auth.pinNoBusiness', no_pin: 'auth.pinNotSet' }
        setError(t(map[res.error] || 'errors.tryAgain'))
        setDigits(['', '', '', '', '', ''])
        return
      }
      try {
        sessionStorage.setItem('zyam_pin_session', JSON.stringify(res.session || { slug }))
        if (res.token) sessionStorage.setItem('zyam_pin_token', res.token)
      } catch { /* ignore */ }
      // PIN opens the read-only billing view (prompt §6), not the dashboard.
      window.location.hash = '#/pos/billing'
    } catch { setError(t('auth.serverUnavailable')) } finally { setLoading(false) }
  }
  const setDigit = (i, v) => {
    const d = v.replace(/\D/g, '').slice(-1)
    const next = [...digits]; next[i] = d; setDigits(next)
    if (d && i < 5) document.getElementById(`pin-${i + 1}`)?.focus()
    if (next.every((x) => x)) submit(next.join(''))
  }
  return (
    <AuthShell title={t('auth.pinTitle')} sub={t('auth.pinSub', { business: slug })}>
      <div className="flex justify-center gap-2" role="group" aria-label="PIN">
        {digits.map((d, i) => (
          <input key={i} id={`pin-${i}`} inputMode="numeric" maxLength={1} value={d} autoFocus={i === 0}
            onChange={(e) => setDigit(i, e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Backspace' && !d && i > 0) document.getElementById(`pin-${i - 1}`)?.focus() }}
            className="h-14 w-11 text-center text-2xl font-bold tabular" />
        ))}
      </div>
      {error && <p className="text-center text-[13px] font-medium text-bad" role="alert">{error}</p>}
      {loading && <p className="text-center text-[14px] text-ink2">{t('common.loading')}</p>}
      <p className="text-center text-[14px] text-ink2">
        <a href="#/login" className="font-semibold text-limetext underline underline-offset-2">{t('auth.forgotPin')}</a>
      </p>
    </AuthShell>
  )
}

/** OTP modal — kept for real signup when confirmation is ON. OTP trial path is ON HOLD (demo supersedes it). */
export function OtpModal({ open, onClose, email, onVerified }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const verify = async () => {
    if (code.length !== 6) { setError('Enter the 6-digit code.'); return }
    setLoading(true)
    try {
      const { error: err } = await supabase.auth.verifyOtp({ email, token: code, type: 'signup' })
      if (err) { setError(err.message); return }
      onVerified()
    } catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
  }
  const resend = async () => {
    await supabase.auth.resend({ type: 'signup', email }).catch(() => {})
  }
  return (
    <Modal open={open} onClose={onClose} title={t('auth.otpTitle')}
      footer={<>
        <Button variant="secondary" onClick={resend}>{t('auth.resendCode')}</Button>
        <Button loading={loading} onClick={verify}>{t('auth.verify')}</Button>
      </>}>
      <p className="mb-4 text-[14px] text-ink2">{t('auth.otpSub')}</p>
      <TextInput value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="123456"
        className="h-14 text-center text-2xl font-bold tabular tracking-[0.5em]" inputMode="numeric" />
      {error && <p className="mt-2 text-[13px] font-medium text-bad">{error}</p>}
    </Modal>
  )
}
