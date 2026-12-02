import { useEffect, useRef, useState } from 'react'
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
import { MODES, FEATURE_FLAGS } from '../lib/modes'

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

const TOKEN_KEY = 'zyam_admin_token'
// A client counts as Online when its POS was seen within this window.
// The POS app heartbeats every 60s while open (business_heartbeat).
const ONLINE_WINDOW_MS = 2 * 60 * 1000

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

function fmtRs(value) {
  const n = Number(value ?? 0)
  if (!Number.isFinite(n)) return 'Rs 0'
  return 'Rs ' + n.toLocaleString('en-US', { maximumFractionDigits: 2 })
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
  return /admin session expired|invalid token|session expired/.test(msg)
}

function flagLabel(flag) {
  return flag.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

function isOnline(lastSeenAt) {
  if (!lastSeenAt) return false
  const t = new Date(lastSeenAt).getTime()
  if (Number.isNaN(t)) return false
  return Date.now() - t <= ONLINE_WINDOW_MS
}

// "last seen 3m ago" / "just now" / "never" — driven by a ticking `now`.
function relTime(iso, nowMs) {
  if (!iso) return 'never'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 'never'
  const s = Math.max(0, Math.floor((nowMs - t) / 1000))
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d}d ago`
  return fmtDate(iso)
}

function initials(name) {
  return String(name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')
}

// Animated number: counts up/down to the new value on change.
function CountUp({ value, prefix = '', decimals = 0 }) {
  const [display, setDisplay] = useState(0)
  const prevRef = useRef(0)
  useEffect(() => {
    const from = prevRef.current
    const to = Number(value) || 0
    prevRef.current = to
    if (from === to) {
      setDisplay(to)
      return undefined
    }
    const start = performance.now()
    const dur = 700
    let raf = 0
    const tick = (t) => {
      const p = Math.min(1, (t - start) / dur)
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(from + (to - from) * eased)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  const formatted =
    decimals > 0
      ? display.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: decimals })
      : Math.round(display).toLocaleString('en-US')
  return (
    <span className="tnum">
      {prefix}
      {formatted}
    </span>
  )
}

// Presence pill: pulsing green dot when Online, grey when Offline.
function PresenceBadge({ lastSeenAt, nowMs }) {
  const online = isOnline(lastSeenAt)
  if (online) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
        Online
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold text-stone-500 ring-1 ring-stone-200">
      <span className="inline-block h-2 w-2 rounded-full bg-stone-400" />
      Offline · {relTime(lastSeenAt, nowMs)}
    </span>
  )
}

// Pure-div bar chart (animates height on mount / mode change). No fake data.
function BarChart({ months, mode }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(false)
    const t = setTimeout(() => setMounted(true), 60)
    return () => clearTimeout(t)
  }, [mode, months?.length])
  const values = (months || []).map((d) => Number(mode === 'revenue' ? d.revenue : d.orders) || 0)
  const max = Math.max(...values, 1)
  const maxIdx = values.indexOf(Math.max(...values))
  return (
    <div className="flex items-end gap-2 sm:gap-3" style={{ height: 190 }}>
      {(months || []).map((d, i) => (
        <div key={d.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
          <span className="text-[11px] font-bold text-stone-500 tnum" title={d.label}>
            {mode === 'revenue' ? fmtRs(values[i]) : values[i]}
          </span>
          <div
            title={`${d.label}: ${mode === 'revenue' ? fmtRs(values[i]) : `${values[i]} orders`}`}
            style={{ height: mounted ? `${Math.max(4, (values[i] / max) * 130)}px` : '4px' }}
            className={`w-full max-w-10 rounded-t-xl transition-all duration-700 ease-out ${
              i === maxIdx && values[i] > 0 ? 'bg-emerald-600' : 'bg-emerald-600/25'
            }`}
          />
          <span className="text-[11px] font-semibold text-stone-500">{d.month}</span>
        </div>
      ))}
    </div>
  )
}

// SVG area chart for the monthly revenue series (fades in on mount).
function AreaChart({ months }) {
  const w = 340
  const h = 120
  const pad = 8
  const vals = (months || []).map((d) => Number(d.revenue) || 0)
  if (vals.length === 0) return null
  const max = Math.max(...vals, 1)
  const pts = vals.map((v, i) => [
    pad + (i * (w - pad * 2)) / Math.max(vals.length - 1, 1),
    h - pad - (v / max) * (h - pad * 2),
  ])
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full animate-fade-up" role="img" aria-label="Monthly revenue area chart">
      <defs>
        <linearGradient id="adminRevFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#059669" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#059669" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#adminRevFill)" />
      <path d={line} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <circle key={months[i].label} cx={p[0]} cy={p[1]} r="3.5" fill="#059669" stroke="#fff" strokeWidth="1.5">
          <title>{`${months[i].label}: ${fmtRs(vals[i])}`}</title>
        </circle>
      ))}
    </svg>
  )
}

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'clients', label: 'Clients' },
  { key: 'reports', label: 'Reports' },
  { key: 'activity', label: 'Activity' },
  { key: 'settings', label: 'Settings' },
]

// Tiny inline SVG icons for the left rail (no emoji, no icon font).
function RailIcon({ kind, active }) {
  const cls = active ? 'text-white' : 'text-stone-500'
  const common = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', className: cls, 'aria-hidden': true }
  switch (kind) {
    case 'dashboard':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="8" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
          <rect x="13" y="13" width="8" height="8" rx="2" />
        </svg>
      )
    case 'clients':
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
          <circle cx="17" cy="9" r="2.5" />
          <path d="M16.5 14.6c2.6.3 4.5 2.2 4.5 5.4" />
        </svg>
      )
    case 'reports':
      return (
        <svg {...common}>
          <path d="M4 20V10" />
          <path d="M10 20V4" />
          <path d="M16 20v-7" />
          <path d="M22 20H2" />
        </svg>
      )
    case 'activity':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3.5 2" />
        </svg>
      )
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5A7 7 0 0 0 19 12Z" />
        </svg>
      )
  }
}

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
    // confirm first. Freeze never deletes data.
    if ((status === 'frozen' || status === 'suspended') && !window.confirm(`${label} "${selected?.name || 'this client'}"? Data delete nahi hoga — sirf access band hoga.`)) return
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

  return (
    <div className="min-h-screen bg-[#eef0f2] text-stone-900">
      {/* Top bar — logo, pill nav, search, avatar */}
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
                  tab === item.key ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'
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
                tab === item.key ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30' : 'text-stone-500 hover:bg-stone-100'
              }`}
            >
              <RailIcon kind={item.key} active={tab === item.key} />
            </button>
          ))}
        </aside>

        <main className="min-w-0 flex-1">
          {actionMsg && (
            <p className="mb-4 animate-fade-up rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{actionMsg}</p>
          )}
          {listError && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <p>{listError}</p>
              <button onClick={() => loadBusinesses(token)} className="mt-1 font-semibold underline">Try again</button>
            </div>
          )}

          {/* ================= DASHBOARD ================= */}
          {tab === 'dashboard' && (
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
                    <p className="text-xs font-bold uppercase tracking-wider text-stone-400">{s.label}</p>
                    <p className="mt-1 text-3xl font-extrabold text-emerald-700">
                      {initialLoading ? <span className="tnum">…</span> : <CountUp value={s.value} />}
                    </p>
                    {s.online && (
                      <p className="mt-1 text-xs font-semibold text-stone-400">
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
                        <p className="text-xs text-stone-400">Latest paid orders · all clients</p>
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
                              <p className="text-xs text-stone-400">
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
                        <p className="text-xs text-stone-400">Last 6 months · real sales</p>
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
                    <p className="text-xs text-stone-400">Next 14 days — follow up before they freeze</p>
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
                              <p className="text-xs text-stone-400">Trial ends {fmtDate(t.trial_ends_at)}</p>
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
                        <p className="text-xs text-stone-400">All time · paid orders</p>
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
                    <p className="text-xs text-stone-400">By revenue · paid orders</p>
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
                              <p className="text-xs text-stone-400">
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
          )}

          {/* ================= CLIENTS ================= */}
          {tab === 'clients' && (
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
                        <p className="mt-3 text-xs text-stone-400">Current status: <span className="font-semibold capitalize text-stone-600">{selected.status}</span> · Unfreeze works the same as Activate.</p>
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
                        <p className="mt-3 text-xs text-stone-400">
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
                                <li key={`${a.created_at}-${i}`} className="rounded-2xl bg-stone-100 px-4 py-3 text-sm">
                                  <p className="font-semibold">{a.action}</p>
                                  {a.detail && <p className="mt-0.5 text-stone-600">{typeof a.detail === 'string' ? a.detail : JSON.stringify(a.detail)}</p>}
                                  <p className="mt-0.5 text-xs text-stone-400">{fmtDateTime(a.created_at)}</p>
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
          )}

          {/* ================= REPORTS ================= */}
          {tab === 'reports' && (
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
          )}

          {/* ================= ACTIVITY ================= */}
          {tab === 'activity' && (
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
                      <p className="mt-0.5 text-xs text-stone-400">{fmtDateTime(a.created_at)}</p>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}

          {/* ================= SETTINGS ================= */}
          {tab === 'settings' && (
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
          )}
        </main>
      </div>
    </div>
  )
}
