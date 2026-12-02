// EmptyState — polished centred empty state for Zyam POS.
// Icon sits in a lime-tinted rounded-2xl chip with a soft radial glow
// behind it (see .empty-glow in index.css). All text arrives via props,
// already translated by the caller.
// vector: optional illustration — a vectors.jsx export name ('EmptyOrders',
// 'EmptyCustomers', 'EmptyProducts', 'EmptyGeneric', 'OrderSuccess') or a
// React node. When provided it renders above the icon chip; when absent,
// behaviour is unchanged.
import { Icon } from './icons'
import * as Vectors from './vectors'

export function EmptyState({ icon = 'info', title, body, actionLabel, onAction, vector }) {
  const VectorArt = typeof vector === 'string' ? Vectors[vector] : null
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {vector ? (
        <div className="mb-4 text-white/80" aria-hidden="true">
          {VectorArt ? <VectorArt className="h-28 w-auto" /> : vector}
        </div>
      ) : null}
      <div className="empty-glow relative mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-lime/10 text-lime">
        <Icon name={icon} size={30} />
      </div>
      {title ? (
        <h3 className="font-display text-lg font-bold text-white">{title}</h3>
      ) : null}
      {body ? <p className="mt-2 max-w-sm text-sm leading-relaxed text-white/60">{body}</p> : null}
      {actionLabel && onAction ? (
        <button type="button" className="btn-primary mt-6" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  )
}

export default EmptyState
