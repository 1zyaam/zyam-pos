// Modal — shared dialog shell for Zyam POS.
// All visuals come from index.css (.anim-overlay, .anim-modal, .card,
// .btn-primary, .btn-ghost, .btn-danger, .icon-btn) so the look can be
// restyled in one place. No hardcoded user-visible strings: every label
// arrives via props, already translated by the caller.
import { useEffect, useRef } from 'react'
import { Icon } from './icons'

const SIZES = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
}

export function Modal({ open, onClose, title, children, footer, size = 'md', closeLabel }) {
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
      className="anim-overlay fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={`anim-modal card w-full ${SIZES[size] || SIZES.md} max-h-[90vh] overflow-y-auto rounded-3xl p-6 text-white outline-none`}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="min-w-0 font-display text-xl font-bold leading-snug">{title}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="icon-btn shrink-0"
          >
            <Icon name="x" size={20} />
          </button>
        </div>
        <div>{children}</div>
        {footer ? <div className="mt-6 flex flex-wrap items-center justify-end gap-3">{footer}</div> : null}
      </div>
    </div>
  )
}

// ConfirmModal — yes/no confirmation built on Modal.
// danger = red confirm button + alert icon in red; normal = lime confirm.
// busy disables both buttons while the action runs.
export function ConfirmModal({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  icon = 'alert',
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm">
      <div className="flex items-start gap-3">
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
            danger ? 'bg-red-500/15 text-red-400' : 'bg-lime/15 text-lime'
          }`}
        >
          <Icon name={icon} size={22} />
        </span>
        <p className="pt-2 text-sm leading-relaxed text-white/70">{body}</p>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={danger ? 'btn-danger' : 'btn-primary'}
          onClick={onConfirm}
          disabled={busy}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

export default Modal
