// Drawer — right slide-in panel for Zyam POS.
// All visuals come from index.css (.anim-overlay, .anim-drawer, .icon-btn)
// so the look can be restyled in one place. No hardcoded user-visible
// strings: the title arrives via props, already translated by the caller.
import { useEffect, useRef } from 'react'
import { Icon } from './icons'

export function Drawer({ open, onClose, title, children, footer, closeLabel }) {
  const panelRef = useRef(null)

  // ESC closes; lock body scroll while open; focus the panel on open.
  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="anim-overlay fixed inset-0 z-50"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <aside
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className="anim-drawer absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-midnight-card text-white shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div className="min-w-0 font-display text-lg font-bold leading-snug">{title}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="icon-btn shrink-0"
          >
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-white/10 px-5 py-4">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  )
}

export default Drawer
