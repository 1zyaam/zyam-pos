// Vectors — custom lightweight inline-SVG illustrations for Zyam POS.
// Pure functions returning SVG, no external assets. Flat geometric style,
// stroke width 2 to match the icon set; lime #C6F135 accents on midnight,
// mint #34D399 for the ordering-web success art. Each component accepts
// className for sizing/colour (colour comes from currentColor).
// Keep every illustration under ~60 lines.

const LIME = '#C6F135'
const MINT = '#34D399'
const svgProps = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

// HeroArt — landing hero: POS dashboard window with a rising chart,
// bar chart and an overlapping receipt, lime accents on midnight.
export function HeroArt({ className }) {
  return (
    <svg viewBox="0 0 320 240" {...svgProps} className={className} aria-hidden="true">
      <rect x="14" y="18" width="292" height="188" rx="16" />
      <path d="M14 52h292" />
      <circle cx="34" cy="35" r="3.5" fill="currentColor" stroke="none" />
      <circle cx="50" cy="35" r="3.5" fill="currentColor" stroke="none" opacity="0.45" />
      <circle cx="66" cy="35" r="3.5" fill="currentColor" stroke="none" opacity="0.45" />
      <path d="M36 148 84 118l38-30 44 18 52-34 44-14" stroke={LIME} strokeWidth="2.5" />
      <circle cx="262" cy="58" r="4" fill={LIME} stroke="none" />
      <rect x="40" y="150" width="26" height="34" rx="4" fill="currentColor" opacity="0.25" stroke="none" />
      <rect x="78" y="132" width="26" height="52" rx="4" fill="currentColor" opacity="0.25" stroke="none" />
      <rect x="116" y="112" width="26" height="72" rx="4" fill={LIME} stroke="none" />
      <rect x="168" y="108" width="118" height="98" rx="12" fill="currentColor" opacity="0.06" />
      <path d="M180 130h94" />
      <path d="M180 146h94" opacity="0.6" />
      <path d="M180 162h60" opacity="0.6" />
      <path d="M180 184h94" stroke={LIME} />
      <circle cx="268" cy="106" r="15" fill={LIME} stroke="none" />
      <path d="m261 106 5 5 9-10" stroke="#141414" strokeWidth="2.5" />
    </svg>
  )
}

// EmptyOrders — a receipt with a small clock: no orders yet.
export function EmptyOrders({ className }) {
  return (
    <svg viewBox="0 0 200 160" {...svgProps} className={className} aria-hidden="true">
      <path d="M62 18h76v124l-9.5-6.5L119 142l-9.5-6.5L100 142l-9.5-6.5L81 142l-9.5-6.5L62 142z" />
      <path d="M80 44h40" />
      <path d="M80 60h40" opacity="0.6" />
      <path d="M80 76h28" opacity="0.6" />
      <path d="M80 104h40" stroke={LIME} />
      <circle cx="152" cy="118" r="24" fill="#14141f" />
      <path d="M152 106v12l8 5" stroke={LIME} />
    </svg>
  )
}

// EmptyCustomers — two people and a lime plus: no customers yet.
export function EmptyCustomers({ className }) {
  return (
    <svg viewBox="0 0 200 160" {...svgProps} className={className} aria-hidden="true">
      <circle cx="72" cy="56" r="22" />
      <path d="M32 132v-8a40 40 0 0 1 80 0v8" />
      <circle cx="140" cy="66" r="16" opacity="0.6" />
      <path d="M116 132v-6a34 34 0 0 1 48-6" opacity="0.6" />
      <circle cx="152" cy="118" r="18" fill={LIME} stroke="none" />
      <path d="M152 109v18M143 118h18" stroke="#141414" strokeWidth="2.5" />
    </svg>
  )
}

// EmptyProducts — an open box: no products yet.
export function EmptyProducts({ className }) {
  return (
    <svg viewBox="0 0 200 160" {...svgProps} className={className} aria-hidden="true">
      <path d="M100 30 178 66v52l-78 36-78-36V66z" />
      <path d="M22 66l78 36 78-36" />
      <path d="M100 102v52" />
      <path d="M100 30 62 50M100 30l38 20" stroke={LIME} />
      <path d="M40 46 22 30M160 46l18-16" opacity="0.6" />
      <path d="M100 14v10" stroke={LIME} />
    </svg>
  )
}

// EmptyGeneric — a magnifier over a dashed ring: nothing here yet.
export function EmptyGeneric({ className }) {
  return (
    <svg viewBox="0 0 200 160" {...svgProps} className={className} aria-hidden="true">
      <circle cx="100" cy="76" r="52" strokeDasharray="4 8" opacity="0.45" />
      <circle cx="92" cy="70" r="30" />
      <path d="m113 91 26 26" strokeWidth="3" />
      <path d="M92 58v24M80 70h24" stroke={LIME} />
      <circle cx="146" cy="36" r="3" fill={LIME} stroke="none" />
      <circle cx="56" cy="128" r="3" fill={LIME} stroke="none" />
    </svg>
  )
}

// OrderSuccess — mint/green check over a receipt: order placed (ordering web).
export function OrderSuccess({ className }) {
  return (
    <svg viewBox="0 0 200 160" {...svgProps} className={className} aria-hidden="true">
      <circle cx="100" cy="62" r="42" stroke={MINT} strokeWidth="2.5" />
      <path d="m82 62 12 12 24-26" stroke={MINT} strokeWidth="3" />
      <path d="M66 108h68v34l-8.5-5.5L117 142l-8.5-5.5L100 142l-8.5-5.5L83 142l-8.5-5.5L66 142z" opacity="0.8" />
      <path d="M78 122h44" opacity="0.6" />
      <path d="M38 44l6 6M62 30v8" stroke={MINT} />
      <path d="M162 44l-6 6M138 30v8" stroke={MINT} />
    </svg>
  )
}

export default HeroArt
