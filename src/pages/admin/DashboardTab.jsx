// Admin dashboard tab — rebuilt 2026-12-02 to match the Inventory
// Management Dashboard video (light dashboard: stat cards with sparklines,
// bar chart with Monthly/Yearly-style toggle + hover tooltips, sales-goal
// donut, ranked lists) with Pulso motion (count-up numbers, growing bars,
// drawing lines, pill toggles, status pills).
//
// Every number is REAL — admin_stats RPC + the businesses list passed in
// ctx. Nothing is invented: a missing value renders '…' or an honest
// empty state, never 0-as-data. Deltas (this month vs last month) are
// computed from the real 6-month revenue series.
// No entrance animation hides content: the 2026-12-02 readability fix
// (commit 5dba121) removed fade-up from admin tabs because it left text
// faint/invisible on slow browsers — motion here is count-ups, growing
// bars, drawing lines and the donut sweep only, all of which render their
// finished state when animation is unavailable or reduced.
import { fmtDate, fmtDateTime, fmtRs, initials, modeLabel } from './shared'
import { AreaChart, BarChart, CountUp, DonutChart, DONUT_COLORS, PresenceBadge, Sparkline } from './widgets'
import { Icon } from '../../components/icons'

function daysLeft(iso) {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return null
  return Math.ceil((t - Date.now()) / 86400000)
}

// Month-over-month change from the 6-month series: null when there is no
// previous month to compare with (or the previous month was 0 and this one
// is too). A previous month of 0 with revenue now is genuinely "new".
function monthDelta(series, key) {
  if (!series || series.length < 2) return null
  const cur = Number(series[series.length - 1]?.[key]) || 0
  const prev = Number(series[series.length - 2]?.[key]) || 0
  if (prev === 0) return cur > 0 ? { pct: null, up: true, fresh: true } : null
  return { pct: ((cur - prev) / prev) * 100, up: cur >= prev, fresh: false }
}

function DeltaPill({ delta, dark = false }) {
  if (!delta) return null
  if (delta.fresh) {
    return (
      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${dark ? 'bg-white/15 text-white' : 'bg-emerald-100 text-emerald-800'}`}>
        New this month
      </span>
    )
  }
  const up = delta.up
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-bold tnum ${
        dark
          ? 'bg-white/15 text-white'
          : up
            ? 'bg-emerald-100 text-emerald-800'
            : 'bg-rose-100 text-rose-800'
      }`}
    >
      {up ? '↑' : '↓'} {Math.abs(delta.pct).toFixed(1)}% vs last month
    </span>
  )
}

