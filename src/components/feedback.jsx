// ZYAM POS v2 — EmptyState, Skeleton, Toast, CountUp (DESIGN-BRIEF §4.5–4.6).
// Empty state: 48–64px monochrome icon + 3–5 word headline + one primary CTA.
// No illustrations in empty states for a technical tool. Skeletons shaped like
// real content — never a blank white first paint.
import { useEffect, useRef, useState } from 'react'
import { formatMoney, formatNumber } from '../lib/i18n/index.js'
import { Button } from './Button.jsx'
import { EmptyArt } from './vectors.jsx'

export function EmptyState({ icon, title, body, ctaLabel, onCta, art }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-card px-6 py-12 text-center">
      {art ? <div className="art-pop"><EmptyArt kind={art} /></div> : <div className="flex h-14 w-14 items-center justify-center rounded-full bg-elevated text-ink2">{icon}</div>}
      <h3 className="mt-4 text-base font-semibold text-ink">{title}</h3>
      {body && <p className="mt-1 max-w-sm text-[14px] text-ink2">{body}</p>}
      {ctaLabel && <Button className="mt-5" onClick={onCta}>{ctaLabel}</Button>}
    </div>
  )
}

export function Skeleton({ className = '', style }) {
  return <div className={`skeleton rounded-lg ${className}`} style={style} aria-hidden="true" />
}

export function StatSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-3 h-9 w-32" />
      <Skeleton className="mt-3 h-3 w-40" />
    </div>
  )
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="space-y-2 rounded-xl border border-line bg-card p-4">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-11 w-full" />)}
    </div>
  )
}

// Toasts: auto-dismiss 4–6s, bottom-right, one line + optional Undo.
let toastId = 0
const toastListeners = new Set()
export function pushToast(message, { undo, actionLabel, success = false } = {}) {
  const id = ++toastId
  toastListeners.forEach((fn) => fn({ id, message, undo, actionLabel, success }))
  setTimeout(() => toastListeners.forEach((fn) => fn({ id, remove: true })), 5000)
}
export function ToastHost() {
  const [toasts, setToasts] = useState([])
  useEffect(() => {
    const fn = (t) => {
      if (t.remove) { setToasts((list) => list.filter((x) => x.id !== t.id)); return }
      setToasts((list) => [...list.slice(-2), t])
    }
    toastListeners.add(fn)
    return () => toastListeners.delete(fn)
  }, [])
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex flex-col gap-2" aria-live="polite">
      {toasts.map((tst) => (
        <div key={tst.id} className="toast-in pointer-events-auto flex items-center gap-3 rounded-xl border border-line bg-modal px-4 py-3 text-[14px] text-ink shadow-2xl">
          {tst.success && (
            <svg viewBox="0 0 24 24" className="check-draw h-5 w-5 shrink-0" aria-hidden="true">
              <path d="M4 12.5 L9.5 18 L20 6.5" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          <span>{tst.message}</span>
          {tst.undo && <button type="button" className="cursor-pointer font-semibold text-lime" onClick={() => { tst.undo(); setToasts((l) => l.filter((x) => x.id !== tst.id)) }}>{tst.actionLabel || 'Undo'}</button>}
        </div>
      ))}
    </div>
  )
}

// Count-up: digits animate ~500ms ease-out; card shell + label render immediately.
export function CountUp({ value, money = false }) {
  const [shown, setShown] = useState(0)
  const prevRef = useRef(0)
  useEffect(() => {
    const from = prevRef.current
    const to = Number(value || 0)
    prevRef.current = to
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(to); return undefined }
    const start = performance.now()
    const dur = 500
    let raf
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur)
      const eased = 1 - (1 - p) * (1 - p)
      setShown(Math.round(from + (to - from) * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{money ? formatMoney(shown) : formatNumber(shown)}</>
}
