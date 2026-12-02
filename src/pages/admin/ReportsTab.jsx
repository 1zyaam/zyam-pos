// Admin reports tab — split out of Admin.jsx (2026-12-02, multi-page
// split). Receives everything it needs in one ctx object from Admin.jsx.
import { fmtRs, modeLabel } from './shared'
import { BarChart, CountUp, PresenceBadge } from './widgets'

export default function ReportsTab({ ctx }) {
  const { stats, statsError, nowMs, totals, statsTimedOut, revenueMonths, methodBreakdown, revenueByBusiness } = ctx
  return (
<div className="animate-fade-up space-y-5">
  <div>
    <h1 className="font-display text-3xl font-extrabold tracking-tight">Reports</h1>
    <p className="mt-0.5 text-sm text-stone-500">Revenue across all clients · real sales data</p>
  </div>
  {!stats ? (
    <p className="rounded-3xl border border-amber-200 bg-amber-50 px-4 py-6 text-sm text-amber-800 shadow-sm">
      {statsTimedOut
        ? 'Reports timed out — check your connection and press Refresh.'
        : 'Reports need migration 005 run live in Supabase.'}{' '}
      ({statsError || 'Stats unavailable.'})
    </p>
  ) : (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-stone-400">Total revenue</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 tnum">{totals.total_revenue == null ? '…' : fmtRs(totals.total_revenue)}</p>
          <p className="mt-1 text-xs text-stone-400">All time · paid orders</p>
        </div>
        <div className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-stone-400">This month</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 tnum">{totals.revenue_this_month == null ? '…' : fmtRs(totals.revenue_this_month)}</p>
          <p className="mt-1 text-xs text-stone-400">{new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</p>
        </div>
        <div className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-stone-400">Total orders</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 tnum">
            {totals.total_orders == null ? '…' : <CountUp value={totals.total_orders} />}
          </p>
          <p className="mt-1 text-xs text-stone-400">All clients combined</p>
        </div>
        <div className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-stone-400">Online now</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 tnum">
            <CountUp value={totals.online_now} />
          </p>
          <p className="mt-1 text-xs text-stone-400">POS open in the last 2 minutes</p>
        </div>
      </div>

      <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
        <h2 className="text-base font-extrabold">Payment methods</h2>
        <p className="text-xs text-stone-400">Totals across all clients</p>
        {methodBreakdown.length === 0 ? (
          <p className="mt-4 text-sm text-stone-500">No payments recorded yet.</p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {methodBreakdown.map((m) => (
              <span key={m.method} className="rounded-full bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-800 ring-1 ring-emerald-100">
                {m.method} · <span className="tnum">{fmtRs(m.total)}</span>
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
        <h2 className="text-base font-extrabold">Revenue by business</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-xs uppercase tracking-wider text-stone-500">
                <th className="py-2 pr-3 font-bold">Business</th>
                <th className="py-2 pr-3 font-bold">Presence</th>
                <th className="py-2 pr-3 font-bold">Mode</th>
                <th className="py-2 pr-3 text-right font-bold">Orders</th>
                <th className="py-2 text-right font-bold">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {revenueByBusiness.map((b) => (
                <tr key={b.business_name} className="border-b border-stone-100 last:border-0">
                  <td className="py-2.5 pr-3 font-bold">{b.business_name}</td>
                  <td className="py-2.5 pr-3"><PresenceBadge lastSeenAt={b.last_seen_at} nowMs={nowMs} /></td>
                  <td className="py-2.5 pr-3 text-stone-600">{modeLabel(b.mode)}</td>
                  <td className="py-2.5 pr-3 text-right tnum">{b.orders}</td>
                  <td className="py-2.5 text-right font-extrabold text-emerald-700 tnum">{fmtRs(b.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
        <h2 className="text-base font-extrabold">Monthly revenue</h2>
        <div className="mt-4">
          <BarChart months={revenueMonths} mode="revenue" />
        </div>
        <ul className="mt-4 space-y-2">
          {revenueMonths.map((m) => (
            <li key={m.label} className="flex justify-between gap-2 rounded-2xl bg-stone-100 px-4 py-2.5 text-sm">
              <span className="font-semibold">{m.label}</span>
              <span className="text-stone-600">
                <span className="tnum">{m.orders}</span> orders · <span className="font-bold text-emerald-700 tnum">{fmtRs(m.revenue)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )}
</div>
  )
}
