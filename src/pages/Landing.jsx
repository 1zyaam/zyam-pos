import { useState } from 'react'
import { MODES } from '../lib/modes'
import { MONTHLY_PRICE_PKR, TRIAL_DAYS, WHATSAPP_LINK } from '../theme/tokens'
import { useLang } from '../lib/i18n'
import { Icon } from '../components/icons'
import { HeroArt } from '../components/vectors'

// One icon per business mode (icon set in components/icons.jsx).
const MODE_ICONS = {
  perfume: 'spark',
  quick_sale: 'zap',
  restaurant_one: 'table',
  restaurant_two: 'bike',
  hotel: 'home',
  grocery: 'store',
  gym: 'trend',
  clinic: 'plus',
  laboratory: 'search',
  book_depot: 'file',
  garments: 'tag',
  mobile: 'phone',
  pharmacy: 'shield',
  hardware: 'layers',
  distributor: 'truck',
  auto_moto: 'gear',
  small_business: 'wallet',
  school: 'grad',
  academy: 'chalk',
}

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
          <a href="#/login" className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-white/80 hover:text-white">
            <Icon name="user" size={16} />
            {t('landing.login')}
          </a>
          <a href="#/signup" className="inline-flex items-center gap-1.5 rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink">
            <Icon name="zap" size={16} />
            {t('landing.start_trial')}
          </a>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 text-center lg:grid-cols-[1.15fr_1fr] lg:text-left">
        <div>
          <h1 className="font-display text-4xl font-extrabold leading-tight md:text-6xl">
            {t('landing.hero_a')} <span className="text-lime">{t('landing.hero_b')}</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-white/70 lg:mx-0">
            {t('landing.hero_sub', { days: TRIAL_DAYS })}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
            <a href="#/signup" className="inline-flex items-center gap-2 rounded-full bg-lime px-6 py-3 font-bold text-ink">
              <Icon name="zap" size={18} />
              {t('landing.trial_cta', { days: TRIAL_DAYS })}
            </a>
            <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/20 px-6 py-3 font-semibold">
              <Icon name="chat" size={18} />
              {t('landing.whatsapp')}
            </a>
          </div>
        </div>
        <div className="mx-auto w-full max-w-md text-white/80">
          <HeroArt className="h-auto w-full" />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-2xl font-bold">{t('landing.modes_title', { count: MODES.length })}</h2>
          <div className="relative w-full sm:w-auto">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/40">
              <Icon name="search" size={16} />
            </span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('landing.search_ph')}
              className="w-full min-w-0 rounded-full bg-midnight-card py-2 pl-10 pr-4 text-sm outline-none placeholder:text-white/40 sm:w-auto"
            />
          </div>
        </div>
        <div className="anim-stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {modes.map((m) => (
            <div key={m.key} className="card-lift rounded-2xl bg-midnight-card p-4">
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-lime/10 text-lime">
                <Icon name={MODE_ICONS[m.key] || 'layers'} size={20} />
              </span>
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
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
              <Icon name="money" size={24} />
            </span>
            <div className="text-4xl font-extrabold tnum">
              {fmtRs(MONTHLY_PRICE_PKR)}
              <span className="text-base font-medium text-white/60"> {t('landing.per_month')}</span>
            </div>
          </div>
          <p className="mt-2 text-white/70">
            {t('landing.freeze_policy', { days: TRIAL_DAYS })}
          </p>
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-4 py-8 text-center text-sm text-white/50">
        <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>ZYAM TECH AGENCY</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Icon name="chat" size={14} /> WhatsApp +92 320 0025667
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Icon name="pin" size={14} /> Faisalabad, Pakistan
          </span>
        </span>
      </footer>
    </div>
  )
}
