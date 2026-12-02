// PageHeader — consistent page heading for Zyam POS.
// Icon in a lime-tinted rounded-2xl chip + display title + muted
// subtitle + optional action node at the right. Wraps on mobile.
import { Icon } from './icons'

export function PageHeader({ icon, title, subtitle, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-4">
      {icon ? (
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
          <Icon name={icon} size={24} />
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-3xl font-extrabold leading-tight text-white">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-white/60">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-3">{action}</div> : null}
    </div>
  )
}

export default PageHeader
