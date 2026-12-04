// ZYAM POS v2 — PageHeader, DemoBanner, OfflineBanner, vectors, Ctrl+K search.
import { useEffect, useState } from 'react'
import { t } from '../lib/i18n/index.js'
import { WHATSAPP_LINK, WHATSAPP_NUMBER } from '../lib/modes.js'
import { Icon } from './icons.jsx'
import { queueCount } from '../lib/offline.js'

export function PageHeader({ title, description, action }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-[20px] font-semibold text-ink sm:text-2xl">{title}</h1>
        {description && <p className="mt-0.5 text-[14px] text-ink2">{description}</p>}
      </div>
      {action}
    </div>
  )
}

/** Persistent demo banner — never fully dismissible (DESIGN-BRIEF §9.2). */
export function DemoBanner() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 bg-lime px-3 py-2 text-center text-[13px] font-semibold text-limeink">
      <span className="rounded-full bg-limeink px-2 py-0.5 text-[11px] font-bold text-lime">{t('demo.demoBadge')}</span>
      <span>{t('demo.banner')}</span>
      <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
        <Icon.whatsapp size={15} /> {t('demo.whatsapp')} {WHATSAPP_NUMBER}
      </a>
    </div>
  )
}

export function OfflineBanner({ unsynced }) {
  const count = unsynced ?? queueCount()
  return (
    <div className="flex items-center justify-center gap-2 bg-warn px-3 py-2 text-center text-[13px] font-semibold text-[#101613]">
      <Icon.wifiOff size={15} />
      <span>{t('errors.network')}</span>
      {count > 0 && <span className="rounded-full bg-[#101613] px-2 py-0.5 text-[11px] font-bold text-warn">{t('nav.unsynced', { n: count })}</span>}
    </div>
  )
}

/** Minimal decorative vectors — HUD rings, landing only. */
export function HudRings({ className = '' }) {
  return (
    <svg viewBox="0 0 400 400" className={className} aria-hidden="true">
      <g fill="none" stroke="#C6F135" strokeOpacity="0.35">
        <circle cx="200" cy="200" r="190" strokeDasharray="2 10" />
        <circle cx="200" cy="200" r="150" strokeDasharray="40 30" />
        <circle cx="200" cy="200" r="110" />
        <circle cx="200" cy="200" r="70" strokeDasharray="4 8" />
      </g>
      <circle cx="200" cy="200" r="6" fill="#C6F135" />
      <circle cx="200" cy="50" r="4" fill="#C6F135" />
      <circle cx="350" cy="200" r="4" fill="#C6F135" />
    </svg>
  )
}

export function LogoMark({ size = 36 }) {
  return (
    <span className="inline-flex items-center justify-center rounded-lg bg-lime font-bold text-limeink" style={{ width: size, height: size, fontSize: size * 0.55 }}>
      Z
    </span>
  )
}

/** Live timer chip: ticking clock + pulsing LIVE dot. Ticks every second. */
export function LiveChip({ label }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const iv = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(iv)
  }, [])
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const ss = String(now.getSeconds()).padStart(2, '0')
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-[12px] font-semibold text-ink">
      <span className="live-dot" aria-hidden="true" />
      <span className="text-ok">{label || 'LIVE'}</span>
      <span className="tabular text-ink2">{hh}:{mm}:{ss}</span>
    </span>
  )
}
