import { useState } from 'react'
import { supabase, isBackendConfigured } from '../lib/supabase'
import { MODES } from '../lib/modes'

// Phase 1: signup creates the Supabase Auth user + a businesses row (trial).
// The server (RLS + triggers in schema.sql) sets trial_ends_at and status —
// the client can never set its own role, status or trial dates.
export default function Signup() {
  const [businessName, setBusinessName] = useState('')
  const [mode, setMode] = useState('restaurant_one')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [quickSlug, setQuickSlug] = useState('')

  async function submit(e) {
    e.preventDefault()
    if (!isBackendConfigured) return setMsg('Backend not configured yet — see README.md § Deploy.')
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) return setMsg(error.message)
    const { error: bizError } = await supabase.from('businesses').insert({
      owner_id: data.user?.id,
      name: businessName,
      mode,
      slug: businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      email,
    })
    if (bizError) return setMsg(bizError.message)
    setQuickSlug(businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
    setMsg('Account created — your 7-day free trial has started. Check your email to confirm, then log in.')
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-display text-3xl font-extrabold">Start your free trial</h1>
      <p className="mt-2 text-white/60">7 days free, no card. Choose your business type — the POS opens with only your features.</p>
      <form onSubmit={submit} className="mt-6 space-y-3">
        <input required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business name" className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none" />
        <select value={mode} onChange={(e) => setMode(e.target.value)} className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none">
          {MODES.map((m) => (
            <option key={m.key} value={m.key}>{m.label}</option>
          ))}
        </select>
        <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none" />
        <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="w-full rounded-xl bg-midnight-card px-4 py-3 outline-none" />
        <button className="w-full rounded-full bg-lime py-3 font-bold text-ink">Create account — free trial</button>
      </form>
      {msg && <p className="mt-4 text-sm text-white/70">{msg}</p>}
      {quickSlug && (
        <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">
          Your quick link: <a href={`#/pin/${quickSlug}`} className="break-all font-semibold text-lime">{window.location.origin}/#/pin/{quickSlug}</a>
          <br />Pehli dafa email se login kar ke Dashboard se apna 6-digit PIN set karein — phir is link se sirf PIN se login hoga.
        </p>
      )}
      <p className="mt-4 text-sm text-white/50">
        Already have an account? <a href="#/login" className="text-lime">Log in</a>
      </p>
    </div>
  )
}
