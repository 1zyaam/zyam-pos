// Small presentational widgets for the admin panel (split from
// Admin.jsx, 2026-12-02).
import { useEffect, useRef, useState } from 'react'
import { fmtDate, fmtRs, isOnline, relTime } from './shared'

// Animated number: counts up/down to the new value on change.
export function CountUp({ value, prefix = '', decimals = 0 }) {
  const [display, setDisplay] = useState(0)
  const prevRef = useRef(0)
  useEffect(() => {
    const from = prevRef.current
    const to = Number(value) || 0
    prevRef.current = to
    if (from === to) {
      setDisplay(to)
      return undefined
    }
    const start = performance.now()
    const dur = 700
    let raf = 0
    const tick = (t) => {
      const p = Math.min(1, (t - start) / dur)
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(from + (to - from) * eased)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  const formatted =
    decimals > 0
      ? display.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: decimals })
      : Math.round(display).toLocaleString('en-US')
  return (
    <span className="tnum">
      {prefix}
      {formatted}
    </span>
  )
}

// Presence pill: pulsing green dot when Online, grey when Offline.
export function PresenceBadge({ lastSeenAt, nowMs }) {
  const online = isOnline(lastSeenAt)
  if (online) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
        Online
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold text-stone-700 ring-1 ring-stone-200">
      <span className="inline-block h-2 w-2 rounded-full bg-stone-400" />
      Offline · {relTime(lastSeenAt, nowMs)}
    </span>
  )
}

// Pure-div bar chart (animates height on mount / mode change). No fake data.
// Hover (or tap) a column for a tooltip card with that month's revenue AND
// orders — the Inventory video's tooltip, adapted to real POS data.
export function BarChart({ months, mode }) {
  const [mounted, setMounted] = useState(false)
  const [hover, setHover] = useState(null)
  useEffect(() => {
    setMounted(false)
    const t = setTimeout(() => setMounted(true), 60)
    return () => clearTimeout(t)
  }, [mode, months?.length])
  const values = (months || []).map((d) => Number(mode === 'revenue' ? d.revenue : d.orders) || 0)
  const max = Math.max(...values, 1)
  const maxIdx = values.indexOf(Math.max(...values))
  const n = (months || []).length
  return (
    <div className="relative flex items-end gap-2 sm:gap-3" style={{ height: 190 }}>
      {(months || []).map((d, i) => (
        <div
          key={d.label}
          className="relative flex h-full min-w-0 flex-1 cursor-default flex-col items-center justify-end gap-2"
          onMouseEnter={() => setHover(i)}
          onMouseLeave={() => setHover(null)}
          onClick={() => setHover(hover === i ? null : i)}
        >
          {hover === i && (
            <div
              className={`anim-tooltip absolute top-0 z-10 whitespace-nowrap rounded-2xl border border-stone-200 bg-white px-3 py-2 text-left shadow-lg ${
                i === 0 ? 'left-0' : i === n - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2'
              }`}
            >
              <p className="text-xs font-extrabold text-stone-900">{d.label}</p>
              <p className="mt-0.5 text-xs font-semibold text-stone-700">
                Revenue · <span className="font-bold text-emerald-700 tnum">{fmtRs(d.revenue)}</span>
              </p>
              <p className="text-xs font-semibold text-stone-700">
                Orders · <span className="font-bold text-stone-900 tnum">{d.orders}</span>
              </p>
            </div>
          )}
          <span className="text-[11px] font-bold text-stone-700 tnum" title={d.label}>
            {mode === 'revenue' ? fmtRs(values[i]) : values[i]}
          </span>
          <div
            title={`${d.label}: ${mode === 'revenue' ? fmtRs(values[i]) : `${values[i]} orders`}`}
            style={{ height: mounted ? `${Math.max(4, (values[i] / max) * 130)}px` : '4px' }}
            className={`w-full max-w-10 rounded-t-xl transition-all duration-700 ease-out ${
              i === maxIdx && values[i] > 0 ? 'bg-emerald-600' : 'bg-emerald-600/25'
            }`}
          />
          <span className="text-[11px] font-semibold text-stone-700">{d.month}</span>
        </div>
      ))}
    </div>
  )
}

