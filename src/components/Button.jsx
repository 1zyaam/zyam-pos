// ZYAM POS v2 — Button system (DESIGN-BRIEF §3).
// 4 variants (Primary / Secondary / Ghost / Danger) x 6 states
// (enabled, hover, focus, pressed, disabled, loading). Icon + label on all
// primary/secondary actions. Labels name the result: "Charge Rs 1,250".
// Final prompt §3 "EVERYTHING ANIMATED": every button has hover lift + glow,
// press scale, and a JS ripple (pointerdown ink). A button that does not
// react to hover/press is a bug.
import { useCallback } from 'react'
import { Icon } from './icons.jsx'

function spawnRipple(e) {
  const host = e.currentTarget
  if (!host || host.disabled) return
  const rect = host.getBoundingClientRect()
  const d = Math.max(rect.width, rect.height) * 2.2
  const ink = document.createElement('span')
  ink.className = 'ripple-ink'
  ink.style.width = `${d}px`
  ink.style.height = `${d}px`
  ink.style.left = `${(e.clientX ?? rect.left + rect.width / 2) - rect.left - d / 2}px`
  ink.style.top = `${(e.clientY ?? rect.top + rect.height / 2) - rect.top - d / 2}px`
  ink.addEventListener('animationend', () => ink.remove())
  host.appendChild(ink)
}

const SIZES = {
  s: 'h-8 px-3 text-[13px] gap-1.5',
  m: 'h-11 px-4 text-[15px] gap-2',
  l: 'h-14 px-5 text-base gap-2',
}
const VARIANTS = {
  primary: 'bg-lime text-limeink font-semibold hover:bg-limehover hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(198,241,53,0.35)] active:scale-[0.97] active:translate-y-0 shadow-none',
  secondary: 'bg-transparent text-ink border border-line hover:border-lime/60 hover:text-limetext hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(0,0,0,0.3)] active:scale-[0.97]',
  ghost: 'bg-elevated text-ink hover:bg-modal hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(0,0,0,0.3)] active:scale-[0.97]',
  danger: 'bg-bad text-white font-semibold hover:opacity-90 hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(239,68,68,0.35)] active:scale-[0.97]',
  limeOutline: 'bg-transparent text-limetext border border-lime/60 hover:bg-lime/10 hover:-translate-y-0.5 active:scale-[0.97]',
}

export function Button({ variant = 'primary', size = 'm', icon, trailingIcon, loading = false, disabled = false, className = '', children, onPointerDown, ...rest }) {
  const isDisabled = disabled || loading
  const onDown = useCallback((e) => { spawnRipple(e); onPointerDown?.(e) }, [onPointerDown])
  // Disabled buttons must LOOK disabled: no hover lift/glow, no press scale,
  // greyed + faded, not-allowed cursor — even for the bright lime primary.
  const variantCls = isDisabled
    ? (VARIANTS[variant] || VARIANTS.primary).split(' ').filter((c) => !c.startsWith('hover:') && !c.startsWith('active:')).join(' ')
    : (VARIANTS[variant] || VARIANTS.primary)
  return (
    <button
      type="button"
      disabled={isDisabled}
      aria-busy={loading || undefined}
      onPointerDown={onDown}
      className={`ripple-host icon-anim inline-flex items-center justify-center rounded-lg transition-all duration-150 select-none
        ${SIZES[size]} ${variantCls}
        ${isDisabled ? 'opacity-40 saturate-50 cursor-not-allowed' : 'cursor-pointer'}
        focus-visible:outline-2 focus-visible:outline-lime
        ${className}`}
      {...rest}
    >
      {loading ? <span className="spin inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent" aria-hidden="true" /> : icon}
      <span className="relative z-[1]">{loading ? 'Processing…' : children}</span>
      {trailingIcon && !loading ? <span className="relative z-[1] inline-flex">{trailingIcon}</span> : null}
    </button>
  )
}

export function IconButton({ label, className = '', children, onPointerDown, ...rest }) {
  const onDown = useCallback((e) => { spawnRipple(e); onPointerDown?.(e) }, [onPointerDown])
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={onDown}
      className={`ripple-host icon-anim inline-flex h-11 w-11 items-center justify-center rounded-lg bg-elevated text-ink transition-all duration-150 hover:bg-modal hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(0,0,0,0.3)] active:scale-[0.97] cursor-pointer focus-visible:outline-2 focus-visible:outline-lime ${className}`}
      {...rest}
    >
      <span className="relative z-[1] inline-flex">{children}</span>
    </button>
  )
}

export function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`pressable relative h-7 w-12 shrink-0 rounded-full transition-colors cursor-pointer ${checked ? 'bg-lime' : 'bg-elevated border border-line'}`}
    >
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} style={checked ? { background: '#101613' } : undefined} />
    </button>
  )
}

export { Icon }
