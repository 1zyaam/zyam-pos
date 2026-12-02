import { useState } from 'react'
import { MODES } from '../lib/modes'
import { MONTHLY_PRICE_PKR, TRIAL_DAYS, WHATSAPP_LINK } from '../theme/tokens'

// Public landing page — same content as the shared zyam-pos-website,
// but here the trial button opens the real signup flow (#/signup).
export default function Landing() {
  const [q, setQ] = useState('')
  const modes = MODES.filter(
    (m) => m.label.toLowerCase().includes(q.toLowerCase()) || m.tagline.toLowerCase().includes(q.toLowerCase())
  )

  return (
    <div className="bg-midnight text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <div className="font-display text-xl font-extrabold tracking-tight">
          ZYAM <span className="text-lime">POS</span>
        </div>
        <nav className="flex items-center gap-3">
          <a href="#/login" className="rounded-full px-4 py-2 text-sm font-semibold text-white/80 hover:text-white">
            Login
          </a>
          <a href="#/signup" className="rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink">
            Start free trial
          </a>
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-16 text-center">
        <h1 className="font-display text-4xl font-extrabold leading-tight md:text-6xl">
          Your business. <span className="text-lime">One smart system.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-white/70">
          Complete point-of-sale for Pakistani businesses — billing, KOT, inventory,
          customers, staff, reports and your own website. {TRIAL_DAYS}-day free trial, no card.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="#/signup" className="rounded-full bg-lime px-6 py-3 font-bold text-ink">
            Start {TRIAL_DAYS}-day free trial
          </a>
          <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="rounded-full border border-white/20 px-6 py-3 font-semibold">
            WhatsApp us
          </a>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-2xl font-bold">19 business modes</h2>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search a mode… e.g. pharmacy"
            className="w-full min-w-0 rounded-full bg-midnight-card px-4 py-2 text-sm outline-none placeholder:text-white/40 sm:w-auto"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {modes.map((m) => (
            <div key={m.key} className="rounded-2xl bg-midnight-card p-4">
              <div className="font-semibold">{m.label}</div>
              <div className="mt-1 text-sm text-white/60">{m.tagline}</div>
            </div>
          ))}
          {modes.length === 0 && <p className="text-white/60">No mode matches “{q}”.</p>}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-8">
        <h2 className="font-display text-2xl font-bold">Pricing</h2>
        <div className="mt-4 rounded-2xl bg-midnight-card p-6">
          <div className="text-4xl font-extrabold tnum">
            Rs {MONTHLY_PRICE_PKR.toLocaleString()}
            <span className="text-base font-medium text-white/60"> /month</span>
          </div>
          <p className="mt-2 text-white/70">
            {TRIAL_DAYS} days free, no card. If payment stops, your system freezes —
            your data is NEVER deleted. Pay again (even months later) and continue
            exactly where you stopped.
          </p>
          <p className="mt-2 text-white/70" dir="rtl" lang="ur">
            اگر ادائیگی رک جائے تو سسٹم فریز ہو جائے گا — آپ کا ڈیٹا کبھی ڈیلیٹ نہیں ہوگا۔
            دوبارہ ادائیگی پر وہیں سے جاری رہے گا جہاں رکا تھا۔
          </p>
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-4 py-8 text-center text-sm text-white/50">
        ZYAM TECH AGENCY · WhatsApp +92 320 0025667 · Faisalabad, Pakistan
      </footer>
    </div>
  )
}
