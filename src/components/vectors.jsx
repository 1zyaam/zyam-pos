// ZYAM POS v3 — Custom code-drawn SVG graphics (final prompt §3 "EVERYTHING
// ANIMATED": every screen gets custom SVG graphics; vectors are custom
// inline-SVG, never stock photos). All art is lime-on-token, drawn in code.
import { useMemo } from 'react'

const LIME = '#C6F135'

function hashStr(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/** Deterministic pseudo-QR: a 21x21 finder-pattern + hash-driven modules.
    It is a decorative verification graphic, not a scannable code. */
export function ReceiptQr({ value = 'ZYAM-POS', size = 84 }) {
  const cells = useMemo(() => {
    const h = hashStr(String(value))
    const out = []
    for (let y = 0; y < 21; y++) {
      for (let x = 0; x < 21; x++) {
        const inFinder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13)
        if (inFinder) continue
        const bit = ((h >> ((x * 7 + y * 13) % 24)) ^ (x * 31 + y * 17)) & 1
        if (bit) out.push([x, y])
      }
    }
    return out
  }, [value])
  const cell = size / 25
  const finder = (ox, oy) => (
    <g key={`${ox}-${oy}`}>
      <rect x={ox * cell} y={oy * cell} width={7 * cell} height={7 * cell} fill="#111" />
      <rect x={(ox + 1) * cell} y={(oy + 1) * cell} width={5 * cell} height={5 * cell} fill="#fff" />
      <rect x={(ox + 2) * cell} y={(oy + 2) * cell} width={3 * cell} height={3 * cell} fill="#111" />
    </g>
  )
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label="Invoice verification graphic" className="shrink-0 rounded bg-white p-1">
      <rect width={size} height={size} fill="#fff" />
      <g transform={`translate(${2 * cell},${2 * cell})`}>
        {finder(0, 0)}{finder(14, 0)}{finder(0, 14)}
        {cells.map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x * cell} y={y * cell} width={cell * 0.92} height={cell * 0.92} fill="#111" />
        ))}
      </g>
    </svg>
  )
}

function ArtFrame({ children, label }) {
  return (
    <svg viewBox="0 0 160 120" className="h-[104px] w-[140px]" role="img" aria-label={label}>
      <circle cx="80" cy="60" r="54" fill="none" stroke={LIME} strokeOpacity="0.25" strokeDasharray="3 6" />
      <circle cx="80" cy="60" r="44" fill="var(--elevated)" fillOpacity="0.5" />
      {children}
      <circle cx="128" cy="26" r="3" fill={LIME} className="float-y" />
      <circle cx="30" cy="92" r="2.5" fill={LIME} opacity="0.7" />
    </svg>
  )
}

/** Contextual empty-state illustration. kind: orders | stock | customers |
    data | search | school | money | default */
export function EmptyArt({ kind = 'default' }) {
  const g = { stroke: LIME, strokeWidth: 2.5, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }
  const art = {
    orders: (
      <g {...g}>
        <rect x="58" y="34" width="44" height="54" rx="6" />
        <line x1="66" y1="48" x2="94" y2="48" /><line x1="66" y1="58" x2="94" y2="58" /><line x1="66" y1="68" x2="84" y2="68" />
        <circle cx="104" cy="88" r="10" fill="var(--card)" /><path d="M100 88h8" />
      </g>
    ),
    stock: (
      <g {...g}>
        <path d="M50 44 L80 30 L110 44 L110 76 L80 90 L50 76 Z" />
        <path d="M50 44 L80 58 L110 44 M80 58 L80 90" />
        <path d="M62 70 l6 6 10 -12" strokeWidth="2" />
      </g>
    ),
    customers: (
      <g {...g}>
        <circle cx="68" cy="52" r="12" /><path d="M48 86 c2 -12 10 -18 20 -18 s18 6 20 18" />
        <circle cx="100" cy="56" r="9" /><path d="M94 84 c1 -8 6 -13 12 -13" />
      </g>
    ),
    data: (
      <g {...g}>
        <path d="M46 84 L66 62 L82 72 L104 42" />
        <circle cx="104" cy="42" r="4" fill={LIME} stroke="none" />
        <path d="M46 92 h62" strokeOpacity="0.4" />
      </g>
    ),
    search: (
      <g {...g}>
        <circle cx="74" cy="58" r="20" />
        <line x1="89" y1="73" x2="106" y2="90" />
        <path d="M66 58 h16 M74 50 v16" />
      </g>
    ),
    school: (
      <g {...g}>
        <path d="M80 40 L112 54 L80 68 L48 54 Z" />
        <path d="M62 62 v16 c0 6 36 6 36 0 V62" />
        <line x1="108" y1="56" x2="108" y2="76" />
      </g>
    ),
    money: (
      <g {...g}>
        <circle cx="80" cy="60" r="24" />
        <text x="80" y="68" textAnchor="middle" fontSize="22" fontWeight="800" fill={LIME} stroke="none">Rs</text>
        <circle cx="52" cy="40" r="8" /><circle cx="110" cy="82" r="6" />
      </g>
    ),
    default: (
      <g {...g}>
        <path d="M80 34 l6 14 14 2 -10 10 2 15 -12 -7 -12 7 2 -15 -10 -10 14 -2 Z" />
      </g>
    ),
  }[kind] || null
  return <ArtFrame label={`${kind} illustration`}>{art}</ArtFrame>
}