// SVG area chart for the monthly revenue series. The line draws itself in
// (Pulso line-draw; pathLength="1" + .anim-line-draw) and the fill fades in
// behind it. The dash values live only in the keyframes, so with
// reduced-motion (or no animation support) the finished line still shows.
export function AreaChart({ months }) {
  const w = 340
  const h = 120
  const pad = 8
  const vals = (months || []).map((d) => Number(d.revenue) || 0)
  if (vals.length === 0) return null
  const max = Math.max(...vals, 1)
  const pts = vals.map((v, i) => [
    pad + (i * (w - pad * 2)) / Math.max(vals.length - 1, 1),
    h - pad - (v / max) * (h - pad * 2),
  ])
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Monthly revenue area chart">
      <defs>
        <linearGradient id="adminRevFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#059669" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#059669" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#adminRevFill)" className="anim-area-fade" />
      <path d={line} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" pathLength="1" className="anim-line-draw" />
      {pts.map((p, i) => (
        <circle key={months[i].label} cx={p[0]} cy={p[1]} r="3.5" fill="#059669" stroke="#fff" strokeWidth="1.5">
          <title>{`${months[i].label}: ${fmtRs(vals[i])}`}</title>
        </circle>
      ))}
    </svg>
  )
}

// Tiny sparkline for stat cards (Inventory video's card sparklines). Draws
// itself in via .anim-line-draw; uses currentColor so the card's text
// colour drives the stroke (emerald-600 on white cards, white on the
// emerald hero) — the admin-dark overrides keep it readable in dark mode.
// Returns null for fewer than 2 points: no invented shape from one value.
export function Sparkline({ values, className = 'text-emerald-600' }) {
  const vals = (values || []).map((v) => Number(v)).filter((v) => Number.isFinite(v))
  if (vals.length < 2) return null
  const w = 120
  const h = 36
  const pad = 3
  const max = Math.max(...vals)
  const min = Math.min(...vals)
  const range = max - min || 1
  const pts = vals.map((v, i) => [
    pad + (i * (w - pad * 2)) / (vals.length - 1),
    h - pad - ((v - min) / range) * (h - pad * 2),
  ])
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`
  const last = pts[pts.length - 1]
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={`h-9 w-full ${className}`} aria-hidden="true">
      <path d={area} fill="currentColor" opacity="0.12" className="anim-area-fade" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength="1" className="anim-line-draw" />
      <circle cx={last[0]} cy={last[1]} r="3" fill="currentColor" />
    </svg>
  )
}

// Donut of revenue share by business (Inventory video's sales-goal gauge,
// adapted: share of all-time revenue, not a goal). Segments sweep in on
// mount via a stroke-dasharray transition; the centre shows the total.
// Colours are mid-bright so they read on white AND on dark cards.
// Returns null when there is no revenue to split — never a fake donut.
export const DONUT_COLORS = ['#10b981', '#0ea5e9', '#f59e0b', '#f43f5e', '#8b5cf6', '#a8a29e']

export function DonutChart({ segments }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(false)
    const t = setTimeout(() => setMounted(true), 60)
    return () => clearTimeout(t)
  }, [segments?.length])
  const total = (segments || []).reduce((s, d) => s + (Number(d.value) || 0), 0)
  if (!segments || segments.length === 0 || total <= 0) return null
  const size = 180
  const r = 70
  const c = 2 * Math.PI * r
  let acc = 0
  const arcs = segments.map((d) => {
    const frac = (Number(d.value) || 0) / total
    const len = frac * c
    const arc = { ...d, len, offset: -acc }
    acc += len
    return arc
  })
  return (
    <div className="relative mx-auto w-fit">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Revenue share by business">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="22" className="stroke-stone-100" />
        {arcs.map((a) => (
          <circle
            key={a.label}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={a.color}
            strokeWidth="22"
            strokeDasharray={mounted ? `${Math.max(a.len - 2, 0)} ${c - Math.max(a.len - 2, 0)}` : `0 ${c}`}
            strokeDashoffset={a.offset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ transition: 'stroke-dasharray 700ms cubic-bezier(0.22, 1, 0.36, 1)' }}
          >
            <title>{`${a.label}: ${fmtRs(a.value)}`}</title>
          </circle>
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <p className="text-2xl font-extrabold text-stone-900 tnum">{fmtRs(total)}</p>
        <p className="text-xs font-semibold text-stone-700">All-time revenue</p>
      </div>
    </div>
  )
}

// Tiny inline SVG icons for the left rail (no emoji, no icon font).
export function RailIcon({ kind, active }) {
  const cls = active ? 'text-white' : 'text-stone-700'
  const common = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', className: cls, 'aria-hidden': true }
  switch (kind) {
    case 'dashboard':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="8" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
          <rect x="13" y="13" width="8" height="8" rx="2" />
        </svg>
      )
    case 'clients':
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
          <circle cx="17" cy="9" r="2.5" />
          <path d="M16.5 14.6c2.6.3 4.5 2.2 4.5 5.4" />
        </svg>
      )
    case 'reports':
      return (
        <svg {...common}>
          <path d="M4 20V10" />
          <path d="M10 20V4" />
          <path d="M16 20v-7" />
          <path d="M22 20H2" />
        </svg>
      )
    case 'activity':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3.5 2" />
        </svg>
      )
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5A7 7 0 0 0 19 12Z" />
        </svg>
      )
  }
}

