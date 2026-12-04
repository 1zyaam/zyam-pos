// ZYAM POS v4 — Phoenix shared UI kit. Reuses the v3 design system
// (Button / Card / Modal / Table / charts / feedback) and the motion classes
// in src/theme/tokens.css (page-enter, stagger, pressable, live-dot,
// modal-pop). No new dependencies. Every screen built on this kit animates:
// staggered cards, CountUp numbers, charts that draw in, pressable buttons.
// Branding is ZYAM POS only (midnight + lime).
import { t } from '../lib/i18n/index.js'
import { Icon } from './icons.jsx'
import { Button } from './Button.jsx'
import { Card, StatCard } from './Card.jsx'
import { Sparkline } from './charts.jsx'
import { EmptyState } from './feedback.jsx'
import { LiveChip } from './chrome.jsx'

/** Page head: title + subtitle + action buttons + animated art chip.
 *  `icon` is an Icon component (e.g. Icon.receipt). `live` shows the LIVE dot. */
export function PhxPageHead({ title, subtitle, actions, icon, live = false }) {
  const Ico = icon || Icon.home
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="float-y flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lime text-limeink">
          <Ico size={22} />
        </span>
        <div>
          <h1 className="flex items-center gap-2 text-[22px] leading-tight font-bold text-ink">
            {title}
            {live && <LiveChip label={t('nav.online')} />}
          </h1>
          {subtitle && <p className="mt-0.5 text-[14px] text-ink2">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** KPI stat card: label, CountUp value (money or plain), sub-line, optional
 *  sparkline / animated bars, icon, pressable. `hero` uses the lime hero card. */
export function PhxStatCard({ label, value, money = false, sub, icon, sparkData, delta, deltaTone, hero = false, onClick }) {
  const spark = sparkData ? <Sparkline data={sparkData} /> : undefined
  const ico = icon ? <span className="flex h-8 w-8 items-center justify-center rounded-full bg-lime/15 text-lime">{icon}</span> : undefined
  const card = (
    <StatCard label={label} value={value} money={money} note={sub} delta={delta} deltaTone={deltaTone} sparkline={spark} hero={hero} icon={ico} />
  )
  if (!onClick) return card
  return (
    <button type="button" onClick={onClick} className="pressable block w-full cursor-pointer text-left">
      {card}
    </button>
  )
}

/** Stagger grid of stat cards. `stats` is an array of PhxStatCard props. */
export function PhxKpiRow({ stats }) {
  return (
    <div className="stagger mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((s, i) => <PhxStatCard key={s.label || i} {...s} />)}
    </div>
  )
}

/** Pill tabs. `tabs`: [{ id, label, icon? }]. `active`: current id. */
export function PhxTabs({ tabs, active, onChange }) {
  return (
    <div className="mb-4 flex flex-wrap gap-2" role="tablist">
      {tabs.map((tab) => {
        const isActive = tab.id === active
        const Ico = tab.icon
        return (
          <button key={tab.id} type="button" role="tab" aria-selected={isActive} onClick={() => onChange(tab.id)}
            className={`pressable flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-semibold ${
              isActive ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'
            }`}>
            {Ico && <Ico size={16} />}
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

/** Empty state wrapper (EmptyArt kinds: orders | stock | customers | data |
 *  search | school | money | default). */
export function PhxEmpty({ kind = 'default', title, body, ctaLabel, onCta }) {
  return <EmptyState art={kind} icon={<Icon.box size={24} />} title={title} body={body} ctaLabel={ctaLabel} onCta={onCta} />
}

/** Generic card shell for Phoenix pages (title row + body). */
export function PhxCard({ title, subtitle, actions, children, className = '' }) {
  return (
    <Card className={className}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-[16px] font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] text-ink2">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </Card>
  )
}

/** Stub page used until a feature builder replaces it: page head + the
 *  shared "coming soon" empty state. `title` / `subtitle` are plain strings
 *  (builders pass t('phx.nav.*') values). */
export function PhxStub({ title, subtitle, icon, art = 'default' }) {
  return (
    <div>
      <PhxPageHead title={title} subtitle={subtitle} icon={icon} />
      <PhxEmpty kind={art} title={t('phx.common.comingSoonTitle')} body={t('phx.common.comingSoonBody')} />
      <p className="mt-4 text-center text-[13px] text-ink2">
        <Button variant="secondary" onClick={() => { window.location.hash = '#/pos/phx/today' }}>
          {t('phx.nav.today')}
        </Button>
      </p>
    </div>
  )
}