/** Auth / login side illustration: shop + POS terminal + rising chart. */
export function AuthArt({ className = '' }) {
  return (
    <svg viewBox="0 0 320 240" className={className} role="img" aria-label="ZYAM POS illustration">
      <circle cx="160" cy="120" r="104" fill="none" stroke={LIME} strokeOpacity="0.3" strokeDasharray="3 7" />
      <circle cx="160" cy="120" r="86" fill="var(--elevated)" fillOpacity="0.45" />
      <g stroke={LIME} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M96 150 V96 a8 8 0 0 1 8 -8 h112 a8 8 0 0 1 8 8 v54" />
        <path d="M96 108 h128 M112 108 v-14 M160 108 v-14 M208 108 v-14" />
        <rect x="128" y="150" width="64" height="34" rx="6" />
        <rect x="140" y="160" width="40" height="7" rx="3" fill={LIME} stroke="none" />
        <path d="M96 108 l14 -18 16 10 18 -20 16 12 14 -14" strokeWidth="2.5" />
      </g>
      <circle cx="232" cy="62" r="5" fill={LIME} className="float-y" />
      <circle cx="84" cy="70" r="4" fill={LIME} opacity="0.7" />
      <circle cx="248" cy="150" r="3.5" fill={LIME} opacity="0.7" />
    </svg>
  )
}

/** Small decorative chart-line ribbon for dashboard headers. */
export function DashArt({ className = '' }) {
  return (
    <svg viewBox="0 0 220 64" className={className} role="img" aria-hidden="true">
      <path d="M4 52 L34 40 L62 46 L92 26 L122 34 L152 14 L182 22 L216 6" fill="none" stroke={LIME} strokeWidth="3" strokeLinecap="round" pathLength={1} className="chart-line-draw" />
      <path d="M4 52 L34 40 L62 46 L92 26 L122 34 L152 14 L182 22 L216 6 L216 64 L4 64 Z" fill={LIME} fillOpacity="0.08" className="chart-area-fade" />
      <circle cx="216" cy="6" r="4" fill={LIME} />
    </svg>
  )
}

/** Dashboard hero rings: receipt + coin + chart chips floating. */
export function HeroArt({ className = '' }) {
  return (
    <svg viewBox="0 0 200 120" className={className} role="img" aria-hidden="true">
      <g stroke={LIME} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <rect x="28" y="22" width="52" height="66" rx="8" />
        <line x1="38" y1="38" x2="70" y2="38" /><line x1="38" y1="50" x2="70" y2="50" /><line x1="38" y1="62" x2="60" y2="62" />
        <circle cx="132" cy="52" r="26" />
        <text x="132" y="60" textAnchor="middle" fontSize="16" fontWeight="800" fill={LIME} stroke="none">Rs</text>
        <path d="M150 92 L166 78 L178 84 L196 66" strokeWidth="2.5" />
      </g>
      <circle cx="176" cy="30" r="4" fill={LIME} className="float-y" />
      <circle cx="22" cy="96" r="3" fill={LIME} opacity="0.7" />
    </svg>
  )
}
