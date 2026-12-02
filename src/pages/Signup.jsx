import { useState } from 'react'
import { supabase, isBackendConfigured } from '../lib/supabase'
import { ensureBusiness, withTimeout } from '../lib/api'
import { MODES } from '../lib/modes'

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
export default function Signup() {
  const [businessName, setBusinessName] = useState('')
  const [mode, setMode] = useState('restaurant_one')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [alreadyRegistered, setAlreadyRegistered] = useState(false)
  const [quickSlug, setQuickSlug] = useState('')
  const [busy, setBusy] = useState(false)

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
          return setMsg('Is email par account pehle se bana hua hai — please log in karein.')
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
        setMsg('Account created — your 7-day free trial has started.')
      } catch (err) {
        // Business will be created by the trigger / setup screen; the
        // account itself is already created, so do not block the user.
        setQuickSlug(slugify(businessName))
        setMsg('Account created — your 7-day free trial has started. Apna business setup login ke baad complete hoga.')
      }
      return
    }
    // Confirmation ON: no session yet. The trigger already created the
    // business row server-side; after confirming the email and logging in,
    // the POS opens. (If anything went wrong, the Dashboard shows a
    // "Complete your setup" form instead of a dead end.)
    setMsg('Account created — apne email par confirmation link check karein, phir log in karein. Aapka business ready hoga.')
    } catch (err) {
      setMsg(err.message || 'Signup nahi ho saka — dobara try karein.')
    } finally {
      setBusy(false)
    }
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
        <button disabled={busy} className="w-full rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50">{busy ? 'Creating account…' : 'Create account — free trial'}</button>
      </form>
      {msg && <p className="mt-4 text-sm text-white/70">{msg}</p>}
      {alreadyRegistered && (
        <p className="mt-4 text-sm">
          <a href="#/login" className="font-semibold text-lime">Log in karein →</a>
        </p>
      )}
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
