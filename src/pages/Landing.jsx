import { useState } from 'react'
import { MODES } from '../lib/modes'
import { MONTHLY_PRICE_PKR, TRIAL_DAYS, WHATSAPP_LINK } from '../theme/tokens'
import { useLang } from '../lib/i18n'

// Public landing page — same content as the shared zyam-pos-website,
// but here the trial button opens the real signup flow (#/signup).
// Language (i18n, 2026-12-02): all marketing copy goes through t();
// mode labels/taglines use the mode.* / landing.tagline.* keys with the
// lib/modes data as fallback (never a raw key). Brand name, URLs and plan
// prices stay as data.
export default function Landing() {
  const { t, fmtRs } = useLang()
  const [q, setQ] = useState('')
  const modes = MODES.filter(
    (m) => m.label.toLowerCase().includes(q.toLowerCase()) || m.tagline.toLowerCase().includes(q.toLowerCase())
  )

  // Mode label: translated when the mode has a dict key, else the English
  // label from lib/modes (data fallback, never a raw key).
  function modeLabel(key) {
    const k = `mode.${key || ''}`
    const v = t(k)
    return v !== k ? v : (MODES.find((m) => m.key === key)?.label || key || '—')
  }

  // Mode tagline: same fallback pattern as the label.
  function taglineLabel(key) {
    const k = `landing.tagline.${key || ''}`
    const v = t(k)
    return v !== k ? v : (MODES.find((m) => m.key === key)?.tagline || '')
  }

  return (
    <div className="bg-midnight text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <div className="font-display text-xl font-extrabold tracking-tight">
          ZYAM <span className="text-lime">POS</span>
        </div>
        <nav className="flex items-center gap-3">
          <a href="#/login" className="rounded-full px-4 py-2 text-sm font-semibold text-white/80 hover:text-white">
            {t('landing.login')}
          </a>
          <a href="#/signup" className="rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink">
            {t('landing.start_trial')}
          </a>
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-16 text-center">
        <h1 className="font-display text-4xl font-extrabold leading-tight md:text-6xl">
          {t('landing.hero_a')} <span className="text-lime">{t('landing.hero_b')}</span>
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-white/70">
          {t('landing.hero_sub', { days: TRIAL_DAYS })}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a href="#/signup" className="rounded-full bg-lime px-6 py-3 font-bold text-ink">
            {t('landing.trial_cta', { days: TRIAL_DAYS })}
          </a>
          <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="rounded-full border border-white/20 px-6 py-3 font-semibold">
            {t('landing.whatsapp')}
          </a>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-2xl font-bold">{t('landing.modes_title', { count: MODES.length })}</h2>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('landing.search_ph')}
            className="w-full min-w-0 rounded-full bg-midnight-card px-4 py-2 text-sm outline-none placeholder:text-white/40 sm:w-auto"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {modes.map((m) => (
            <div key={m.key} className="rounded-2xl bg-midnight-card p-4">
              <div className="font-semibold">{modeLabel(m.key)}</div>
              <div className="mt-1 text-sm text-white/60">{taglineLabel(m.key)}</div>
            </div>
          ))}
          {modes.length === 0 && <p className="text-white/60">{t('landing.no_mode', { q })}</p>}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-8">
        <h2 className="font-display text-2xl font-bold">{t('landing.pricing')}</h2>
        <div className="mt-4 rounded-2xl bg-midnight-card p-6">
          <div className="text-4xl font-extrabold tnum">
            {fmtRs(MONTHLY_PRICE_PKR)}
            <span className="text-base font-medium text-white/60"> {t('landing.per_month')}</span>
          </div>
          <p className="mt-2 text-white/70">
            {t('landing.freeze_policy', { days: TRIAL_DAYS })}
          </p>
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-4 py-8 text-center text-sm text-white/50">
        ZYAM TECH AGENCY · WhatsApp +92 320 0025667 · Faisalabad, Pakistan
      </footer>
    </div>
  )
}
