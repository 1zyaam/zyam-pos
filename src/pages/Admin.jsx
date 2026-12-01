import { useEffect, useMemo, useState } from 'react'
import {
  adminLogin,
  adminListBusinesses,
  adminBusinessDetail,
  adminUpdateBusinessSettings,
  adminSetSubscription,
  adminListActivity,
  adminSetBusinessAccess,
  adminResetClientPassword,
} from '../lib/api'
import { isBackendConfigured } from '../lib/supabase'
import { MODES, FEATURE_FLAGS } from '../lib/modes'

// Master admin panel (Zyam only). Hidden route #admin — there is NO admin
// button anywhere in the app. Login issues a server-verified session token;
// only the token HASH is stored (see schema.sql admin_login()).
// Logged-out state: Midnight + Lime glass login (unchanged).
// Logged-in state: Quixotic-light client-management panel (white background,
// soft-grey rounded cards, soft green accent).

const TOKEN_KEY = 'zyam_admin_token'

function modeLabel(key) {
  return MODES.find((m) => m.key === key)?.label || key || '—'
}

function fmtDate(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function fmtDateTime(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function statusBadge(status) {
  switch (status) {
    case 'trial':
      return 'bg-amber-100 text-amber-800 ring-amber-200'
    case 'active':
      return 'bg-emerald-100 text-emerald-800 ring-emerald-200'
    case 'frozen':
      return 'bg-sky-100 text-sky-800 ring-sky-200'
    case 'suspended':
      return 'bg-rose-100 text-rose-800 ring-rose-200'
    default:
      return 'bg-stone-100 text-stone-700 ring-stone-200'
  }
}

function isSessionExpired(err) {
  const msg = String(err?.message || err || '').toLowerCase()
  return msg.includes('expired') || msg.includes('invalid token') || msg.includes('session') || msg.includes('unauthor')
}

function flagLabel(flag) {
  return flag.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export default function Admin() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '')

  const [businesses, setBusinesses] = useState([])
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [search, setSearch] = useState('')

  const [selectedId, setSelectedId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')

  const [busy, setBusy] = useState('') // which action is running, e.g. 'access:freeze'
  const [actionMsg, setActionMsg] = useState('')

  const [subEndsAt, setSubEndsAt] = useState('')
  const [subStatus, setSubStatus] = useState('')
  const [resetMsg, setResetMsg] = useState('')

  const [showAllActivity, setShowAllActivity] = useState(false)
  const [allActivity, setAllActivity] = useState([])
  const [allActivityLoading, setAllActivityLoading] = useState(false)
  const [allActivityError, setAllActivityError] = useState('')

  async function loadBusinesses(tok) {
    setListLoading(true)
    setListError('')
    try {
      const data = await adminListBusinesses(tok)
      setBusinesses(Array.isArray(data) ? data : [])
    } catch (err) {
      if (isSessionExpired(err)) {
        sessionStorage.removeItem(TOKEN_KEY)
        setToken('')
        setMsg('Session expired — please log in again.')
      } else {
        setListError(err.message || 'Could not load clients. Please try again.')
      }
    } finally {
      setListLoading(false)
    }
  }

  // Persist login across reloads: a saved token loads the client list.
  // An expired token sends the admin back to the login form.
  useEffect(() => {
    if (token) loadBusinesses(token)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function submit(e) {
    e.preventDefault()
    if (!isBackendConfigured) return setMsg('Backend not configured yet — see README.md § Deploy.')
    try {
      const res = await adminLogin(username, password)
      if (res?.ok) {
        sessionStorage.setItem(TOKEN_KEY, res.token)
        setToken(res.token)
        setMsg('')
        setPassword('')
        loadBusinesses(res.token)
      } else {
        setMsg('Wrong username or password.')
      }
    } catch (err) {
      setMsg(err.message)
    }
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY)
    setToken('')
    setBusinesses([])
    setSelectedId(null)
    setDetail(null)
    setSearch('')
    setActionMsg('')
    setResetMsg('')
    setShowAllActivity(false)
    setAllActivity([])
    setMsg('')
  }

  async function openClient(businessId) {
    setSelectedId(businessId)
    setDetail(null)
    setDetailError('')
    setActionMsg('')
    setResetMsg('')
    setShowAllActivity(false)
    setAllActivity([])
    setDetailLoading(true)
    try {
      const data = await adminBusinessDetail(token, businessId)
      setDetail(data || null)
      setSubEndsAt(data?.business?.subscription_ends_at ? String(data.business.subscription_ends_at).slice(0, 10) : '')
      setSubStatus('')
    } catch (err) {
      if (isSessionExpired(err)) {
        logout()
        setMsg('Session expired — please log in again.')
      } else {
        setDetailError(err.message || 'Could not load this client. Please try again.')
      }
    } finally {
      setDetailLoading(false)
    }
  }

  async function refreshDetailAndList() {
    if (selectedId) {
      try {
        const data = await adminBusinessDetail(token, selectedId)
        setDetail(data || null)
      } catch (err) {
        if (isSessionExpired(err)) {
          logout()
          setMsg('Session expired — please log in again.')
        }
      }
    }
    loadBusinesses(token)
  }

  async function handleAccess(status, label) {
    if (!selectedId) return
    setBusy(`access:${status}`)
    setActionMsg('')
    try {
      await adminSetBusinessAccess(token, selectedId, status)
      setActionMsg(`${label} done — status is now "${status}".`)
      await refreshDetailAndList()
    } catch (err) {
      if (isSessionExpired(err)) {
        logout()
        setMsg('Session expired — please log in again.')
      } else {
        setActionMsg(err.message || 'Could not change status. Please try again.')
      }
    } finally {
      setBusy('')
    }
  }

  async function handleSubscription(e) {
    e.preventDefault()
    if (!selectedId) return
    setBusy('subscription')
    setActionMsg('')
    try {
      await adminSetSubscription(token, selectedId, subEndsAt || null, subStatus || null)
      setActionMsg('Subscription saved.')
      await refreshDetailAndList()
    } catch (err) {
      if (isSessionExpired(err)) {
        logout()
        setMsg('Session expired — please log in again.')
      } else {
        setActionMsg(err.message || 'Could not save subscription. Please try again.')
      }
    } finally {
      setBusy('')
    }
  }

  async function handleToggle(flag, value) {
    if (!detail?.business) return
    const prevFeatures = detail.business.settings?.features || {}
    const nextFeatures = { ...prevFeatures, [flag]: value }
    // Optimistic local update; reverted below if the server call fails.
    setDetail({
      ...detail,
      business: {
        ...detail.business,
        settings: { ...(detail.business.settings || {}), features: nextFeatures },
      },
    })
    setBusy(`toggle:${flag}`)
    setActionMsg('')
    try {
      await adminUpdateBusinessSettings(token, detail.business.id, { features: { [flag]: value } })
      setActionMsg(`"${flagLabel(flag)}" turned ${value ? 'on' : 'off'} for this client.`)
    } catch (err) {
      setDetail({
        ...detail,
        business: {
          ...detail.business,
          settings: { ...(detail.business.settings || {}), features: prevFeatures },
        },
      })
      if (isSessionExpired(err)) {
        logout()
        setMsg('Session expired — please log in again.')
      } else {
        setActionMsg(err.message || 'Could not save that feature. Please try again.')
      }
    } finally {
      setBusy('')
    }
  }

  async function handleResetPassword() {
    const email = detail?.business?.email
    if (!email) return
    setBusy('reset-password')
    setResetMsg('')
    try {
      const res = await adminResetClientPassword(email)
      if (res?.error) throw new Error(res.error.message)
      setResetMsg(`Password reset email sent to ${email}. The client picks a new password from the link in that email.`)
    } catch (err) {
      setResetMsg(err.message || 'Could not send the reset email. Please try again.')
    } finally {
      setBusy('')
    }
  }

  async function toggleAllActivity() {
    if (showAllActivity) {
      setShowAllActivity(false)
      return
    }
    setShowAllActivity(true)
    setAllActivityLoading(true)
    setAllActivityError('')
    try {
      const data = await adminListActivity(token, null, 50)
      setAllActivity(Array.isArray(data) ? data : [])
    } catch (err) {
      if (isSessionExpired(err)) {
        logout()
        setMsg('Session expired — please log in again.')
      } else {
        setAllActivityError(err.message || 'Could not load activity. Please try again.')
      }
    } finally {
      setAllActivityLoading(false)
    }
  }

  const stats = useMemo(() => {
    const total = businesses.length
    const trial = businesses.filter((b) => b.status === 'trial').length
    const active = businesses.filter((b) => b.status === 'active').length
    const frozen = businesses.filter((b) => b.status === 'frozen' || b.status === 'suspended').length
    return { total, trial, active, frozen }
  }, [businesses])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return businesses
    return businesses.filter((b) =>
      [b.name, b.slug, b.email].filter(Boolean).some((v) => String(v).toLowerCase().includes(q)),
    )
  }, [businesses, search])

  const selected = detail?.business || businesses.find((b) => b.id === selectedId) || null
  const features = selected?.settings?.features || detail?.business?.settings?.features || {}
  const counts = detail?.counts || {}
  const recentActivity = detail?.recent_activity || []

  // ---------- Logged-out state: glass login screen (unchanged) ----------
  if (!token) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
        {/* Ambient motion background — slow drifting lime glow orbs */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="animate-drift-slow absolute -top-24 -left-24 h-96 w-96 rounded-full bg-lime/25 blur-3xl" />
          <div className="animate-drift-slower absolute top-1/3 -right-32 h-[28rem] w-[28rem] rounded-full bg-lime/15 blur-3xl" />
          <div className="animate-drift-slow absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
        </div>

        <div className="animate-fade-up relative w-full max-w-md">
          {/* Frosted glass card */}
          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-8 shadow-2xl shadow-black/50 backdrop-blur-xl">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-lime font-display text-xl font-extrabold text-ink shadow-lg shadow-lime/25">Z</div>
              <div>
                <p className="font-display text-lg font-extrabold leading-none">ZYAM POS</p>
                <p className="mt-1 text-xs text-white/50">Zyam Tech Agency</p>
              </div>
              <span className="ml-auto rounded-full border border-lime/40 bg-lime/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-lime">Master Admin</span>
            </div>

            <h1 className="mt-8 font-display text-3xl font-extrabold">Admin Panel</h1>
            <p className="mt-2 text-sm text-white/60">Master panel — Zyam Tech Agency only.</p>

            <form onSubmit={submit} className="mt-6 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">Admin username</span>
                <input required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Admin username" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-white/30 focus:border-lime/60 focus:bg-white/[0.07]" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">Admin password</span>
                <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Admin password" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none transition placeholder:text-white/30 focus:border-lime/60 focus:bg-white/[0.07]" />
              </label>
              <button className="w-full rounded-full bg-lime py-3 font-bold text-ink shadow-lg shadow-lime/25 transition hover:brightness-110 active:scale-[0.98]">Log in as admin →</button>
            </form>

            {msg && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{msg}</p>}
          </div>
          <p className="mt-4 text-center text-xs text-white/40">Only the agency owner can open this panel</p>
        </div>
      </div>
    )
  }

  // ---------- Logged-in state: Quixotic-light client-management panel ----------
  const accessButtons = [
    { status: 'trial', label: 'Set Trial' },
    { status: 'active', label: 'Activate' },
    { status: 'frozen', label: 'Freeze' },
    { status: 'active', label: 'Unfreeze' },
    { status: 'suspended', label: 'Suspend' },
  ]

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900">
      {/* Top bar */}
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-lg font-extrabold text-white">Z</div>
          <div>
            <p className="text-base font-extrabold leading-tight">ZYAM POS — Master Admin</p>
            <p className="text-xs text-stone-500">Zyam Tech Agency · client management</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {!selectedId && (
              <button
                onClick={() => loadBusinesses(token)}
                disabled={listLoading}
                className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-50"
              >
                {listLoading ? 'Refreshing…' : 'Refresh'}
              </button>
            )}
            <button
              onClick={logout}
              className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {actionMsg && (
          <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{actionMsg}</p>
        )}

        {/* ---------- Client list view ---------- */}
        {!selectedId && (
          <>
            {/* Header stats */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                { label: 'Total clients', value: stats.total },
                { label: 'Trial', value: stats.trial },
                { label: 'Active', value: stats.active },
                { label: 'Frozen / Suspended', value: stats.frozen },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">{s.label}</p>
                  <p className="mt-1 text-3xl font-extrabold text-emerald-700">{s.value}</p>
                </div>
              ))}
            </div>

            {/* Search */}
            <div className="mt-6">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by business name, slug or owner email…"
                className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-stone-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </div>

            {listLoading && <p className="mt-6 text-sm text-stone-500">Loading clients…</p>}
            {listError && (
              <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <p>{listError}</p>
                <button onClick={() => loadBusinesses(token)} className="mt-2 font-semibold underline">Try again</button>
              </div>
            )}
            {!listLoading && !listError && filtered.length === 0 && (
              <p className="mt-6 rounded-xl border border-stone-200 bg-white px-4 py-6 text-center text-sm text-stone-500">
                {businesses.length === 0 ? 'No clients yet.' : 'No clients match that search.'}
              </p>
            )}

            {/* Desktop table */}
            {!listLoading && filtered.length > 0 && (
              <div className="mt-4 hidden overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wider text-stone-500">
                      <th className="px-4 py-3 font-semibold">Business</th>
                      <th className="px-4 py-3 font-semibold">Mode</th>
                      <th className="px-4 py-3 font-semibold">Owner email</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Trial ends</th>
                      <th className="px-4 py-3 font-semibold">Subscription ends</th>
                      <th className="px-4 py-3 text-right font-semibold">Orders</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((b) => (
                      <tr
                        key={b.id}
                        onClick={() => openClient(b.id)}
                        className="cursor-pointer border-b border-stone-100 transition last:border-0 hover:bg-emerald-50/50"
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold text-stone-900">{b.name}</p>
                          <p className="text-xs text-stone-500">{b.slug}</p>
                        </td>
                        <td className="px-4 py-3 text-stone-600">{modeLabel(b.mode)}</td>
                        <td className="px-4 py-3 text-stone-600">{b.email || '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold capitalize ring-1 ${statusBadge(b.status)}`}>{b.status}</span>
                        </td>
                        <td className="px-4 py-3 text-stone-600">{fmtDate(b.trial_ends_at)}</td>
                        <td className="px-4 py-3 text-stone-600">{fmtDate(b.subscription_ends_at)}</td>
                        <td className="px-4 py-3 text-right font-semibold">{b.orders_count ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Mobile cards */}
            {!listLoading && filtered.length > 0 && (
              <div className="mt-4 space-y-3 md:hidden">
                {filtered.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => openClient(b.id)}
                    className="w-full rounded-2xl border border-stone-200 bg-white p-4 text-left shadow-sm transition active:bg-emerald-50/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-stone-900">{b.name}</p>
                        <p className="text-xs text-stone-500">{b.slug} · {modeLabel(b.mode)}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold capitalize ring-1 ${statusBadge(b.status)}`}>{b.status}</span>
                    </div>
                    <p className="mt-2 text-sm text-stone-600">{b.email || '—'}</p>
                    <p className="mt-1 text-xs text-stone-500">
                      Trial ends {fmtDate(b.trial_ends_at)} · Subscription ends {fmtDate(b.subscription_ends_at)} · Orders {b.orders_count ?? 0}
                    </p>
                  </button>
                ))}
              </div>
            )}
            <p className="mt-4 text-center text-xs text-stone-400">Tap a client to open full details, access, subscription and features.</p>
          </>
        )}

        {/* ---------- Client detail view ---------- */}
        {selectedId && (
          <>
            <button
              onClick={() => { setSelectedId(null); setDetail(null); setDetailError(''); setActionMsg(''); setResetMsg(''); setShowAllActivity(false) }}
              className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
            >
              ← Back to all clients
            </button>

            {detailLoading && <p className="mt-6 text-sm text-stone-500">Loading client details…</p>}
            {detailError && (
              <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <p>{detailError}</p>
                <button onClick={() => openClient(selectedId)} className="mt-2 font-semibold underline">Try again</button>
              </div>
            )}

            {selected && !detailLoading && (
              <div className="mt-4 space-y-4">
                {/* Business info + counts */}
                <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start gap-2">
                    <div>
                      <h2 className="text-xl font-extrabold">{selected.name}</h2>
                      <p className="mt-0.5 text-sm text-stone-500">{selected.slug} · {modeLabel(selected.mode)}</p>
                    </div>
                    <span className={`ml-auto rounded-full px-3 py-1 text-xs font-bold capitalize ring-1 ${statusBadge(selected.status)}`}>{selected.status}</span>
                    {selected.is_demo && (
                      <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-700 ring-1 ring-stone-200">Demo business</span>
                    )}
                  </div>
                  <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                    <div className="flex justify-between gap-2"><dt className="text-stone-500">Owner email</dt><dd className="font-medium">{selected.email || '—'}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-stone-500">Phone</dt><dd className="font-medium">{selected.phone || '—'}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-stone-500">WhatsApp</dt><dd className="font-medium">{selected.whatsapp || '—'}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-stone-500">Address</dt><dd className="text-right font-medium">{selected.address || '—'}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-stone-500">Trial ends</dt><dd className="font-medium">{fmtDate(selected.trial_ends_at)}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-stone-500">Subscription ends</dt><dd className="font-medium">{fmtDate(selected.subscription_ends_at)}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-stone-500">Created</dt><dd className="font-medium">{fmtDate(selected.created_at)}</dd></div>
                  </dl>
                  <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-5">
                    {[
                      { label: 'Orders', value: counts.orders ?? selected.orders_count ?? 0 },
                      { label: 'Products', value: counts.products ?? selected.products_count ?? 0 },
                      { label: 'Customers', value: counts.customers ?? selected.customers_count ?? 0 },
                      { label: 'Staff', value: counts.staff ?? selected.staff_count ?? 0 },
                      { label: 'Students', value: counts.students ?? 0 },
                    ].map((c) => (
                      <div key={c.label} className="rounded-xl bg-stone-100 px-3 py-3 text-center">
                        <p className="text-xl font-extrabold text-emerald-700">{c.value}</p>
                        <p className="text-xs font-semibold text-stone-500">{c.label}</p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Access / status */}
                <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <h3 className="text-base font-bold">Access control</h3>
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
                        {busy === `access:${btn.status}` && btn.label !== 'Unfreeze' ? 'Saving…' : btn.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-stone-400">Current status: <span className="font-semibold capitalize text-stone-600">{selected.status}</span> · Unfreeze works the same as Activate.</p>
                </section>

                {/* Subscription */}
                <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <h3 className="text-base font-bold">Subscription</h3>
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
                <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <h3 className="text-base font-bold">Features for this client</h3>
                  <p className="mt-1 text-sm text-stone-500">Turn modules on or off for this business only. Other clients are not affected.</p>
                  <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {FEATURE_FLAGS.map((flag) => {
                      const on = Boolean(features[flag])
                      const toggling = busy === `toggle:${flag}`
                      return (
                        <div key={flag} className="flex items-center justify-between gap-3 rounded-xl bg-stone-100 px-4 py-3">
                          <div>
                            <p className="text-sm font-semibold">{flagLabel(flag)}</p>
                            <p className="text-xs text-stone-400">{flag}</p>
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

                {/* Password reset */}
                <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <h3 className="text-base font-bold">Client password</h3>
                  <p className="mt-1 text-sm text-stone-500">
                    Owner email: <span className="font-semibold text-stone-700">{selected.email || 'No email on file'}</span>
                  </p>
                  <p className="mt-1 text-sm text-stone-500">
                    The reset link goes to the client by email — they pick their own new password from it.
                    The admin never sees any client password.
                  </p>
                  <button
                    onClick={handleResetPassword}
                    disabled={busy !== '' || !selected.email}
                    className="mt-4 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:opacity-50"
                  >
                    {busy === 'reset-password' ? 'Sending…' : 'Send password reset email'}
                  </button>
                  {resetMsg && <p className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">{resetMsg}</p>}
                </section>

                {/* Activity */}
                <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-base font-bold">Activity</h3>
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
                          <li key={a.id} className="rounded-xl bg-stone-100 px-4 py-3 text-sm">
                            <p className="font-semibold">{a.business_name || '—'} <span className="font-normal text-stone-500">· {a.action}</span></p>
                            {a.detail && <p className="mt-0.5 text-stone-600">{a.detail}</p>}
                            <p className="mt-0.5 text-xs text-stone-400">{fmtDateTime(a.created_at)}</p>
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
                          <li key={`${a.created_at}-${i}`} className="rounded-xl bg-stone-100 px-4 py-3 text-sm">
                            <p className="font-semibold">{a.action}</p>
                            {a.detail && <p className="mt-0.5 text-stone-600">{a.detail}</p>}
                            <p className="mt-0.5 text-xs text-stone-400">{fmtDateTime(a.created_at)}</p>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
