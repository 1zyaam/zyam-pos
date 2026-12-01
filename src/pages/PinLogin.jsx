import { useEffect, useRef, useState } from 'react'
import { businessPinLogin } from '../lib/api'

// Quick PIN login — the client's bookmarkable link: #/pin/<business-slug>.
// Asks ONLY for the PIN the owner set (4–6 digits; the demo PIN is 4 digits).
// The PIN is verified server-side (business_pin_login RPC); the hash never
// leaves the server. 5 wrong tries -> 15 min lock, same as the staff PIN.
// Submit: auto-submits at 6 digits, or press Enter / the button at 4–6 digits.
export default function PinLogin() {
  const slug = (window.location.hash.split('/')[2] || '').trim()
  const [digits, setDigits] = useState(['', '', '', '', '', ''])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [shakeKey, setShakeKey] = useState(0)
  const inputs = useRef([])

  const pin = digits.join('')

  async function submit(code) {
    // PINs are 4–6 digits (the demo PIN is 4 digits; newly set PINs are 6).
    if (busy || code.length < 4 || code.length > 6) return
    setBusy(true)
    setMsg('')
    try {
      const res = await businessPinLogin(slug, code)
      if (res?.ok) {
        sessionStorage.setItem('zyam_pin_session', JSON.stringify({ ...res, at: Date.now() }))
        if (res.token) sessionStorage.setItem('zyam_pin_token', res.token)
        window.location.hash = '#/pos'
        return
      }
      if (res?.reason === 'no_business') setMsg('Is naam ka business nahi mila — link check karein.')
      else if (res?.reason === 'no_pin') setMsg('PIN abhi set nahi hai — pehle email/password se login kar ke Dashboard se apna 6-digit PIN set karein.')
      else setMsg('Ghalat PIN — dobara try karein.')
      setShakeKey((k) => k + 1)
      setDigits(['', '', '', '', '', ''])
      inputs.current[0]?.focus()
    } catch (err) {
      const m = err?.message || ''
      if (m.includes('pin_locked')) setMsg('5 ghalat koshishen — PIN 15 minute ke liye lock hai. Thoda ruk kar dobara try karein.')
      else if (m.includes('business_pin_login') || m.includes('does not exist')) setMsg('Server abhi update ho raha hai — thodi der mein dobara try karein.')
      else setMsg(m)
      setShakeKey((k) => k + 1)
      setDigits(['', '', '', '', '', ''])
      inputs.current[0]?.focus()
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (pin.length === 6) submit(pin)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin])

  function change(i, value) {
    const d = value.replace(/\D/g, '').slice(-1)
    setDigits((prev) => {
      const next = [...prev]
      next[i] = d
      return next
    })
    if (d && i < 5) inputs.current[i + 1]?.focus()
  }

  function keyDown(i, e) {
    if (e.key === 'Backspace' && !digits[i] && i > 0) inputs.current[i - 1]?.focus()
    // Enter submits as soon as 4–6 digits are filled (6-digit PINs also
    // auto-submit via the effect below).
    if (e.key === 'Enter' && pin.length >= 4) {
      e.preventDefault()
      submit(pin)
    }
  }

  function paste(e) {
    e.preventDefault()
    const text = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6)
    if (!text) return
    const next = ['', '', '', '', '', '']
    text.split('').forEach((ch, i) => { next[i] = ch })
    setDigits(next)
    inputs.current[Math.min(text.length, 5)]?.focus()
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
        {/* Frosted glass card */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-8 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-lime font-display text-xl font-extrabold text-ink shadow-lg shadow-lime/25">Z</div>
            <div>
              <p className="font-display text-lg font-extrabold leading-none">ZYAM POS</p>
              <p className="mt-1 text-xs text-white/50">Zyam Tech Agency</p>
            </div>
            <span className="ml-auto rounded-full border border-lime/40 bg-lime/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-lime">Quick Login</span>
          </div>

          <h1 className="mt-8 font-display text-3xl font-extrabold">Enter your PIN</h1>
          <p className="mt-2 text-sm text-white/60">
            {slug ? <>Business: <span className="font-semibold text-white/80">{slug}</span></> : 'Apna 4–6 digit PIN likhein.'}
          </p>

          <div key={shakeKey} className={shakeKey ? 'animate-shake mt-6 flex justify-center gap-2' : 'mt-6 flex justify-center gap-2'} onPaste={paste}>
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => { inputs.current[i] = el }}
                value={d}
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label={`PIN digit ${i + 1}`}
                onChange={(e) => change(i, e.target.value)}
                onKeyDown={(e) => keyDown(i, e)}
                className="h-14 w-12 rounded-xl border border-white/10 bg-white/5 text-center text-2xl font-bold outline-none transition placeholder:text-white/20 focus:border-lime/60 focus:bg-white/[0.07]"
              />
            ))}
          </div>

          {msg && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{msg}</p>}

          <button
            onClick={() => submit(pin)}
            disabled={busy || pin.length < 4}
            className="mt-6 w-full rounded-full bg-lime py-3 font-bold text-ink shadow-lg shadow-lime/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
          >
            {busy ? 'Checking…' : 'Continue →'}
          </button>
          <p className="mt-3 text-center text-xs text-white/40">4–6 digits — 6-digit PINs submit automatically.</p>

          <p className="mt-6 text-center text-sm text-white/50">
            PIN bhool gaye? <a href="#/login" className="font-semibold text-lime">Email se login karein</a> — Dashboard se naya PIN set kar lein.
          </p>
        </div>
        <p className="mt-4 text-center text-xs text-white/40">PIN server par securely verify hota hai — aapka session sirf is device par save hota hai</p>
      </div>
    </div>
  )
}
