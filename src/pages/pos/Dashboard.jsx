import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { businessSetPin } from '../../lib/api'

// Phase 1 shell — dashboard KPIs come from Supabase in Phase 2a.
// Values below are the artifact's verified demo numbers (Ali's Cafe).
export default function Dashboard() {
  const [biz, setBiz] = useState(null)
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')
  const [pinMsg, setPinMsg] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const user = data?.user
      if (!user) return
      const { data: rows } = await supabase
        .from('businesses')
        .select('id, slug, name')
        .eq('owner_id', user.id)
        .limit(1)
      if (rows?.[0]) setBiz(rows[0])
    })
  }, [])

  const quickLink = biz ? `${window.location.origin}/#/pin/${biz.slug}` : ''

  async function savePin(e) {
    e.preventDefault()
    if (!/^[0-9]{6}$/.test(pin1)) return setPinMsg('PIN sirf 6 digits ka hona chahiye.')
    if (pin1 !== pin2) return setPinMsg('Dono PIN match nahi kar rahe.')
    try {
      const res = await businessSetPin(pin1)
      if (res?.ok) {
        setPinMsg('PIN save ho gaya — ab apne special link se sirf PIN se login hoga.')
        setPin1('')
        setPin2('')
      }
    } catch (err) {
      setPinMsg(err.message)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(quickLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setPinMsg('Copy nahi hua — link ko khud select kar ke copy kar lein.')
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold">Dashboard — Ali's Cafe</h1>
      <p className="mt-1 text-white/60">Live KPIs wire up in Phase 2a (Supabase realtime).</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Today’s sale', 'Rs 3,571'],
          ['Orders today', '3'],
          ['Low stock', 'Cheese, Buns'],
          ['Pending orders', '2'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-midnight-card p-4">
            <div className="text-sm text-white/60">{label}</div>
            <div className="tnum mt-1 text-2xl font-bold text-lime">{value}</div>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href="#/pos/billing" className="rounded-full bg-lime px-5 py-3 font-bold text-ink">Open billing →</a>
        <a href="#/" className="rounded-full border border-white/20 px-5 py-3 font-semibold">Back to website</a>
      </div>

      {/* Quick PIN login — owner sets a 6-digit PIN once; the special link
          #/pin/<slug> then opens the dashboard with just the PIN. */}
      <div className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
        <h2 className="font-display text-xl font-extrabold">Quick PIN login</h2>
        <p className="mt-1 text-sm text-white/60">
          Apna 6-digit PIN set karein — phir apne special link se har dafa sirf PIN likhna hoga, email/password nahi.
        </p>
        {!biz ? (
          <p className="mt-4 text-sm text-white/70">
            PIN set karne ke liye pehle <a href="#/login" className="font-semibold text-lime">email/password se login karein</a>.
          </p>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
              <span className="break-all text-sm text-white/80">{quickLink}</span>
              <button onClick={copyLink} className="ml-auto shrink-0 rounded-full bg-lime px-4 py-1.5 text-sm font-bold text-ink">
                {copied ? 'Copied ✓' : 'Copy link'}
              </button>
            </div>
            <p className="mt-2 text-xs text-white/40">Is link ko desktop par bookmark kar lein — yahi aapke POS ka shortcut hai.</p>
            <form onSubmit={savePin} className="mt-4 flex flex-wrap gap-2">
              <input value={pin1} onChange={(e) => setPin1(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="New 6-digit PIN" className="w-44 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60" />
              <input value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="PIN dobara likhein" className="w-44 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60" />
              <button className="rounded-full bg-lime px-5 py-3 font-bold text-ink">PIN save karein</button>
            </form>
            {pinMsg && <p className="mt-3 text-sm text-white/80">{pinMsg}</p>}
          </>
        )}
      </div>
    </div>
  )
}
