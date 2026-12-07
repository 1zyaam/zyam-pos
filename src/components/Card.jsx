// ZYAM POS v2 — Cards: Card, StatCard, HeroCard (DESIGN-BRIEF §4.1).
// KPI card: metric name + change chip + big tabular figure + comparison note.
// Hero card: exactly one per dashboard — near-black ground, huge lime figure.
import { formatMoney } from '../lib/i18n/index.js'
import { CountUp } from './feedback.jsx'

export function Card({ className = '', children, ...rest }) {
  return (
    <div className={`rounded-xl border border-line bg-card p-5 ${className}`} style={{ boxShadow: 'var(--shadow-card)' }} {...rest}>
      {children}
    </div>
  )
}

export function StatCard({ label, icon, value, delta, deltaTone, note, sparkline, money = false, hero = false }) {
  if (hero) {
    return (
      <div className="rounded-2xl border border-line bg-hero p-5">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium text-ink2">{label}</span>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-lime/15 text-lime">{icon}</span>
        </div>
        <div className="display tabular mt-2 text-[clamp(20px,2.3vw,34px)] leading-none font-bold whitespace-nowrap text-lime">
          <CountUp value={value} money={money} />
        </div>
        <div className="mt-3 flex items-center gap-2 text-[11px] text-ink2">
          {delta != null && (
            <span className={`rounded-md px-1.5 py-0.5 font-semibold ${deltaTone === 'down' ? 'bg-bad/15 text-bad' : 'bg-ok/15 text-ok'}`}>
              {deltaTone === 'down' ? '▼' : '▲'} {delta}
            </span>
          )}
          <span>{note}</span>
        </div>
        {sparkline}
      </div>
    )
  }
  return (
    <Card className="rounded-2xl">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-ink2">{label}</span>
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-elevated text-ink2">{icon}</span>
      </div>
      <div className="tabular mt-2 text-4xl leading-none font-bold text-ink">
        <CountUp value={value} money={money} />
      </div>
      <div className="mt-3 flex items-center gap-2 text-[11px] text-ink2">
        {delta != null && (
          <span className={`rounded-md px-1.5 py-0.5 font-semibold ${deltaTone === 'down' ? 'bg-bad/15 text-bad' : 'bg-ok/15 text-ok'}`}>
            {deltaTone === 'down' ? '▼' : '▲'} {delta}
          </span>
        )}
        <span>{note}</span>
      </div>
      {sparkline}
    </Card>
  )
}

export function HeroCard({ label, value, note }) {
  return (
    <div className="rounded-2xl border border-line bg-hero p-6">
      <div className="text-[13px] font-medium text-ink2">{label}</div>
      <div className="display tabular mt-2 text-5xl font-bold text-lime sm:text-7xl">{formatMoney(value)}</div>
      {note && <div className="mt-2 text-[13px] text-ink2">{note}</div>}
    </div>
  )
}
