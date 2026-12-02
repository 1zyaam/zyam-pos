// Sparkline — tiny SVG trend line with a Pulso draw-in animation
// (stroke-dashoffset via .anim-line-draw, pathLength="1") + soft area
// fill. Renders NOTHING when `points` is empty/undefined — call sites
// must pass a real series; no demo data is ever invented here.
// `labels` (optional, same length as points) gives each point a native
// SVG <title> tooltip with the real value. Scales to its container via
// viewBox; `width`/`height` set the aspect ratio.
export default function Sparkline({
  points,
  labels,
  width = 120,
  height = 36,
  color = '#c6f135',
  strokeWidth = 2,
  className = '',
  style,
}) {
  if (!Array.isArray(points) || points.length === 0) return null

  const w = width
  const h = height
  const pad = 3
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const step = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0
  const xy = points.map((p, i) => [
    pad + i * step,
    h - pad - ((Number(p) - min) / span) * (h - pad * 2),
  ])

  // A single point has no line to draw — show a dot instead.
  if (points.length === 1) {
    return (
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        height="auto"
        preserveAspectRatio="none"
        className={className}
        style={style}
        role="img"
        aria-hidden="true"
      >
        <circle cx={w / 2} cy={h / 2} r={3} fill={color} className="anim-area-fade" />
      </svg>
    )
  }

  const line = xy.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${line} L${(w - pad).toFixed(1)},${h} L${pad},${h} Z`

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      height="auto"
      preserveAspectRatio="none"
      className={className}
      style={style}
      role="img"
      aria-hidden="true"
    >
      <path d={area} fill={color} opacity={0.12} className="anim-area-fade" />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        vectorEffect="non-scaling-stroke"
        className="anim-line-draw"
      />
      {Array.isArray(labels) &&
        xy.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={6}
            fill="transparent"
            stroke="none"
          >
            <title>{labels[i]}</title>
          </circle>
        ))}
    </svg>
  )
}
