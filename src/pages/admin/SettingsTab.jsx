// Admin settings tab — split out of Admin.jsx (2026-12-02, multi-page
// split). Receives everything it needs in one ctx object from Admin.jsx.

export default function SettingsTab({ ctx }) {
  const { stats, detail, logout, statsTimedOut } = ctx
  return (
<div className="animate-fade-up space-y-5">
  <div>
    <h1 className="font-display text-3xl font-extrabold tracking-tight">Settings</h1>
    <p className="mt-0.5 text-sm text-stone-500">Master admin account &amp; panel status</p>
  </div>

  <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
    <h2 className="text-base font-extrabold">Admin account</h2>
    <dl className="mt-3 space-y-2 text-sm">
      <div className="flex justify-between gap-2"><dt className="text-stone-500">Username</dt><dd className="font-semibold">admin</dd></div>
      <div className="flex justify-between gap-2"><dt className="text-stone-500">Role</dt><dd className="font-semibold">Master Admin — Zyam Tech Agency only</dd></div>
      <div className="flex justify-between gap-2"><dt className="text-stone-500">Session</dt><dd className="font-semibold">Token-based · expires automatically</dd></div>
    </dl>
    <button
      onClick={logout}
      className="mt-4 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700"
    >
      Log out
    </button>
  </section>

  <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
    <h2 className="text-base font-extrabold">Client password &amp; login-as-client</h2>
    {stats === null ? (
      <p className="mt-3 text-sm text-stone-600">
        {statsTimedOut
          ? 'Status unknown — stats timed out. Check your connection and press Refresh; until stats load, setting a client password or logging in as a client may still work, but errors will show.'
          : 'Status unknown — run migration 005 live in Supabase to check. Until then, setting a client password or logging in as a client will show an error.'}
      </p>
    ) : stats.auth_admin_configured ? (
      <p className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
        Ready — the service key is configured. You can set any client&apos;s password or PIN
        and log in as any client from their detail panel.
      </p>
    ) : (
      <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Not set up yet — the service-role key must be stored in Supabase Vault once
        (SQL Editor, never in the repo):{' '}
        <code className="rounded bg-white px-2 py-0.5 font-mono text-xs">select vault.create_secret('&lt;SERVICE_ROLE_KEY&gt;', 'supabase_service_role_key');</code>
        {' '}Until then, password-set and login-as-client show an error; everything else works.
      </p>
    )}
    <p className="mt-3 text-sm text-stone-500">
      Security: existing client passwords and PINs are bcrypt hashes — nobody can display
      them, not even this panel. Setting a new one shows it once. Freeze never deletes data.
    </p>
  </section>

  <section className="rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm">
    <h2 className="text-base font-extrabold">Live presence</h2>
    <p className="mt-3 text-sm text-stone-600">
      Every open POS sends a tiny heartbeat every 60 seconds. A client shows{' '}
      <span className="font-semibold text-emerald-700">Online</span> when seen within the
      last 2 minutes, otherwise <span className="font-semibold text-stone-600">Offline</span> with
      the last-seen time. Presence is never guessed from stale data — when a POS closes,
      it flips to Offline within about 2 minutes. This panel refreshes itself every 60 seconds.
    </p>
  </section>
</div>
  )
}
