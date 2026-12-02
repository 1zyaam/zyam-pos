import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import {
  adminLogin,
  adminListBusinesses,
  adminBusinessDetail,
  adminUpdateBusinessSettings,
  adminSetSubscription,
  adminListActivity,
  adminSetBusinessAccess,
  adminResetClientPassword,
  adminStats,
  adminSetClientPassword,
  adminLoginAsClient,
  adminSetPin,
} from '../lib/api'
import { isBackendConfigured } from '../lib/supabase'
import { ConfirmModal } from '../components/Modal.jsx'
import { Icon } from '../components/icons.jsx'
import { TOKEN_KEY, NAV_ITEMS, isOnline, isSessionExpired, flagLabel } from './admin/shared'
import { RailIcon } from './admin/widgets'
import { useAdminTheme } from './admin/adminTheme'

// Master admin panel (Zyam only). Hidden route #admin — there is NO admin
// button anywhere in the app. Login issues a server-verified session token;
// only the token HASH is stored (see schema.sql admin_login()).
// Logged-out state: Midnight + Lime glass login (unchanged).
// Logged-in state: Quixotic-light dashboard (white background, soft-grey
// rounded cards, soft green accent) — the design Zyam sent
// (workspace/user/files/1000105636_0_746c.jpg). Every control is surfaced
// on the dashboard: stats + live charts, clients table with presence,
// per-client detail with access/subscription/toggles/credentials/activity.
// No fake numbers anywhere — charts come from the admin_stats RPC (005).
// MULTI-PAGE (2026-12-02): the five tabs are separate lazy files under
// ./admin/ and the pure helpers/widgets live in ./admin/shared.js +
// ./admin/widgets.jsx — Admin.jsx is the shell (state, handlers, login,
// top bar, icon rail) and no longer one 61 KB chunk.

const DashboardTab = lazy(() => import('./admin/DashboardTab.jsx'))
const ClientsTab = lazy(() => import('./admin/ClientsTab.jsx'))
const ReportsTab = lazy(() => import('./admin/ReportsTab.jsx'))
const ActivityTab = lazy(() => import('./admin/ActivityTab.jsx'))
const SettingsTab = lazy(() => import('./admin/SettingsTab.jsx'))

