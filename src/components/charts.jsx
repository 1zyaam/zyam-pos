// ZYAM POS v2 — Charts: hand-rolled SVG (zero chart dependency, light bundle).
// Area / Bar / Donut / Sparkline / tick-Gauge. One message per chart, labelled axes,
// centre total on donuts, tooltips with exact values. Draw-in once, 400–600ms.
// Colours desaturated ~15% in dark mode via opacity on muted segments.
import { useEffect, useState } from 'react'
import { formatMoney } from '../lib/i18n/index.js'

const LIME = '#C6F135'

function useHover() {
  const [hover, setHover] = useState(null)
  return { hover, setHover }
}

export function AreaChart({ data, height = 180, money = true }) {
  const { hover, setHover } = useHover()
  const W = 640, H = height, PAD = 8
  const max = Math.max(1, ...data.map((d) => d.sales))
  const pts = data.map((d, i) => [PAD + (i * (W - PAD * 2)) / Math.max(1, data.length - 1), H - 24 - (d.sales / max) * (H - 48)])
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0]},${H - 24} L${pts[0][0]},${H - 24} Z`
  return (
    <div className="chart-draw relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Sales chart">
        <defs>
          <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={LIME} stopOpacity="0.35" />
            <stop offset="100%" stopColor={LIME} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={PAD} x2={W - PAD} y1={H - 24 - f * (H - 48)} y2={H - 24 - f * (H - 48)} stroke="var(--line)" strokeDasharray="3 4" />
        ))}
        <path d={area} fill="url(#areaFill)" className="chart-area-fade" />
        <path d={line} fill="none" stroke={LIME} strokeWidth="2.5" strokeLinecap="round" pathLength={1} className="chart-line-draw" />
        {pts.map(([x, y], i) => (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <circle cx={x} cy={y} r="10" fill="transparent" />
            <circle cx={x} cy={y} r={hover === i ? 5 : 3} fill={LIME} stroke="var(--card)" strokeWidth="2" />
          </g>
        ))}
        {data.map((d, i) => (
          <text key={i} x={pts[i][0]} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--ink2)">{d.label}</text>
        ))}
      </svg>
      {hover != null && (
        <div className="pointer-events-none absolute rounded-lg bg-ink px-3 py-2 text-[12px] font-medium text-canvas shadow-lg"
          style={{ left: `${(pts[hover][0] / W) * 100}%`, top: 0, transform: 'translateX(-50%)' }}>
          {data[hover].label}: {money ? formatMoney(data[hover].sales) : data[hover].sales} · {data[hover].count} orders
        </div>
      )}
    </div>
  )
}

export function BarChart({ data, height = 180, money = true, highlightMax = true }) {
  const { hover, setHover } = useHover()
  const W = 640, H = height
  const max = Math.max(1, ...data.map((d) => d.value))
  const bw = (W - 16) / data.length
  const maxIdx = data.reduce((mi, d, i) => (d.value > data[mi].value ? i : mi), 0)
  return (
    <div className="chart-draw relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Bar chart">
        {data.map((d, i) => {
          const h = (d.value / max) * (H - 40)
          const x = 8 + i * bw + bw * 0.18
          const isMax = highlightMax && i === maxIdx
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={x} y={H - 24 - h} width={bw * 0.64} height={h} rx="4" className="chart-bar"
                style={{ animationDelay: `${i * 60}ms` }}
                fill={LIME} stroke={isMax ? 'none' : 'var(--line)'} opacity={hover === i ? 1 : isMax ? 1 : 0.35} />
              <text x={x + bw * 0.32} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--ink2)">{d.label}</text>
            </g>
          )
        })}
      </svg>
      {hover != null && (
        <div className="pointer-events-none absolute rounded-lg bg-ink px-3 py-2 text-[12px] font-medium text-canvas shadow-lg"
          style={{ left: `${((8 + hover * bw + bw * 0.5) / W) * 100}%`, top: 0, transform: 'translateX(-50%)' }}>
          {data[hover].label}: {money ? formatMoney(data[hover].value) : data[hover].value}
        </div>
      )}
    </div>
  )
}

export function DonutChart({ data, centerLabel, centerValue }) {
  const total = data.reduce((a, d) => a + d.value, 0) || 1
  const R = 70, C = 2 * Math.PI * R
  // Segments sweep in one by one on mount (stroke-dasharray transition).
  const [mounted, setMounted] = useState(false)
  useEffect(() => { const r = requestAnimationFrame(() => setMounted(true)); return () => cancelAnimationFrame(r) }, [])
  let offset = 0
  const COLORS = [LIME, '#F59E0B', '#EF4444', '#60A5FA', '#22C55E']
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 180 180" className="chart-draw h-40 w-40 shrink-0" role="img" aria-label="Donut chart">
        <circle cx="90" cy="90" r={R} fill="none" stroke="var(--elevated)" strokeWidth="22" />
        {data.filter((d) => d.value > 0).map((d, i) => {
          const frac = d.value / total
          const el = (
            <circle key={i} cx="90" cy="90" r={R} fill="none" stroke={d.color || COLORS[i % COLORS.length]} strokeWidth="22"
              strokeDasharray={mounted ? `${frac * C} ${C}` : `0 ${C}`} strokeDashoffset={-offset * C} transform="rotate(-90 90 90)"
              style={{ transition: 'stroke-dasharray 700ms cubic-bezier(.22,1,.36,1)', transitionDelay: `${i * 120}ms` }} />
          )
          offset += frac
          return el
        })}
        <text x="90" y="86" textAnchor="middle" fontSize="22" fontWeight="700" fill="var(--ink)" className="tabular">{centerValue}</text>
        <text x="90" y="106" textAnchor="middle" fontSize="11" fill="var(--ink2)">{centerLabel}</text>
      </svg>
      <ul className="space-y-2 text-[13px]">
        {data.map((d, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ background: d.color || COLORS[i % COLORS.length] }} />
            <span className="text-ink">{d.label}</span>
            <span className="tabular ml-auto font-semibold text-ink2 pl-4">{Math.round((d.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Sparkline({ data, width = 120, height = 32 }) {
  if (!data || data.length < 2) return null
  const max = Math.max(1, ...data)
  const min = Math.min(...data)
  const range = max - min || 1
  const coords = data.map((v, i) => [(i * width) / (data.length - 1), height - 4 - ((v - min) / range) * (height - 8)])
  const d = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="mt-2" aria-hidden="true">
      <path d={d} fill="none" stroke={LIME} strokeWidth="2" strokeLinecap="round" pathLength={1} className="chart-line-draw" />
    </svg>
  )
}

/** Radial tick-gauge: thin tick lines, centre % big. Ticks light up progressively. */
export function Gauge({ percent, label, sub }) {
  const ticks = 40
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(percent); return undefined }
    const start = performance.now()
    let raf
    const tick = (now) => {
      const p = Math.min(1, (now - start) / 800)
      setShown(Math.round(percent * (1 - (1 - p) * (1 - p))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [percent])
  const lit = Math.round((shown / 100) * ticks)
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 120 120" className="h-28 w-28 shrink-0" role="img" aria-label={`${label} ${percent}%`}>
        {Array.from({ length: ticks }).map((_, i) => {
          const a = (i / ticks) * Math.PI * 2 - Math.PI / 2
          const x1 = 60 + Math.cos(a) * 48, y1 = 60 + Math.sin(a) * 48
          const x2 = 60 + Math.cos(a) * 56, y2 = 60 + Math.sin(a) * 56
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={i < lit ? LIME : 'var(--elevated)'} strokeWidth="3" strokeLinecap="round" />
        })}
        <text x="60" y="58" textAnchor="middle" fontSize="22" fontWeight="700" fill="var(--ink)" className="tabular">{shown}%</text>
        <text x="60" y="74" textAnchor="middle" fontSize="9" fill="var(--ink2)">{label}</text>
      </svg>
      {sub && <div className="text-[13px] text-ink2">{sub}</div>}
    </div>
  )
}
