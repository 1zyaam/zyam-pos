// Admin dashboard tab — split out of Admin.jsx (2026-12-02, multi-page
// split). Receives everything it needs in one ctx object from Admin.jsx.
import { fmtDate, fmtDateTime, fmtRs, initials, modeLabel } from './shared'
import { AreaChart, BarChart, CountUp, PresenceBadge } from './widgets'

export default function DashboardTab({ ctx }) {
  const { businesses, stats, statsError, statsLoading, chartMode, setChartMode, nowMs, setTab, openActivityTab, listStats, totals, initialLoading, statsTimedOut, revenueMonths, recentPayments, trialEnding, revenueByBusiness, todayLabel } = ctx
  return (
<div className="animate-fade-up space-y-5">
  {/* Welcome row */}
  <div className="flex flex-wrap items-center gap-3">
    <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Welcome Back, Zyam</h1>
    <div className="ml-auto flex flex-wrap items-center gap-2">
      <span className="rounded-full border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-600 shadow-sm">
        Today · {todayLabel}
      </span>
      <button
        onClick={() => setTab('clients')}
        className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-500"
      >
        + Add New Client
      </button>
    </div>
  </div>

  {/* Stat cards */}
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
    {[
      { label: 'Total clients', value: totals.total_clients },
      { label: 'Trial', value: totals.trial },
      { label: 'Active', value: totals.active },
      { label: 'Frozen / Suspended', value: totals.frozen },
      { label: 'Online now', value: totals.online_now, online: true },
    ].map((s) => (
      <div key={s.label} className="rounded-3xl border border-stone-200/80 bg-white p-4 shadow-sm transition hover:shadow-md">
        <p className="text-xs font-bold uppercase tracking-wider text-stone-500">{s.label}</p>
        <p className="mt-1 text-3xl font-extrabold text-emerald-700">
          {initialLoading ? <span className="tnum">…</span> : <CountUp value={s.value} />}
        </p>
        {s.online && (
          <p className="mt-1 text-xs font-semibold text-stone-500">
            {listStats.online} of {listStats.total} POS open right now
          </p>
        )}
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

  {/* Three-column Quixotic grid */}
  <div className="grid gap-4 lg:grid-cols-3">
    {/* Column 1 — green this-month card + recent payments */}
    <div className="space-y-4">
      <section className="overflow-hidden rounded-3xl bg-emerald-600 p-5 text-white shadow-md shadow-emerald-600/20">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-100">This month</p>
            <p className="mt-1 text-3xl font-extrabold tnum">{totals.revenue_this_month == null ? '…' : fmtRs(totals.revenue_this_month)}</p>
            <p className="mt-1 text-sm text-emerald-100">Revenue · all clients</p>
          </div>
          <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">LIVE</span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="text-xs font-semibold text-emerald-100">Total orders</p>
            <p className="mt-0.5 text-xl font-extrabold tnum">
              {totals.total_orders == null ? '…' : <CountUp value={totals.total_orders} />}
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="text-xs font-semibold text-emerald-100">New clients · 30d</p>
            <p className="mt-0.5 text-xl font-extrabold tnum">
              {totals.new_clients_30d == null ? '…' : <CountUp value={totals.new_clients_30d} />}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold">Recent payments</h2>
            <p className="text-xs text-stone-500">Latest paid orders · all clients</p>
          </div>
          <button onClick={() => setTab('reports')} className="text-xs font-bold text-emerald-700 hover:underline">Reports →</button>
        </div>
        {stats === null ? (
          <p className="mt-4 text-sm text-stone-500">
            {statsLoading ? 'Loading…' : 'Stats unavailable — see the note above.'}
          </p>
        ) : recentPayments.length === 0 ? (
          <p className="mt-4 text-sm text-stone-500">No payments recorded yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {recentPayments.slice(0, 5).map((p, i) => (
              <li key={`${p.created_at}-${i}`} className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-extrabold text-emerald-700">
                  {initials(p.business_name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{p.business_name}</p>
                  <p className="text-xs text-stone-500">
                    Order #{p.order_no} · {p.method} · {fmtDateTime(p.created_at)}
                  </p>
                </div>
                <p className="text-sm font-extrabold text-emerald-700 tnum">{fmtRs(p.amount)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>

    {/* Column 2 — revenue bar chart + trials ending */}
    <div className="space-y-4">
      <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <h2 className="text-base font-extrabold">Revenue</h2>
            <p className="text-xs text-stone-500">Last 6 months · real sales</p>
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
                  chartMode === m.key ? 'bg-emerald-600 text-white shadow-sm' : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {revenueMonths.length === 0 ? (
          <p className="mt-4 text-sm text-stone-500">
            {stats === null
              ? statsTimedOut
                ? 'Stats timed out — check your connection and press Refresh.'
                : 'No revenue data yet — charts appear after migration 005 runs live.'
              : 'No revenue data yet.'}
          </p>
        ) : (
          <div className="mt-4">
            <BarChart months={revenueMonths} mode={chartMode} />
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
        <h2 className="text-base font-extrabold">Trials ending soon</h2>
        <p className="text-xs text-stone-500">Next 14 days — follow up before they freeze</p>
        {trialEnding.length === 0 ? (
          <p className="mt-4 text-sm text-stone-500">No trials ending in the next 14 days.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {trialEnding.map((t) => (
              <li key={t.slug} className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-extrabold text-amber-700">
                  {initials(t.business_name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{t.business_name}</p>
                  <p className="text-xs text-stone-500">Trial ends {fmtDate(t.trial_ends_at)}</p>
                </div>
                <PresenceBadge lastSeenAt={t.last_seen_at} nowMs={nowMs} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>

    {/* Column 3 — total revenue area chart + totals + top businesses */}
    <div className="space-y-4">
      <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold">Total revenue</h2>
            <p className="text-xs text-stone-500">All time · paid orders</p>
          </div>
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">All clients</span>
        </div>
        <p className="mt-2 text-3xl font-extrabold text-stone-900 tnum">
          {totals.total_revenue == null ? '…' : <CountUp value={totals.total_revenue} prefix="Rs " decimals={2} />}
        </p>
        {revenueMonths.length > 0 && (
          <div className="mt-3">
            <AreaChart months={revenueMonths} />
          </div>
        )}
        <div className="mt-4 flex gap-2">
          <button
            onClick={() => setTab('clients')}
            className="flex-1 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-500"
          >
            View clients
          </button>
          <button
            onClick={openActivityTab}
            className="flex-1 rounded-full border border-stone-300 bg-white px-4 py-2.5 text-sm font-bold text-stone-700 transition hover:bg-stone-50"
          >
            View activity
          </button>
        </div>
      </section>

      <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
        <h2 className="text-base font-extrabold">Top businesses</h2>
        <p className="text-xs text-stone-500">By revenue · paid orders</p>
        {revenueByBusiness.length === 0 ? (
          <p className="mt-4 text-sm text-stone-500">No revenue yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {revenueByBusiness.slice(0, 5).map((b) => (
              <li key={b.business_name} className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-xs font-extrabold text-stone-600">
                  {initials(b.business_name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{b.business_name}</p>
                  <p className="text-xs text-stone-500">
                    {modeLabel(b.mode)} · {b.orders} orders
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-extrabold tnum">{fmtRs(b.total)}</p>
                  <PresenceBadge lastSeenAt={b.last_seen_at} nowMs={nowMs} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  </div>
</div>
  )
}
