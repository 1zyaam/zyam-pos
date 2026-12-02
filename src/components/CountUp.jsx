// CountUp — Pulso-style count-up number (2026-12-02 motion pass).
// Animates from 0 (or the previous value, when `value` changes) to
// `value` with requestAnimationFrame + easeOutCubic. Formatting is NOT
// done here: the call site passes its own format fn (fmtRs / fmtNum),
// so Urdu digits and the Rs prefix stay exactly as the page already
// renders them. Respects prefers-reduced-motion (jumps straight to the
// value) and cancels the animation on unmount / value change.
import { useEffect, useRef, useState } from 'react'

const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3)

export default function CountUp({ value, format, duration = 900 }) {
  const [display, setDisplay] = useState(0)
  const currentRef = useRef(0)
  const rafRef = useRef(null)

  useEffect(() => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      currentRef.current = value
      setDisplay(value)
      return undefined
    }
    const from = currentRef.current
    if (from === value) {
      setDisplay(value)
      return undefined
    }
    const start = performance.now()
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration)
      const v = from + (value - from) * easeOutCubic(p)
      currentRef.current = v
      setDisplay(v)
      if (p < 1) rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [value, duration])

  // Non-numeric values (null / '—') are the call site's "no data" state:
  // render them as-is, never animate them.
  if (typeof value !== 'number' || !Number.isFinite(value)) return <>{value ?? '—'}</>
  return <>{typeof format === 'function' ? format(display) : display}</>
}