export default function DashboardTab({ ctx }) {
  const { businesses, stats, statsError, statsLoading, chartMode, setChartMode, nowMs, setTab, listStats, totals, initialLoading, statsTimedOut, revenueMonths, recentPayments, trialEnding, revenueByBusiness, todayLabel, openClient } = ctx

  const revenueSeries = revenueMonths.map((m) => Number(m.revenue) || 0)
  const revenueDelta = monthDelta(revenueMonths, 'revenue')
  const totalClients = totals.total_clients ?? businesses.length
  const share = (n) => (totalClients > 0 ? Math.round(((Number(n) || 0) / totalClients) * 100) : 0)

  // Donut: revenue by business, top 5 + the rest as "Other clients".
  // Businesses with no revenue are left out — a zero slice is invisible
  // and would only add noise to the legend.
  const revenueTotal = revenueByBusiness.reduce((s, b) => s + (Number(b.total) || 0), 0)
  const donutSegments = (() => {
    const withRevenue = revenueByBusiness.filter((b) => Number(b.total) > 0)
    if (withRevenue.length === 0) return []
    const top = withRevenue.slice(0, 5)
    const rest = withRevenue.slice(5)
    const segs = top.map((b, i) => ({ label: b.business_name, value: Number(b.total) || 0, color: DONUT_COLORS[i % DONUT_COLORS.length] }))
    if (rest.length > 0) {
      segs.push({
        label: `Other clients (${rest.length})`,
        value: rest.reduce((s, b) => s + (Number(b.total) || 0), 0),
        color: DONUT_COLORS[5],
      })
    }
    return segs
  })()

  const sixMonthRevenue = revenueMonths.reduce((s, m) => s + (Number(m.revenue) || 0), 0)
  const sixMonthOrders = revenueMonths.reduce((s, m) => s + (Number(m.orders) || 0), 0)
  const topTotal = revenueByBusiness.length > 0 ? Math.max(...revenueByBusiness.map((b) => Number(b.total) || 0), 0) : 0

  const findClientId = (name) => businesses.find((b) => b.name === name)?.id || null

  const clientCards = [
    {
      label: 'Total clients',
      icon: 'users',
      chip: 'bg-emerald-100 text-emerald-700',
      value: totals.total_clients,
      sub: totals.new_clients_30d == null ? 'All businesses on the panel' : `${totals.new_clients_30d} new in the last 30 days`,
      bar: 100,
      barColor: 'bg-emerald-500',
    },
    {
      label: 'Trial',
      icon: 'clock',
      chip: 'bg-amber-100 text-amber-700',
      value: totals.trial,
      sub: `${trialEnding.length} ending in the next 14 days`,
      bar: share(totals.trial),
      barColor: 'bg-amber-500',
    },
    {
      label: 'Active',
      icon: 'checkCircle',
      chip: 'bg-emerald-100 text-emerald-700',
      value: totals.active,
      sub: `${totals.trial ?? '…'} on trial · ${totals.frozen ?? '…'} frozen`,
      bar: share(totals.active),
      barColor: 'bg-emerald-500',
    },
    {
      label: 'Frozen / Suspended',
      icon: 'shield',
      chip: 'bg-rose-100 text-rose-700',
      value: totals.frozen,
      sub: (totals.frozen ?? 0) > 0 ? 'Needs attention — payment overdue' : 'All clear',
      bar: share(totals.frozen),
      barColor: 'bg-rose-500',
    },
    {
      label: 'Online now',
      icon: 'zap',
      chip: 'bg-emerald-100 text-emerald-700',
      value: totals.online_now,
      live: true,
      sub: `${listStats.online} of ${listStats.total} POS open right now`,
      bar: share(totals.online_now),
      barColor: 'bg-emerald-500',
    },
  ]

  return (
<div className="space-y-5">
  {/* Welcome row */}
  <div className="flex flex-wrap items-center gap-3">
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Welcome back, Zyam</h1>
      <p className="mt-1 text-sm text-stone-700">
        Today · {todayLabel}
        {listStats.online > 0 && (
          <span className="ml-2 inline-flex items-center gap-1.5 font-semibold text-emerald-700">
            <span className="live-dot" aria-hidden="true" /> {listStats.online} POS online
          </span>
        )}
      </p>
    </div>
    <div className="ml-auto flex flex-wrap items-center gap-2">
      <button
        onClick={() => setTab('clients')}
        className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-500"
      >
        <Icon name="plus" size={16} /> Add New Client
      </button>
    </div>
  </div>

  {/* Money row — total revenue + this-month hero (emerald, like the
      Inventory video's green accents) */}
  <div className="grid gap-3 sm:grid-cols-2">
    <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-stone-700">Total revenue</p>
          <p className="mt-1 text-3xl font-extrabold text-stone-900 tnum">
            {totals.total_revenue == null ? '…' : <CountUp value={totals.total_revenue} prefix="Rs " decimals={2} />}
          </p>
          <p className="mt-1 text-xs font-semibold text-stone-700">
            {totals.total_orders == null ? 'All time · paid orders' : `${totals.total_orders.toLocaleString('en-US')} orders · all time`}
          </p>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
          <Icon name="money" size={20} />
        </span>
      </div>
      {revenueSeries.length >= 2 ? (
        <div className="mt-3">
          <Sparkline values={revenueSeries} />
          <p className="mt-1 text-xs text-stone-700">Monthly revenue · last 6 months</p>
        </div>
      ) : (
        <div className="mt-3">
          <AreaChart months={revenueMonths} />
        </div>
      )}
      <button onClick={() => setTab('reports')} className="mt-3 text-xs font-bold text-emerald-700 hover:underline">
        View reports →
      </button>
    </section>

    <section className="overflow-hidden rounded-3xl bg-emerald-600 p-5 text-white shadow-md shadow-emerald-600/20">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-100">This month</p>
          <p className="mt-1 text-3xl font-extrabold tnum">
            {totals.revenue_this_month == null ? '…' : <CountUp value={totals.revenue_this_month} prefix="Rs " decimals={2} />}
          </p>
          <p className="mt-1 text-sm text-emerald-100">Revenue · all clients</p>
        </div>
        <span className="flex flex-col items-end gap-2">
          <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">LIVE</span>
          <DeltaPill delta={revenueDelta} dark />
        </span>
      </div>
      {revenueSeries.length >= 2 && (
        <div className="mt-3">
          <Sparkline values={revenueSeries} className="text-white/80" />
        </div>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-white/10 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-100">
            <Icon name="receipt" size={14} /> Total orders
          </p>
          <p className="mt-0.5 text-xl font-extrabold tnum">
            {totals.total_orders == null ? '…' : <CountUp value={totals.total_orders} />}
          </p>
        </div>
        <div className="rounded-2xl bg-white/10 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-100">
            <Icon name="userPlus" size={14} /> New clients · 30d
          </p>
          <p className="mt-0.5 text-xl font-extrabold tnum">
            {totals.new_clients_30d == null ? '…' : <CountUp value={totals.new_clients_30d} />}
          </p>
        </div>
      </div>
    </section>
  </div>

  {/* Client stat cards — icon chip, count-up, real sub-line, share bar
      (Pulso's horizontal bars, value-proportional to all clients) */}
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
    {clientCards.map((s) => (
      <div key={s.label} className="rounded-3xl border border-stone-200/80 bg-white p-4 shadow-sm transition hover:shadow-md">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-stone-700">{s.label}</p>
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${s.chip}`}>
            <Icon name={s.icon} size={18} />
          </span>
        </div>
        <p className="mt-1 flex items-center gap-2 text-3xl font-extrabold text-emerald-700">
          {initialLoading ? <span className="tnum">…</span> : <CountUp value={s.value} />}
          {s.live && <span className="live-dot" aria-label="Live" />}
        </p>
        <p className="mt-1 text-xs font-semibold text-stone-700">{s.sub}</p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-stone-100" role="img" aria-label={`${s.label}: ${s.bar}% of all clients`}>
          <div className={`anim-bar-grow-x h-full rounded-full ${s.barColor}`} style={{ width: `${Math.max(s.bar, s.value > 0 ? 4 : 0)}%` }} />
        </div>
      </div>
    ))}
  </div>

  {statsError && (
    <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      {statsTimedOut
        ? 'Stats timed out — check your connection and press Refresh. Client list and controls below still work.'
        : 'Charts need migration 005 run live in Supabase — client list and controls below still work.'}{' '}
      ({statsError})
    </p>
  )}

  {/* Main grid — revenue chart (wide) + revenue-by-business donut */}
  <div className="grid gap-4 lg:grid-cols-3">
    <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm lg:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold">
            <Icon name="chart" size={18} className="text-emerald-700" /> Revenue
          </h2>
          <p className="text-xs text-stone-700">Last 6 months · real sales</p>
        </div>
        <div className="ml-auto flex rounded-full bg-stone-100 p-1">
          {[
            { key: 'revenue', label: 'Revenue' },
            { key: 'orders', label: 'Orders' },
          ].map((m) => (
            <button
              key={m.key}
              onClick={() => setChartMode(m.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                chartMode === m.key ? 'bg-emerald-600 text-white shadow-sm' : 'text-stone-700 hover:text-stone-800'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      {revenueMonths.length === 0 ? (
        <p className="mt-4 text-sm text-stone-700">
          {stats === null
            ? statsTimedOut
              ? 'Stats timed out — check your connection and press Refresh.'
              : 'No revenue data yet — charts appear after migration 005 runs live.'
            : 'No revenue data yet.'}
        </p>
      ) : (
        <>
          <div className="mt-4">
            <BarChart months={revenueMonths} mode={chartMode} />
          </div>
          <p className="mt-3 border-t border-stone-100 pt-3 text-xs font-semibold text-stone-700">
            6-month total · <span className="font-bold text-emerald-700 tnum">{fmtRs(sixMonthRevenue)}</span>
            {' '}· <span className="tnum">{sixMonthOrders.toLocaleString('en-US')}</span> orders
          </p>
        </>
      )}
    </section>

    <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-extrabold">
        <Icon name="store" size={18} className="text-emerald-700" /> Revenue by business
      </h2>
      <p className="text-xs text-stone-700">Share of all-time revenue · tap a row to open the client</p>
      {stats === null ? (
        <p className="mt-4 text-sm text-stone-700">{statsLoading ? 'Loading…' : 'Stats unavailable — see the note above.'}</p>
      ) : revenueTotal <= 0 ? (
        <p className="mt-4 text-sm text-stone-700">No revenue yet.</p>
      ) : (
        <>
          <div className="mt-4">
            <DonutChart segments={donutSegments} />
          </div>
          <ul className="mt-4 space-y-2">
            {donutSegments.map((seg) => {
              const id = seg.label.startsWith('Other clients') ? null : findClientId(seg.label)
              const pct = revenueTotal > 0 ? Math.round((seg.value / revenueTotal) * 100) : 0
              const row = (
                <>
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: seg.color }} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{seg.label}</span>
                  <span className="text-xs font-bold text-stone-700 tnum">{pct}%</span>
                  <span className="w-20 text-right text-sm font-extrabold text-stone-900 tnum">{fmtRs(seg.value)}</span>
                </>
              )
              return (
                <li key={seg.label}>
                  {id ? (
                    <button onClick={() => openClient(id)} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-stone-100" title={`Open ${seg.label}`}>
                      {row}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 px-2 py-1.5">{row}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  </div>

  {/* Second grid — recent payments, top businesses, trials ending soon */}
  <div className="grid gap-4 lg:grid-cols-3">
    <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold">
            <Icon name="wallet" size={18} className="text-emerald-700" /> Recent payments
          </h2>
          <p className="text-xs text-stone-700">Latest paid orders · all clients</p>
        </div>
        <button onClick={() => setTab('reports')} className="text-xs font-bold text-emerald-700 hover:underline">Reports →</button>
      </div>
      {stats === null ? (
        <p className="mt-4 text-sm text-stone-700">
          {statsLoading ? 'Loading…' : 'Stats unavailable — see the note above.'}
        </p>
      ) : recentPayments.length === 0 ? (
        <p className="mt-4 text-sm text-stone-700">No payments recorded yet.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {recentPayments.slice(0, 5).map((p, i) => (
            <li key={`${p.created_at}-${i}`} className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-extrabold text-emerald-700">
                {initials(p.business_name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{p.business_name}</p>
                <p className="text-xs text-stone-700">
                  Order #{p.order_no} · {fmtDateTime(p.created_at)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-extrabold text-emerald-700 tnum">{fmtRs(p.amount)}</p>
                <span className="mt-0.5 inline-block rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-bold text-stone-700">{p.method}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>

    <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold">
            <Icon name="trend" size={18} className="text-emerald-700" /> Top businesses
          </h2>
          <p className="text-xs text-stone-700">By revenue · paid orders</p>
        </div>
        <button onClick={() => setTab('clients')} className="text-xs font-bold text-emerald-700 hover:underline">Clients →</button>
      </div>
      {revenueByBusiness.length === 0 || topTotal <= 0 ? (
        <p className="mt-4 text-sm text-stone-700">No revenue yet.</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {revenueByBusiness.filter((b) => Number(b.total) > 0).slice(0, 5).map((b, i) => {
            const id = findClientId(b.business_name)
            const pct = topTotal > 0 ? Math.round(((Number(b.total) || 0) / topTotal) * 100) : 0
            const inner = (
              <>
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-xs font-extrabold text-stone-600">
                    {initials(b.business_name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{b.business_name}</p>
                    <p className="text-xs text-stone-700">
                      {modeLabel(b.mode)} · {b.orders} orders
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-extrabold tnum">{fmtRs(b.total)}</p>
                    <PresenceBadge lastSeenAt={b.last_seen_at} nowMs={nowMs} />
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-100" role="img" aria-label={`${b.business_name}: ${pct}% of the top business`}>
                  <div className={`anim-bar-grow-x h-full rounded-full ${i === 0 ? 'bg-emerald-600' : 'bg-emerald-600/50'}`} style={{ width: `${Math.max(pct, 4)}%` }} />
                </div>
              </>
            )
            return (
              <li key={b.business_name}>
                {id ? (
                  <button onClick={() => openClient(id)} className="block w-full rounded-2xl p-1 text-left transition hover:bg-stone-50" title={`Open ${b.business_name}`}>
                    {inner}
                  </button>
                ) : (
                  <div className="p-1">{inner}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>

    <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold">
            <Icon name="clock" size={18} className="text-amber-700" /> Trials ending soon
          </h2>
          <p className="text-xs text-stone-700">Next 14 days — follow up before they freeze</p>
        </div>
        <button onClick={() => setTab('clients')} className="text-xs font-bold text-emerald-700 hover:underline">Clients →</button>
      </div>
      {trialEnding.length === 0 ? (
        <p className="mt-4 text-sm text-stone-700">No trials ending in the next 14 days.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {trialEnding.map((t) => {
            const left = daysLeft(t.trial_ends_at)
            const id = businesses.find((b) => b.slug === t.slug)?.id || null
            const inner = (
              <>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-extrabold text-amber-700">
                  {initials(t.business_name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{t.business_name}</p>
                  <p className="text-xs text-stone-700">Trial ends {fmtDate(t.trial_ends_at)}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 tnum">
                    {left == null ? '—' : left <= 0 ? 'Ends today' : `Ends in ${left}d`}
                  </span>
                  <PresenceBadge lastSeenAt={t.last_seen_at} nowMs={nowMs} />
                </div>
              </>
            )
            return (
              <li key={t.slug}>
                {id ? (
                  <button onClick={() => openClient(id)} className="flex w-full items-center gap-3 rounded-2xl p-1 text-left transition hover:bg-stone-50" title={`Open ${t.business_name}`}>
                    {inner}
                  </button>
                ) : (
                  <div className="flex items-center gap-3 p-1">{inner}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  </div>

  {/* Footer links — the old "View clients / View activity" buttons, kept
      as plain navigation (no dead buttons). */}
  <div className="flex flex-wrap gap-4 pb-2">
    <button onClick={() => setTab('clients')} className="text-sm font-bold text-emerald-700 hover:underline">View all clients →</button>
    <button onClick={() => setTab('activity')} className="text-sm font-bold text-emerald-700 hover:underline">View all activity →</button>
  </div>
</div>
  )
}
