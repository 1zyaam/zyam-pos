// Admin activity tab — split out of Admin.jsx (2026-12-02, multi-page
// split). Receives everything it needs in one ctx object from Admin.jsx.
import { fmtDateTime } from './shared'

export default function ActivityTab({ ctx }) {
  const { detail, allActivity, allActivityLoading, allActivityError, toggleAllActivity } = ctx
  return (
<div className="animate-fade-up space-y-5">
  <div className="flex flex-wrap items-center gap-3">
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Activity</h1>
      <p className="mt-0.5 text-sm text-stone-500">Every admin action across all clients · newest first</p>
    </div>
    <button
      onClick={toggleAllActivity}
      disabled={allActivityLoading}
      className="ml-auto rounded-full bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-500 disabled:opacity-50"
    >
      {allActivityLoading ? 'Loading…' : 'Refresh'}
    </button>
  </div>
  <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
    {allActivityError && <p className="text-sm text-rose-700">{allActivityError}</p>}
    {!allActivityError && allActivity.length === 0 && !allActivityLoading && (
      <p className="text-sm text-stone-500">No activity recorded yet. Actions you take (freeze, subscription, toggles, password/PIN set, login-as-client) appear here.</p>
    )}
    <ul className="space-y-2">
      {allActivity.map((a) => (
        <li key={a.id} className="rounded-2xl bg-stone-100 px-4 py-3 text-sm">
          <p className="font-semibold">{a.business_name || '—'} <span className="font-normal text-stone-500">· {a.action}</span></p>
          {a.detail && <p className="mt-0.5 text-stone-600">{typeof a.detail === 'string' ? a.detail : JSON.stringify(a.detail)}</p>}
          <p className="mt-0.5 text-xs text-stone-500">{fmtDateTime(a.created_at)}</p>
        </li>
      ))}
    </ul>
  </section>
</div>
  )
}