export default function Admin() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '')

  const [tab, setTab] = useState('dashboard')
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [businesses, setBusinesses] = useState([])
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [search, setSearch] = useState('')

  const [stats, setStats] = useState(null)
  const [statsError, setStatsError] = useState('')
  const [statsLoading, setStatsLoading] = useState(false)
  // Guards the detail race: rapid clicks on two clients must not let the
  // slower response overwrite the newer detail.
  const detailReq = useRef(0)

  const [selectedId, setSelectedId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')

  const [busy, setBusy] = useState('')
  const [actionMsg, setActionMsg] = useState('')
  // Pending Freeze/Suspend confirmation (proper modal, no raw browser dialog).
  const [accessConfirm, setAccessConfirm] = useState(null) // { status, label } | null

  const [subEndsAt, setSubEndsAt] = useState('')
  const [subStatus, setSubStatus] = useState('')
  const [resetMsg, setResetMsg] = useState('')

  const [newPassword, setNewPassword] = useState('')
  const [newPin, setNewPin] = useState('')
  const [shownPassword, setShownPassword] = useState(null) // { email, value } — shown ONCE
  const [shownPin, setShownPin] = useState(null) // { slug, value } — shown ONCE
  const [credMsg, setCredMsg] = useState('')

  const [showAllActivity, setShowAllActivity] = useState(false)
  const [allActivity, setAllActivity] = useState([])
  const [allActivityLoading, setAllActivityLoading] = useState(false)
  const [allActivityError, setAllActivityError] = useState('')

  const [chartMode, setChartMode] = useState('revenue')

  // Admin dark/light theme — separate from the POS client theme
  // (src/lib/theme.js): own localStorage key 'zyam-admin-theme', own
  // root class 'admin-dark'. Light is the default (Quixotic light look).
  const { adminTheme, toggleAdminThemeWithWipe } = useAdminTheme()
  const adminDark = adminTheme === 'dark'

  // Slow connections can leave an admin RPC pending forever: no error, no
  // data — the panel then shows empty cards with no message at all. Race
  // every admin data call against a 30s timeout so a stall becomes a
  // visible error + Retry instead of silent empty cards.
  const ADMIN_RPC_TIMEOUT_MS = 30000
  function withTimeout(promise, label) {
    let timer
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${label} timed out — please check your connection and try again.`)),
        ADMIN_RPC_TIMEOUT_MS,
      )
    })
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
  }

  async function loadBusinesses(tok) {
    setListLoading(true)
    setListError('')
    try {
      const data = await withTimeout(adminListBusinesses(tok), 'Loading clients')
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

  async function loadStats(tok) {
    setStatsLoading(true)
    try {
      const data = await withTimeout(adminStats(tok), 'Loading stats')
      setStats(data || null)
      setStatsError('')
    } catch (err) {
      // Migration 005 not live yet: charts degrade gracefully, the list
      // stats below keep working. Never crash the panel over this.
      setStats(null)
      setStatsError(err.message || 'Stats unavailable.')
    } finally {
      setStatsLoading(false)
    }
  }

  // Persist login across reloads: a saved token loads the client list.
  // An expired token sends the admin back to the login form.
  useEffect(() => {
    if (token) {
      loadBusinesses(token)
      loadStats(token)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live presence: refresh list + stats every 60s while logged in, and
  // re-render relative "last seen" times every 30s.
  useEffect(() => {
    if (!token) return undefined
    const refresh = setInterval(() => {
      loadBusinesses(token)
      loadStats(token)
    }, 60000)
    const tick = setInterval(() => setNowMs(Date.now()), 30000)
    return () => {
      clearInterval(refresh)
      clearInterval(tick)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (!isBackendConfigured) return setMsg('Backend not configured yet — see README.md § Deploy.')
    setBusy('login')
    try {
      const res = await withTimeout(adminLogin(username, password), 'Admin login')
      if (res?.ok) {
        sessionStorage.setItem(TOKEN_KEY, res.token)
        setToken(res.token)
        setMsg('')
        setPassword('')
        loadBusinesses(res.token)
        loadStats(res.token)
      } else {
        setMsg('Wrong username or password.')
      }
    } catch (err) {
      setMsg(err.message)
    } finally {
      setBusy('')
    }
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY)
    setToken('')
    setBusinesses([])
    setStats(null)
    setSelectedId(null)
    setDetail(null)
    setSearch('')
    setActionMsg('')
    setResetMsg('')
    setCredMsg('')
    setShownPassword(null)
    setShownPin(null)
    setShowAllActivity(false)
    setAllActivity([])
    setMsg('')
    setTab('dashboard')
  }

  async function openClient(businessId) {
    setSelectedId(businessId)
    setDetail(null)
    setDetailError('')
    setActionMsg('')
    setResetMsg('')
    setCredMsg('')
    setShownPassword(null)
    setShownPin(null)
    setNewPassword('')
    setNewPin('')
    setShowAllActivity(false)
    setAllActivity([])
    setDetailLoading(true)
    const myReq = ++detailReq.current
    try {
      const data = await withTimeout(adminBusinessDetail(token, businessId), 'Loading client details')
      if (myReq !== detailReq.current) return
      setDetail(data || null)
      setSubEndsAt(data?.business?.subscription_ends_at ? String(data.business.subscription_ends_at).slice(0, 10) : '')
      setSubStatus('')
    } catch (err) {
      if (myReq !== detailReq.current) return
      if (isSessionExpired(err)) {
        logout()
        setMsg('Session expired — please log in again.')
      } else {
        setDetailError(err.message || 'Could not load this client. Please try again.')
      }
    } finally {
      if (myReq === detailReq.current) setDetailLoading(false)
    }
  }

  async function refreshDetailAndList() {
    if (selectedId) {
      try {
        const data = await withTimeout(adminBusinessDetail(token, selectedId), 'Loading client details')
        setDetail(data || null)
      } catch (err) {
        if (isSessionExpired(err)) {
          logout()
          setMsg('Session expired — please log in again.')
        }
      }
    }
    loadBusinesses(token)
    loadStats(token)
  }

  async function handleAccess(status, label) {
    if (!selectedId) return
    // Freeze / Suspend is one click away from locking a paying client —
    // confirm first in a proper modal (never a raw browser dialog).
    // Freeze never deletes data.
    if (status === 'frozen' || status === 'suspended') {
      setAccessConfirm({ status, label })
      return
    }
    await doAccess(status, label)
  }

  async function doAccess(status, label) {
    if (!selectedId) return
    setBusy(`access:${status}`)
    setActionMsg('')
    try {
      await withTimeout(adminSetBusinessAccess(token, selectedId, status), 'Changing access')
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
      await withTimeout(adminSetSubscription(token, selectedId, subEndsAt || null, subStatus || null), 'Saving subscription')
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
      await withTimeout(adminUpdateBusinessSettings(token, detail.business.id, { features: { [flag]: value } }), 'Saving feature')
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
      const res = await withTimeout(adminResetClientPassword(email), 'Sending reset email')
      if (res?.error) throw new Error(res.error.message)
      setResetMsg(`Password reset email sent to ${email}. The client picks a new password from the link in that email.`)
    } catch (err) {
      setResetMsg(err.message || 'Could not send the reset email. Please try again.')
    } finally {
      setBusy('')
    }
  }

  // Set a client's password directly (migration 005). The value just set is
  // shown ONCE below; the old password can never be displayed.
  async function handleSetPassword(e) {
    e.preventDefault()
    if (!selectedId) return
    setBusy('set-password')
    setCredMsg('')
    setShownPassword(null)
    try {
      const res = await withTimeout(adminSetClientPassword(token, selectedId, newPassword), 'Setting password')
      if (res?.ok) {
        setShownPassword({ email: res.email || detail?.business?.email || '', value: newPassword })
        setCredMsg(`Password set for ${res.email || detail?.business?.email || 'this client'}. Copy it now — it will not be shown again.`)
        setNewPassword('')
        await refreshDetailAndList()
      } else {
        setCredMsg('Could not set the password. Please try again.')
      }
    } catch (err) {
      if (isSessionExpired(err)) {
        logout()
        setMsg('Session expired — please log in again.')
      } else if (String(err?.message || '').includes('service_key_not_configured')) {
        setCredMsg('Service key not set up yet — the Vault step (see Settings) must run first.')
      } else {
        setCredMsg(err.message || 'Could not set the password. Please try again.')
      }
    } finally {
      setBusy('')
    }
  }

  // Set a client's 6-digit owner PIN (migration 005). Shown ONCE, like the
  // password above; the old PIN can never be displayed.
  async function handleSetPin(e) {
    e.preventDefault()
    if (!selectedId) return
    setBusy('set-pin')
    setCredMsg('')
    setShownPin(null)
    try {
      const res = await withTimeout(adminSetPin(token, selectedId, newPin), 'Setting PIN')
      if (res?.ok) {
        setShownPin({ slug: res.slug || detail?.business?.slug || '', value: newPin })
        setCredMsg(`PIN set for ${detail?.business?.name || 'this client'}. Copy it now — it will not be shown again.`)
        setNewPin('')
        await refreshDetailAndList()
      } else {
        setCredMsg('Could not set the PIN. Please try again.')
      }
    } catch (err) {
      if (isSessionExpired(err)) {
        logout()
        setMsg('Session expired — please log in again.')
      } else {
        setCredMsg(err.message || 'Could not set the PIN. Please try again.')
      }
    } finally {
      setBusy('')
    }
  }

  // Login as the client — opens the magic link in a new tab.
  async function handleLoginAsClient() {
    if (!selectedId) return
    setBusy('login-as-client')
    setCredMsg('')
    try {
      const res = await withTimeout(adminLoginAsClient(token, selectedId), 'Creating login link')
      if (res?.action_link) {
        window.open(res.action_link, '_blank', 'noopener')
        setCredMsg(`Signed in as ${res.email || detail?.business?.name || 'client'} in a new tab.`)
      } else {
        setCredMsg('Could not create the login link. Please try again.')
      }
    } catch (err) {
      if (isSessionExpired(err)) {
        logout()
        setMsg('Session expired — please log in again.')
      } else if (String(err?.message || '').includes('service_key_not_configured')) {
        setCredMsg('Service key not set up yet — the Vault step (see Settings) must run first.')
      } else {
        setCredMsg(err.message || 'Could not create the login link. Please try again.')
      }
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
      const data = await withTimeout(adminListActivity(token, null, 50), 'Loading activity')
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

  async function openActivityTab() {
    setTab('activity')
    if (!showAllActivity) await toggleAllActivity()
  }

  // The Activity tab used to show "No activity recorded yet" when reached
  // from the top nav / icon rail — only the dashboard's "View activity"
  // button ever loaded the data. Load it whenever the tab opens.
  useEffect(() => {
    if (tab === 'activity' && token && !showAllActivity && allActivity.length === 0 && !allActivityLoading) {
      toggleAllActivity()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  // List-derived stats (always available) + RPC stats when migration 005 is live.
  const listStats = {
    total: businesses.length,
    trial: businesses.filter((b) => b.status === 'trial').length,
    active: businesses.filter((b) => b.status === 'active').length,
    frozen: businesses.filter((b) => b.status === 'frozen' || b.status === 'suspended').length,
    online: businesses.filter((b) => isOnline(b.last_seen_at)).length,
  }
  // Money figures are null (not 0) while stats are unknown — a 0 shown
  // during loading or after a failed stats call reads as "no revenue".
  // Render sites show '…' for null.
  const totals = stats?.totals || {
    total_clients: listStats.total,
    trial: listStats.trial,
    active: listStats.active,
    frozen: listStats.frozen,
    online_now: listStats.online,
    total_orders: null,
    total_revenue: null,
    revenue_this_month: null,
    new_clients_30d: null,
  }

  // While the first load is still pending, show "…" — never 0. A zero shown
  // during loading reads as "no data" and hides a stalled load. Note the
  // stats half: the list usually resolves before stats, so gating only on
  // listLoading let the money cards flash 0 while stats were still in
  // flight — stats === null && statsLoading covers that window.
  const initialLoading = (listLoading && businesses.length === 0) || (stats === null && statsLoading)
  const statsTimedOut = statsError.toLowerCase().includes('timed out')

  const filtered = (() => {
    const q = search.trim().toLowerCase()
    if (!q) return businesses
    return businesses.filter((b) =>
      [b.name, b.slug, b.email].filter(Boolean).some((v) => String(v).toLowerCase().includes(q)),
    )
  })()

  const selected = detail?.business || businesses.find((b) => b.id === selectedId) || null
  const features = selected?.settings?.features || detail?.business?.settings?.features || {}
  const counts = detail?.counts || {}
  const recentActivity = detail?.recent_activity || []
  const revenueMonths = stats?.revenue_months || []
  const recentPayments = stats?.recent_payments || []
  const methodBreakdown = stats?.method_breakdown || []
  const trialEnding = stats?.trial_ending || []
  const revenueByBusiness = stats?.revenue_by_business || []
  const todayLabel = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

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

        <div className="relative w-full max-w-md">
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
              <button disabled={busy !== ''} className="w-full rounded-full bg-lime py-3 font-bold text-ink shadow-lg shadow-lime/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50">{busy === 'login' ? 'Logging in…' : 'Log in as admin →'}</button>
            </form>

            {msg && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{msg}</p>}
          </div>
          <p className="mt-4 text-center text-xs text-white/40">Only the agency owner can open this panel</p>
        </div>
      </div>
    )
  }

  // ---------- Logged-in state: Quixotic-light dashboard ----------
  const accessButtons = [
    { status: 'trial', label: 'Set Trial' },
    { status: 'active', label: 'Activate / Unfreeze' },
    { status: 'frozen', label: 'Freeze' },
    { status: 'suspended', label: 'Suspend' },
  ]

  // One context object for the lazy tabs: each tab destructures only the
  // names it uses (see src/pages/admin/*.jsx).
  const ctx = {
    businesses, listLoading, listError, search, setSearch,
    stats, statsError, statsLoading, selectedId, setSelectedId,
    detail, setDetail, detailLoading, detailError, setDetailError,
    busy, actionMsg, setActionMsg, subEndsAt, setSubEndsAt,
    subStatus, setSubStatus, resetMsg, setResetMsg,
    newPassword, setNewPassword, newPin, setNewPin,
    shownPassword, setShownPassword, shownPin, setShownPin,
    credMsg, setCredMsg, showAllActivity, setShowAllActivity,
    allActivity, setAllActivity, allActivityLoading,
    allActivityError, chartMode, setChartMode, nowMs, token,
    tab, setTab, loadBusinesses, loadStats, logout, openClient,
    refreshDetailAndList, handleAccess, handleSubscription,
    handleToggle, handleResetPassword, handleSetPassword,
    handleSetPin, handleLoginAsClient, toggleAllActivity,
    openActivityTab, listStats, totals, initialLoading, statsTimedOut,
    filtered, selected, features, counts, recentActivity, revenueMonths,
    recentPayments, methodBreakdown, trialEnding, revenueByBusiness,
    todayLabel, accessButtons,
  }

  return (
    <div className={`admin-root min-h-screen bg-[#eef0f2] text-stone-900 ${adminDark ? 'admin-dark' : ''}`}>
      {/* Top bar — logo, pill nav, search, theme toggle, avatar */}
      <header className="sticky top-0 z-20 border-b border-stone-200/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-lg font-extrabold text-white shadow-md shadow-emerald-600/25">Z</div>
            <div className="leading-tight">
              <p className="text-base font-extrabold">ZYAM POS</p>
              <p className="text-[11px] font-semibold text-stone-400">Master Admin</p>
            </div>
          </div>
          <nav className="order-3 flex w-full gap-1 overflow-x-auto rounded-full bg-stone-100 p-1 sm:order-2 sm:mx-auto sm:w-auto" aria-label="Admin sections">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.key}
                onClick={() => setTab(item.key)}
                className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
                  tab === item.key ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-700 hover:text-stone-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="order-2 ml-auto flex items-center gap-2 sm:order-3 sm:ml-0">
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                if (e.target.value) setTab('clients')
              }}
              placeholder="Search clients…"
              className="hidden w-44 rounded-full border border-stone-200 bg-stone-50 px-4 py-2 text-sm outline-none transition placeholder:text-stone-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100 md:block"
            />
            {/* Dark / light toggle — admin-only theme (localStorage
                'zyam-admin-theme', class 'admin-dark' on the admin root).
                Circle-wipe switch, same as the POS theme switch. */}
            <button
              onClick={toggleAdminThemeWithWipe}
              aria-label={adminDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={adminDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 shadow-sm transition hover:bg-stone-50"
            >
              <Icon name={adminDark ? 'sun' : 'moon'} size={18} />
            </button>
            <button
              onClick={() => {
                loadBusinesses(token)
                loadStats(token)
              }}
              disabled={listLoading}
              className="rounded-full border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-600 transition hover:bg-stone-50 disabled:opacity-50"
            >
              {listLoading ? 'Refreshing…' : 'Refresh'}
            </button>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-sm font-extrabold text-white" title="Zyam — Master Admin">
              Z
            </div>
            <button
              onClick={logout}
              className="rounded-full bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-4 px-4 py-6">
        {/* Left icon rail (desktop) */}
        <aside className="sticky top-24 hidden h-fit flex-col gap-1 rounded-full bg-white p-2 shadow-sm ring-1 ring-stone-200/70 lg:flex" aria-label="Admin sections">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              title={item.label}
              aria-label={item.label}
              className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
                tab === item.key ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30' : 'text-stone-700 hover:bg-stone-100'
              }`}
            >
              <RailIcon kind={item.key} active={tab === item.key} />
            </button>
          ))}
        </aside>

        <main className="min-w-0 flex-1">
          {actionMsg && (
            <p className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{actionMsg}</p>
          )}
          {listError && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <p>{listError}</p>
              <button onClick={() => loadBusinesses(token)} className="mt-1 font-semibold underline">Try again</button>
            </div>
          )}

          <Suspense fallback={<p className="text-sm text-stone-700">Loading…</p>}>
            {tab === 'dashboard' && <DashboardTab ctx={ctx} />}
            {tab === 'clients' && <ClientsTab ctx={ctx} />}
            {tab === 'reports' && <ReportsTab ctx={ctx} />}
            {tab === 'activity' && <ActivityTab ctx={ctx} />}
            {tab === 'settings' && <SettingsTab ctx={ctx} />}
          </Suspense>
        </main>
      </div>

      {/* Freeze / Suspend confirmation — admin panel stays English. */}
      <ConfirmModal
        open={!!accessConfirm}
        title={accessConfirm ? `${accessConfirm.label} this client?` : ''}
        body={accessConfirm ? `${accessConfirm.label} "${selected?.name || 'this client'}"? Data will NOT be deleted — only access will be blocked.` : ''}
        confirmLabel={accessConfirm ? accessConfirm.label : 'Confirm'}
        cancelLabel="Cancel"
        danger
        busy={busy !== ''}
        onConfirm={() => {
          const c = accessConfirm
          setAccessConfirm(null)
          if (c) doAccess(c.status, c.label)
        }}
        onCancel={() => setAccessConfirm(null)}
      />
    </div>
  )
}
