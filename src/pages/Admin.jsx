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
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-display text-3xl font-extrabold">Admin</h1>
      <p className="mt-2 text-white/60">Master panel — Zyam Tech Agency only.</p>
      <form onSubmit={submit} className="mt-6 space-y-3">
        <input required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Admin username" className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none" />
        <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Admin password" className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none" />
        <button className="w-full rounded-full bg-lime py-3 font-bold text-ink">Log in</button>
      </form>
      {msg && <p className="mt-4 text-sm text-white/70">{msg}</p>}
    </div>
  )
}
