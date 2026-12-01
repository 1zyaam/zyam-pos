import { useState } from 'react'
import { adminLogin } from '../lib/api'
import { isBackendConfigured } from '../lib/supabase'

// Master admin panel (Zyam only). Hidden route #admin — there is NO admin
// button anywhere in the app. Login issues a server-verified session token;
// only the token HASH is stored (see schema.sql admin_login()).
// Phase 2 adds the client list / freeze / toggles / subscriptions screens here.
export default function Admin() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')

  async function submit(e) {
    e.preventDefault()
    if (!isBackendConfigured) return setMsg('Backend not configured yet — see README.md § Deploy.')
    try {
      const res = await adminLogin(username, password)
      if (res?.ok) {
        sessionStorage.setItem('zyam_admin_token', res.token)
        setMsg('Logged in as admin. Client management screens arrive in Phase 2.')
      } else {
        setMsg('Wrong username or password.')
      }
    } catch (err) {
      setMsg(err.message)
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
        {/* Frosted glass card */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-8 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-lime font-display text-xl font-extrabold text-ink shadow-lg shadow-lime/25">Z</div>
            <div>
              <p className="font-display text-lg font-extrabold leading-none">ZYAM POS</p>
              <p className="mt-1 text-xs text-white/50">Zyam Tech Agency</p>
            </div>
            <span className="ml-auto rounded-full border border-lime/40 bg-lime/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-lime">Master Admin</span>
          </div>

          <h1 className="mt-8 font-display text-3xl font-extrabold">Admin Panel</h1>
          <p className="mt-2 text-sm text-white/60">Master panel — Zyam Tech Agency only.</p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">Admin username</span>
              <input required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Admin username" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-white/30 focus:border-lime/60 focus:bg-white/[0.07]" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">Admin password</span>
              <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Admin password" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-white/30 focus:border-lime/60 focus:bg-white/[0.07]" />
            </label>
            <button className="w-full rounded-full bg-lime py-3 font-bold text-ink shadow-lg shadow-lime/25 transition hover:brightness-110 active:scale-[0.98]">Log in as admin →</button>
          </form>

          {msg && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{msg}</p>}
        </div>
        <p className="mt-4 text-center text-xs text-white/40">Only the agency owner can open this panel</p>
      </div>
    </div>
  )
}
