// ZYAM POS v2 — Modal, ConfirmModal, Drawer (DESIGN-BRIEF §4.4).
// ConfirmModal for void/freeze/delete — never raw browser dialogs.
// Buttons repeat the action ("Delete product" / "Cancel"), never bare Yes/No.
import { useEffect } from 'react'
import { t } from '../lib/i18n/index.js'
import { Button } from './Button.jsx'
import { Icon } from './icons.jsx'

export function Modal({ open, onClose, title, children, footer }) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-pop w-full max-w-lg rounded-2xl border border-line bg-modal p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-anim flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink hover:bg-card">
            <Icon.x size={18} />
          </button>
        </div>
        <div className="mt-4 text-ink">{children}</div>
        {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  )
}

export function ConfirmModal({ open, onClose, onConfirm, title, body, confirmLabel, danger = false }) {
  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</Button>
      </>}>
      <p className="text-[15px] text-ink2">{body}</p>
    </Modal>
  )
}

export function Drawer({ open, onClose, title, children, footer }) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="backdrop-in fixed inset-0 z-50 bg-black/60" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="drawer-in absolute top-0 right-0 h-full w-full max-w-md overflow-y-auto border-l border-line bg-modal p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="icon-anim flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink hover:bg-card">
            <Icon.x size={18} />
          </button>
        </div>
        <div className="mt-4">{children}</div>
        {footer && <div className="mt-6 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-ink2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-ink3">{hint}</span>}
    </label>
  )
}

export function TextInput({ className = '', ...rest }) {
  return <input className={`h-11 w-full px-3 text-[15px] ${className}`} {...rest} />
}
export function Select({ className = '', children, ...rest }) {
  return <select className={`h-11 w-full px-3 text-[15px] ${className}`} {...rest}>{children}</select>
}
