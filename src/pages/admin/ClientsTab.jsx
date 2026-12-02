// Admin clients tab — split out of Admin.jsx (2026-12-02, multi-page
// split). Receives everything it needs in one ctx object from Admin.jsx.
import { flagLabel, fmtDate, fmtDateTime, initials, modeLabel, relTime, statusBadge } from './shared'
import { PresenceBadge } from './widgets'
import { FEATURE_FLAGS } from '../../lib/modes'

export default function ClientsTab({ ctx }) {
  const { businesses, listLoading, search, setSearch, selectedId, setSelectedId, detail, setDetail, detailLoading, detailError, setDetailError, busy, setActionMsg, subEndsAt, setSubEndsAt, subStatus, setSubStatus, resetMsg, setResetMsg, newPassword, setNewPassword, newPin, setNewPin, shownPassword, setShownPassword, shownPin, setShownPin, credMsg, setCredMsg, showAllActivity, setShowAllActivity, allActivity, allActivityLoading, allActivityError, nowMs, tab, openClient, handleAccess, handleSubscription, handleToggle, handleResetPassword, handleSetPassword, handleSetPin, handleLoginAsClient, toggleAllActivity, listStats, filtered, selected, features, counts, recentActivity, accessButtons } = ctx
  return (
<div className="animate-fade-up space-y-5">
  <div className="flex flex-wrap items-center gap-3">
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Clients</h1>
      <p className="mt-0.5 text-sm text-stone-500">
        {listStats.online} online now · {businesses.length} total · tap a client for full access
      </p>
    </div>
    <button
      onClick={() => window.open(`${window.location.origin}/#/signup`, '_blank', 'noopener')}
      className="ml-auto rounded-full bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-500"
    >
      + Add New Client
    </button>
  </div>

  <div>
    <input
      value={search}
      onChange={(e) => setSearch(e.target.value)}
      placeholder="Search by business name, slug or owner email…"
      className="w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition placeholder:text-stone-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
    />
  </div>

  {listLoading && <p className="text-sm text-stone-500">Loading clients…</p>}
  {!listLoading && filtered.length === 0 && (
    <p className="rounded-3xl border border-stone-200 bg-white px-4 py-6 text-center text-sm text-stone-500 shadow-sm">
      {businesses.length === 0 ? 'No clients yet.' : 'No clients match that search.'}
    </p>
  )}

  {/* Desktop table */}
  {!listLoading && filtered.length > 0 && (
    <div className="hidden overflow-hidden rounded-3xl border border-stone-200/80 bg-white shadow-sm md:block">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wider text-stone-500">
            <th className="px-4 py-3 font-bold">Business</th>
            <th className="px-4 py-3 font-bold">Presence</th>
            <th className="px-4 py-3 font-bold">Mode</th>
            <th className="px-4 py-3 font-bold">Owner email</th>
            <th className="px-4 py-3 font-bold">Status</th>
            <th className="px-4 py-3 font-bold">Trial ends</th>
            <th className="px-4 py-3 font-bold">Subscription ends</th>
            <th className="px-4 py-3 text-right font-bold">Orders</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((b) => (
            <tr
              key={b.id}
              onClick={() => openClient(b.id)}
              className={`cursor-pointer border-b border-stone-100 transition last:border-0 hover:bg-emerald-50/60 ${
                selectedId === b.id ? 'bg-emerald-50/80' : ''
              }`}
            >
              <td className="px-4 py-3">
                <p className="font-bold text-stone-900">{b.name}</p>
                <p className="text-xs text-stone-500">{b.slug}</p>
              </td>
              <td className="px-4 py-3">
                <PresenceBadge lastSeenAt={b.last_seen_at} nowMs={nowMs} />
              </td>
              <td className="px-4 py-3 text-stone-600">{modeLabel(b.mode)}</td>
              <td className="px-4 py-3 text-stone-600">{b.email || '—'}</td>
              <td className="px-4 py-3">
                <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold capitalize ring-1 ${statusBadge(b.status)}`}>{b.status}</span>
              </td>
              <td className="px-4 py-3 text-stone-600">{fmtDate(b.trial_ends_at)}</td>
              <td className="px-4 py-3 text-stone-600">{fmtDate(b.subscription_ends_at)}</td>
              <td className="px-4 py-3 text-right font-bold">{b.orders_count ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )}

  {/* Mobile cards */}
  {!listLoading && filtered.length > 0 && (
    <div className="space-y-3 md:hidden">
      {filtered.map((b) => (
        <button
          key={b.id}
          onClick={() => openClient(b.id)}
          className="w-full rounded-3xl border border-stone-200/80 bg-white p-4 text-left shadow-sm transition active:bg-emerald-50/60"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-bold text-stone-900">{b.name}</p>
              <p className="text-xs text-stone-500">{b.slug} · {modeLabel(b.mode)}</p>
            </div>
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold capitalize ring-1 ${statusBadge(b.status)}`}>{b.status}</span>
          </div>
          <div className="mt-3">
            <PresenceBadge lastSeenAt={b.last_seen_at} nowMs={nowMs} />
          </div>
          <p className="mt-2 text-sm text-stone-600">{b.email || '—'}</p>
          <p className="mt-1 text-xs text-stone-500">
            Trial ends {fmtDate(b.trial_ends_at)} · Subscription ends {fmtDate(b.subscription_ends_at)} · Orders {b.orders_count ?? 0}
          </p>
        </button>
      ))}
    </div>
  )}

  {/* ---------- Client detail — every control on one panel ---------- */}
  {selectedId && (
    <div className="animate-fade-up">
      <button
        onClick={() => { setSelectedId(null); setDetail(null); setDetailError(''); setActionMsg(''); setResetMsg(''); setCredMsg(''); setShownPassword(null); setShownPin(null); setShowAllActivity(false) }}
        className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 shadow-sm transition hover:bg-stone-50"
      >
        ← Back to all clients
      </button>

      {detailLoading && <p className="mt-6 text-sm text-stone-500">Loading client details…</p>}
      {detailError && (
        <div className="mt-6 rounded-3xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 shadow-sm">
          <p>{detailError}</p>
          <button onClick={() => openClient(selectedId)} className="mt-2 font-semibold underline">Try again</button>
        </div>
      )}

      {/* Detail sections render only when the detail RPC
          actually returned — the list row has no settings, so
          the old fallback rendered all 18 toggles OFF and dead
          when the detail call failed. On failure only the error
          banner + Retry above shows. */}
      {detail?.business && !detailLoading && (
        <div className="mt-4 space-y-4">
          {/* Business info + counts */}
          <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-base font-extrabold text-white">
                {initials(selected.name)}
              </span>
              <div>
                <h2 className="text-xl font-extrabold">{selected.name}</h2>
                <p className="mt-0.5 text-sm text-stone-500">{selected.slug} · {modeLabel(selected.mode)}</p>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <PresenceBadge lastSeenAt={selected.last_seen_at} nowMs={nowMs} />
                <span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ring-1 ${statusBadge(selected.status)}`}>{selected.status}</span>
                {selected.is_demo && (
                  <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-700 ring-1 ring-stone-200">Demo business</span>
                )}
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div className="flex justify-between gap-2"><dt className="text-stone-500">Owner email (username)</dt><dd className="font-semibold">{selected.email || '—'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-stone-500">Phone</dt><dd className="font-semibold">{selected.phone || '—'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-stone-500">WhatsApp</dt><dd className="font-semibold">{selected.whatsapp || '—'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-stone-500">Address</dt><dd className="text-right font-semibold">{selected.address || '—'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-stone-500">Trial ends</dt><dd className="font-semibold">{fmtDate(selected.trial_ends_at)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-stone-500">Subscription ends</dt><dd className="font-semibold">{fmtDate(selected.subscription_ends_at)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-stone-500">Last seen (POS open)</dt><dd className="font-semibold">{selected.last_seen_at ? `${relTime(selected.last_seen_at, nowMs)} · ${fmtDateTime(selected.last_seen_at)}` : 'Never'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-stone-500">Created</dt><dd className="font-semibold">{fmtDate(selected.created_at)}</dd></div>
            </dl>
            <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-5">
              {[
                { label: 'Orders', value: counts.orders ?? selected.orders_count ?? 0 },
                { label: 'Products', value: counts.products ?? selected.products_count ?? 0 },
                { label: 'Customers', value: counts.customers ?? selected.customers_count ?? 0 },
                { label: 'Staff', value: counts.staff ?? selected.staff_count ?? 0 },
                { label: 'Students', value: counts.students ?? 0 },
              ].map((c) => (
                <div key={c.label} className="rounded-2xl bg-stone-100 px-3 py-3 text-center">
                  <p className="text-xl font-extrabold text-emerald-700 tnum">{c.value}</p>
                  <p className="text-xs font-semibold text-stone-500">{c.label}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Access / status */}
          <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <h3 className="text-base font-extrabold">Access control</h3>
            <p className="mt-1 text-sm text-stone-500">
              Freeze only changes the status — it never deletes any data. A frozen client keeps
              everything and continues from the same place after payment and unfreeze.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {accessButtons.map((btn) => (
                <button
                  key={btn.label}
                  onClick={() => handleAccess(btn.status, btn.label)}
                  disabled={busy !== ''}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${
                    btn.status === 'frozen' || btn.status === 'suspended'
                      ? 'bg-rose-600 text-white hover:bg-rose-500'
                      : 'bg-emerald-600 text-white hover:bg-emerald-500'
                  }`}
                >
                  {busy === `access:${btn.status}` ? 'Saving…' : btn.label}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-stone-500">Current status: <span className="font-semibold capitalize text-stone-600">{selected.status}</span> · Unfreeze works the same as Activate.</p>
          </section>

          {/* Subscription */}
          <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <h3 className="text-base font-extrabold">Subscription</h3>
            <p className="mt-1 text-sm text-stone-500">Set when this client&apos;s paid subscription ends. Leave the status empty to keep it unchanged.</p>
            <form onSubmit={handleSubscription} className="mt-4 flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-stone-500">Subscription ends</span>
                <input
                  type="date"
                  value={subEndsAt}
                  onChange={(e) => setSubEndsAt(e.target.value)}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-stone-500">Status (optional)</span>
                <select
                  value={subStatus}
                  onChange={(e) => setSubStatus(e.target.value)}
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="">No change</option>
                  <option value="trial">Trial</option>
                  <option value="active">Active</option>
                  <option value="frozen">Frozen</option>
                  <option value="suspended">Suspended</option>
                </select>
              </label>
              <button
                type="submit"
                disabled={busy !== ''}
                className="rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                {busy === 'subscription' ? 'Saving…' : 'Save subscription'}
              </button>
            </form>
          </section>

          {/* Feature toggles */}
          <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <h3 className="text-base font-extrabold">Features for this client</h3>
            <p className="mt-1 text-sm text-stone-500">Turn modules on or off for this business only. Other clients are not affected.</p>
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {FEATURE_FLAGS.map((flag) => {
                const on = Boolean(features[flag])
                const toggling = busy === `toggle:${flag}`
                return (
                  <div key={flag} className="flex items-center justify-between gap-3 rounded-2xl bg-stone-100 px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold">{flagLabel(flag)}</p>
                      <p className="text-xs text-stone-500">{flag}</p>
                    </div>
                    <button
                      role="switch"
                      aria-checked={on}
                      aria-label={`${flagLabel(flag)} for ${selected.name}`}
                      disabled={busy !== ''}
                      onClick={() => handleToggle(flag, !on)}
                      className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${on ? 'bg-emerald-600' : 'bg-stone-300'}`}
                    >
                      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? 'left-5' : 'left-0.5'}`} />
                      <span className="sr-only">{toggling ? 'Saving…' : on ? 'On' : 'Off'}</span>
                    </button>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Credentials — username + set password + set PIN + login as client */}
          <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <h3 className="text-base font-extrabold">Client access — username, password &amp; PIN</h3>
            <p className="mt-1 text-sm text-stone-500">
              Username is the owner email: <span className="font-semibold text-stone-700">{selected.email || 'No email on file'}</span>
            </p>
            <p className="mt-1 text-sm text-stone-500">
              Passwords and PINs are stored hashed — the old values can never be shown.
              Set a new one and it is shown here once, right after saving.
            </p>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <form onSubmit={handleSetPassword} className="rounded-2xl bg-stone-100 p-4">
                <p className="text-sm font-bold">Set client password</p>
                <p className="mt-0.5 text-xs text-stone-500">Min 8 characters. The client logs in with this + their email.</p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password"
                    autoComplete="new-password"
                    className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                  <button
                    type="submit"
                    disabled={busy !== '' || newPassword.length < 8}
                    className="shrink-0 rounded-full bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:opacity-50"
                  >
                    {busy === 'set-password' ? 'Saving…' : 'Set password'}
                  </button>
                </div>
              </form>

              <form onSubmit={handleSetPin} className="rounded-2xl bg-stone-100 p-4">
                <p className="text-sm font-bold">Set client PIN</p>
                <p className="mt-0.5 text-xs text-stone-500">Exactly 6 digits. Works on the client&apos;s quick-PIN link (#/pin/{selected.slug}).</p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                    placeholder="6-digit PIN"
                    autoComplete="new-password"
                    className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                  <button
                    type="submit"
                    disabled={busy !== '' || newPin.length !== 6}
                    className="shrink-0 rounded-full bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:opacity-50"
                  >
                    {busy === 'set-pin' ? 'Saving…' : 'Set PIN'}
                  </button>
                </div>
              </form>
            </div>

            {shownPassword && (
              <div className="mt-4 animate-fade-up rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <p className="text-sm font-bold text-emerald-800">New password for {shownPassword.email} — copy it now, it will not be shown again:</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="rounded-lg bg-white px-3 py-2 font-mono text-base font-bold text-stone-900 ring-1 ring-emerald-200">{shownPassword.value}</code>
                  <button
                    onClick={() => navigator.clipboard?.writeText(shownPassword.value)}
                    className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500"
                  >
                    Copy
                  </button>
                  <button
                    onClick={() => setShownPassword(null)}
                    className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
                  >
                    Hide
                  </button>
                </div>
              </div>
            )}
            {shownPin && (
              <div className="mt-4 animate-fade-up rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <p className="text-sm font-bold text-emerald-800">New PIN for #/pin/{shownPin.slug} — copy it now, it will not be shown again:</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="rounded-lg bg-white px-3 py-2 font-mono text-base font-bold tracking-[0.3em] text-stone-900 ring-1 ring-emerald-200">{shownPin.value}</code>
                  <button
                    onClick={() => navigator.clipboard?.writeText(shownPin.value)}
                    className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500"
                  >
                    Copy
                  </button>
                  <button
                    onClick={() => setShownPin(null)}
                    className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
                  >
                    Hide
                  </button>
                </div>
              </div>
            )}
            {credMsg && <p className="mt-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">{credMsg}</p>}

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={handleLoginAsClient}
                disabled={busy !== '' || !selected.email}
                className="rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-500 disabled:opacity-50"
              >
                {busy === 'login-as-client' ? 'Opening…' : 'Login as this client →'}
              </button>
              <button
                onClick={handleResetPassword}
                disabled={busy !== '' || !selected.email}
                className="rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:opacity-50"
              >
                {busy === 'reset-password' ? 'Sending…' : 'Send password reset email'}
              </button>
            </div>
            <p className="mt-3 text-xs text-stone-500">
              Login as client opens that client&apos;s POS in a new tab (one-time link, no password needed).
              The reset email lets the client pick their own new password from the link.
            </p>
            {resetMsg && <p className="mt-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">{resetMsg}</p>}
          </section>

          {/* Activity */}
          <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-base font-extrabold">Activity</h3>
              <button
                onClick={toggleAllActivity}
                disabled={allActivityLoading}
                className="ml-auto rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-50"
              >
                {allActivityLoading ? 'Loading…' : showAllActivity ? 'Show only this client' : 'View all activity'}
              </button>
            </div>
            {showAllActivity ? (
              <>
                {allActivityError && <p className="mt-3 text-sm text-rose-700">{allActivityError}</p>}
                {!allActivityError && allActivity.length === 0 && !allActivityLoading && (
                  <p className="mt-3 text-sm text-stone-500">No activity recorded yet.</p>
                )}
                <ul className="mt-3 space-y-2">
                  {allActivity.map((a) => (
                    <li key={a.id} className="rounded-2xl bg-stone-100 px-4 py-3 text-sm">
                      <p className="font-semibold">{a.business_name || '—'} <span className="font-normal text-stone-500">· {a.action}</span></p>
                      {a.detail && <p className="mt-0.5 text-stone-600">{typeof a.detail === 'string' ? a.detail : JSON.stringify(a.detail)}</p>}
                      <p className="mt-0.5 text-xs text-stone-500">{fmtDateTime(a.created_at)}</p>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                {recentActivity.length === 0 && (
                  <p className="mt-3 text-sm text-stone-500">No recent activity for this client.</p>
                )}
                <ul className="mt-3 space-y-2">
                  {recentActivity.map((a, i) => (
                    <li key={`${a.created_at}-${i}`} className="rounded-2xl bg-stone-100 px-4 py-3 text-sm">
                      <p className="font-semibold">{a.action}</p>
                      {a.detail && <p className="mt-0.5 text-stone-600">{typeof a.detail === 'string' ? a.detail : JSON.stringify(a.detail)}</p>}
                      <p className="mt-0.5 text-xs text-stone-500">{fmtDateTime(a.created_at)}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )}
</div>
  )
}
