// ZYAM POS v2 — Table, StatusPill, Badge (DESIGN-BRIEF §4.2).
// Status pills: tinted 10% background + paired text + dot + word. Never colour alone.
const PILL_TONES = {
  green: { bg: 'var(--pill-ok-bg)', fg: 'var(--ok)' },
  amber: { bg: 'var(--pill-warn-bg)', fg: 'var(--warn)' },
  red: { bg: 'var(--pill-bad-bg)', fg: 'var(--bad)' },
  blue: { bg: 'var(--pill-info-bg)', fg: 'var(--info)' },
  lime: { bg: 'var(--pill-lime-bg)', fg: 'var(--lime-text)' },
  grey: { bg: 'var(--elevated)', fg: 'var(--ink2)' },
}

export function StatusPill({ tone = 'grey', children }) {
  const t = PILL_TONES[tone] || PILL_TONES.grey
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap" style={{ background: t.bg, color: t.fg }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: t.fg }} />
      {children}
    </span>
  )
}

export function Badge({ count, className = '' }) {
  if (!count) return null
  return (
    <span className={`inline-flex min-w-5 items-center justify-center rounded-full bg-bad px-1.5 py-0.5 text-[11px] font-bold text-white ${className}`}>
      {count}
    </span>
  )
}

export function orderStatusTone(status) {
  if (status === 'paid') return 'green'
  if (status === 'open') return 'amber'
  if (status === 'voided' || status === 'refunded') return 'red'
  return 'grey'
}

export function Table({ columns, rows, onRowClick, emptyText = 'No rows yet' }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-card">
      <table className="w-full min-w-[520px] border-collapse text-[13px] sm:text-sm">
        <thead>
          <tr className="border-b border-line text-left text-ink2">
            {columns.map((c) => (
              <th key={c.key} className={`px-4 py-3 font-medium ${c.numeric ? 'text-right' : ''}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr><td colSpan={columns.length} className="px-4 py-8 text-center text-ink2">{emptyText}</td></tr>
          )}
          {rows.map((row, i) => (
            <tr key={row.id || i} onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`border-b border-line last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-elevated/60' : ''}`}>
              {columns.map((c) => (
                <td key={c.key} className={`px-4 py-3 ${c.numeric ? 'text-right tabular whitespace-nowrap' : ''}`}>
                  {c.render ? c.render(row) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
