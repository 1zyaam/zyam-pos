import { useState } from 'react'
import { supabase, isBackendConfigured } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')

  async function submit(e) {
    e.preventDefault()
    if (!isBackendConfigured) return setMsg('Backend not configured yet — see README.md § Deploy.')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return setMsg(error.message)
    window.location.hash = '#/pos'
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-display text-3xl font-extrabold">Log in to your POS</h1>
      <form onSubmit={submit} className="mt-6 space-y-3">
        <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none" />
        <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none" />
        <button className="w-full rounded-full bg-lime py-3 font-bold text-ink">Log in</button>
      </form>
      {msg && <p className="mt-4 text-sm text-white/70">{msg}</p>}
      <p className="mt-4 text-sm text-white/50">
        New here? <a href="#/signup" className="text-lime">Start 7-day free trial</a>
      </p>
    </div>
  )
}
