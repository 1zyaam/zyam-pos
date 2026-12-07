// ZYAM POS v2 — Master admin panel (Zyam only). Hidden route: #admin or #/admin.
// English only. Own dark/light toggle, separate store (zyam-admin-theme).
// Same Midnight Lime tokens as POS. Demo data shown when no backend/admin session.
import { useEffect, useMemo, useState } from 'react'
import { t, setLang, getLang, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { rpc } from '../../lib/rpc.js'
import { BACKEND_CONFIGURED } from '../../lib/supabase.js'
import { isDemo, getDemoBusiness, demoStore } from '../../lib/demo.js'
import { useAdminTheme } from '../../hooks/index.js'
import { wipeTheme } from '../../theme/theme.js'
import { Button, Toggle } from '../../components/Button.jsx'
import { StatCard } from '../../components/Card.jsx'
import { Table, StatusPill, Badge } from '../../components/Table.jsx'
import { BarChart, DonutChart, Sparkline } from '../../components/charts.jsx'
import { Modal, ConfirmModal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { EmptyState, TableSkeleton, StatSkeleton, pushToast } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { LogoMark } from '../../components/chrome.jsx'
import { FEATURE_FLAGS, MODE_KEYS } from '../../lib/modes.js'

// Demo admin clients are generated from the demo seed (src/lib/demo.js) —
// the active demo business plus its seeded orders / products / customers.
// No invented client dataset lives in this file. When no demo session is
// active the list is empty and the panel says so honestly.
function demoClientsFromSeed() {
  const b = getDemoBusiness()
  if (!b) return []
  let orders = [], products = [], customers = [], staff = [], students = []
  try {
    const s = demoStore.get()
    orders = s.orders || []; products = s.products || []; customers = s.customers || []
    staff = s.staff || []; students = s.students || []
  } catch { /* demo store unavailable — zero counts below */ }
  const revenue = orders.filter((o) => o.status === 'paid').reduce((a, o) => a + (o.total || 0), 0)
  const createdAt = b.trial_ends_at
    ? new Date(new Date(b.trial_ends_at).getTime() - 7 * 86400000).toISOString()
    : new Date().toISOString()
  return [{
    id: b.id || 'demo-business', name: b.name, slug: b.slug, mode: b.mode,
    owner_email: b.email || '', email: b.email || '', status: b.status || 'trial', is_demo: true,
    trial_ends_at: b.trial_ends_at || null, subscription_ends_at: null,
    last_seen_at: new Date().toISOString(), orders_count: orders.length, revenue,
    phone: b.phone || '', whatsapp: b.whatsapp || '', address: b.address || '',
    created_at: createdAt, settings: b.settings || { features: {} },
    counts: { orders: orders.length, products: products.length, customers: customers.length, staff: staff.length, students: students.length },
  }]
}

// Live RPC rows use different field names than the panel reads:
// admin_list_businesses returns `email` (not owner_email), no `revenue`
// before migration 012, and flat *_count fields (not a `counts` object).
// Normalise once here so every tab reads the same shape.
function normalizeClient(r) {
  return {
    ...r,
    owner_email: r.owner_email || r.email || '',
    revenue: typeof r.revenue === 'number' ? r.revenue : 0,
    counts: r.counts || {
      orders: r.orders_count ?? 0, products: r.products_count ?? 0,
      customers: r.customers_count ?? 0, staff: r.staff_count ?? 0,
      students: r.students_count ?? 0,
    },
  }
}

// Temporary password shown once after a real admin reset (never emailed,
// never stored). Crypto-random when available.
function tempPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  let out = ''
  try {
    const buf = new Uint32Array(12)
    crypto.getRandomValues(buf)
    for (let i = 0; i < 12; i++) out += chars[buf[i] % chars.length]
    return out
  } catch { /* fall through to Math.random */ }
  for (let i = 0; i < 12; i++) out += chars[Math.floor(Math.random() * chars.length)]
  return out
}

const STATUS_TONE = { trial: 'amber', active: 'green', frozen: 'blue', suspended: 'red' }

function presence(lastSeen) {
  if (!lastSeen) return { online: false, label: 'Never' }
  const mins = Math.floor((Date.now() - new Date(lastSeen)) / 60000)
  if (mins < 2) return { online: true, label: 'Online' }
  if (mins < 60) return { online: false, label: `${mins}m ago` }
  const h = Math.floor(mins / 60)
  if (h < 24) return { online: false, label: `${h}h ago` }
  return { online: false, label: `${Math.floor(h / 24)}d ago` }
}

// Live admin token, or null when offline / demo / no real session.
// RPCs are only called with a real token — demo data stays local-only.
function liveAdminToken() {
  if (!BACKEND_CONFIGURED || isDemo()) return null
  let tok = null
  try { tok = sessionStorage.getItem('zyam_admin_token') } catch { /* ignore */ }
  return tok && tok !== 'demo-admin-token' ? tok : null
}

export default function Admin() {
  const [token, setToken] = useState(() => { try { return sessionStorage.getItem('zyam_admin_token') } catch { return null } })
  const [tab, setTab] = useState('dashboard')
  const [clients, setClients] = useState(null)
  const [selected, setSelected] = useState(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [activity, setActivity] = useState([])
  const [stats, setStats] = useState(null) // live admin_stats (totals, revenue, auth key status)
  const [showAddClient, setShowAddClient] = useState(false)
  const [pendingClients, setPendingClients] = useState([])
  const { theme, setTheme } = useAdminTheme()
  const [, tick] = useState(0)
  useEffect(() => { const iv = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(iv) }, [])
  // Admin stays English (prompt §18), even when the POS language is Urdu.
  useEffect(() => {
    const prev = getLang()
    if (prev !== 'en') setLang('en')
    return () => { if (getLang() !== prev) setLang(prev) }
  }, [])

  // Live load: clients list + dashboard stats + activity log, in parallel.
  // Stats carry the REAL total revenue and per-business revenue (the list
  // has no revenue before migration 012); activity fills the Activity tab,
  // which used to stay empty in live mode because nothing ever fetched it.
  const loadAll = async (tok) => {
    if (isDemo()) { setClients(demoClientsFromSeed()); return }
    if (!BACKEND_CONFIGURED) { setClients(demoClientsFromSeed()); return }
    const [listRes, statsRes, actRes] = await Promise.allSettled([
      rpc.adminListBusinesses({ p_token: tok }),
      rpc.adminStats({ p_token: tok }),
      rpc.adminListActivity({ p_token: tok }),
    ])
    if (listRes.status === 'rejected') throw listRes.reason
    let list = Array.isArray(listRes.value) ? listRes.value : listRes.value?.businesses || []
    list = list.map(normalizeClient)
    if (statsRes.status === 'fulfilled' && statsRes.value) {
      const s = statsRes.value
      setStats(s)
      // Per-business revenue fallback (list rows have none before 012):
      // admin_stats.revenue_by_business is keyed by business name.
      const byName = {}
      for (const r of s.revenue_by_business || []) byName[r.business_name] = r.total
      list = list.map((c) => (typeof c.revenue === 'number' && c.revenue > 0) || !(c.name in byName)
        ? c : { ...c, revenue: byName[c.name] || 0 })
    }
    if (actRes.status === 'fulfilled' && Array.isArray(actRes.value)) {
      setActivity(actRes.value.map((a) => ({
        id: a.id, business_id: a.business_id, business: a.business_name,
        action: a.action, detail: a.detail, created_at: a.created_at,
      })))
    }
    setClients(list)
  }

  useEffect(() => {
    if (!token) return undefined
    let alive = true
    const load = async () => {
      try { if (alive) await loadAll(token) }
      catch { if (alive) { setClients([]); setError(t('admin.rpcUnavailable')) } }
    }
    load()
    const iv = setInterval(load, 60000)
    return () => { alive = false; clearInterval(iv) }
  }, [token])

  const logout = () => {
    try { sessionStorage.removeItem('zyam_admin_token'); sessionStorage.removeItem('zyam_admin_username') } catch { /* ignore */ }
    setToken(null)
  }

  // Demo / offline: the client is created locally and appears in the list.
  // Live: the client is created for real by admin_create_business and the
  // created row (with its temp password) is passed back by the modal.
  const handleClientCreated = (client) => {
    setClients((cs) => [...(cs || []), client])
    setActivity((a) => [{ id: Date.now(), business: client.name, action: 'Created', detail: client.is_demo ? 'Demo client' : 'Live client — admin_create_business', created_at: new Date().toISOString() }, ...a])
    pushToast(client.is_demo ? t('admin.clientCreated') : t('admin.clientCreatedLive'))
  }
  // Live: no admin create RPC exists, so the details are kept as a pending
  // record the admin can action once the service-role key is set.
  const handleClientPending = (rec) => {
    setPendingClients((ps) => [rec, ...ps])
    setActivity((a) => [{ id: Date.now(), business: rec.business, action: 'Pending', detail: 'Needs service-role key', created_at: new Date().toISOString() }, ...a])
    pushToast(t('admin.pendingSaved'))
  }

  if (!token) return <AdminLogin onLogin={(tok) => { try { sessionStorage.setItem('zyam_admin_token', tok) } catch { /* ignore */ } setToken(tok) }} />

  const filtered = (clients || []).filter((c) => {
    const q = search.trim().toLowerCase()
    return !q || c.name.toLowerCase().includes(q) || c.slug.includes(q) || (c.owner_email || '').toLowerCase().includes(q)
  })
  const totalClients = clients?.length ?? 0
  const trialCount = (clients || []).filter((c) => c.status === 'trial').length
  const activeCount = (clients || []).filter((c) => c.status === 'active').length
  const frozenCount = (clients || []).filter((c) => c.status === 'frozen' || c.status === 'suspended').length
  const totalRevenue = stats?.totals?.total_revenue
    ?? (clients || []).reduce((a, c) => a + (c.revenue || 0), 0)
  const onlineNow = stats?.totals?.online_now
    ?? (clients || []).filter((c) => presence(c.last_seen_at).online).length

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Sticky top bar */}
      <header className="sticky top-0 z-40 border-b border-line bg-rail">
        <div className="flex h-16 items-center gap-3 px-4">
          <LogoMark size={36} />
          <span className="text-lg font-bold tracking-wide">ZYAM POS <span className="text-[12px] font-semibold text-ink2">ADMIN</span></span>
          <div className="relative mx-2 hidden max-w-sm flex-1 md:block">
            <Icon.search size={16} className="absolute top-3 left-3 text-ink2" />
            <input value={search} onChange={(e) => { setSearch(e.target.value); setTab('clients') }} placeholder="Search clients…" className="h-10 w-full pl-9 text-[14px]" />
          </div>
          <div className="flex-1" />
          <button type="button" aria-label="Toggle admin theme" onClick={(e) => { const next = theme === 'dark' ? 'light' : 'dark'; wipeTheme(next, e, setTheme) }}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink hover:bg-modal">
            {theme === 'dark' ? <Icon.sun size={18} /> : <Icon.moon size={18} />}
          </button>
          <Button variant="secondary" size="s" icon={<Icon.refresh size={15} />} onClick={() => { setClients(null); setError(''); loadAll(token).catch(() => { setClients([]); setError(t('admin.rpcUnavailable')) }) }}>{t('common.refresh')}</Button>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-lime text-[15px] font-bold text-limeink">Z</span>
          <Button variant="ghost" size="s" onClick={logout}>{t('common.logout')}</Button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-2" aria-label="Admin tabs">
          {['dashboard', 'clients', 'reports', 'activity', 'settings'].map((tb) => (
            <button key={tb} type="button" onClick={() => setTab(tb)}
              className={`h-9 shrink-0 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${tab === tb ? 'bg-lime text-limeink' : 'bg-elevated text-ink'}`}>
              {t(`admin.tab${tb[0].toUpperCase()}${tb.slice(1)}`)}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-6">
        {error && <p className="mb-4 rounded-lg bg-warn/15 p-3 text-[13px] font-medium text-warn">{error}</p>}
        {tab === 'dashboard' && (
          <AdminDashboard clients={clients} totalClients={totalClients} trialCount={trialCount} activeCount={activeCount}
            frozenCount={frozenCount} totalRevenue={totalRevenue} onlineNow={onlineNow} onSelect={(c) => { setSelected(c); setTab('clients') }} />
        )}
        {tab === 'clients' && (
          selected ? <ClientDetail client={selected} onBack={() => setSelected(null)} sessionActivity={activity} onDetail={(patch) => {
            // Silent merge from admin_business_detail — no activity entry:
            // loading the detail is a read, not an admin action.
            setClients((cs) => cs.map((x) => x.id === selected.id ? { ...x, ...patch } : x))
            setSelected((s) => ({ ...s, ...patch }))
          }} onUpdate={(patch) => {
            setClients((cs) => cs.map((x) => x.id === selected.id ? { ...x, ...patch } : x))
            setSelected((s) => ({ ...s, ...patch }))
            setActivity((a) => [{ id: Date.now(), business: selected.name, action: 'Updated', detail: Object.keys(patch).join(', '), created_at: new Date().toISOString() }, ...a])
          }} /> : <>
            <ClientsTable clients={filtered} onSelect={setSelected} onAdd={() => setShowAddClient(true)} pending={pendingClients} search={search} />
            <AddClientModal open={showAddClient} onClose={() => setShowAddClient(false)} onCreated={handleClientCreated} onPending={handleClientPending} />
          </>
        )}
        {tab === 'reports' && <AdminReports clients={clients} totalRevenue={totalRevenue} onlineNow={onlineNow} />}
        {tab === 'activity' && <AdminActivity activity={activity} clients={clients} />}
        {tab === 'settings' && <AdminSettings onLogout={logout} authConfigured={stats?.auth_admin_configured} />}
      </main>
    </div>
  )
}

function AdminLogin({ onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async () => {
    setError('')
    if (!username.trim() || !password) { setError(t('common.required')); return }
    // No offline / hardcoded password exists any more: real admin login
    // always goes through the live admin_login RPC and the real password.
    if (!BACKEND_CONFIGURED) { setError(t('admin.backendNeeded')); return }
    setLoading(true)
    try {
      const res = await rpc.adminLogin({ p_username: username.trim(), p_password: password })
      if (res?.error || !res?.token) { setError('Wrong username or password.'); return }
      try { sessionStorage.setItem('zyam_admin_username', username.trim()) } catch { /* ignore */ }
      onLogin(res.token)
    } catch { setError(t('auth.serverUnavailable')) } finally { setLoading(false) }
  }
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4">
      <div className="glow-pulse pointer-events-none absolute -top-20 -left-20 h-72 w-72 rounded-full bg-lime/25 blur-3xl" />
      <div className="glow-pulse pointer-events-none absolute -right-20 -bottom-20 h-72 w-72 rounded-full bg-lime/20 blur-3xl" />
      <div className="relative w-full max-w-md rounded-2xl border border-line bg-card/90 p-8 shadow-2xl">
        <div className="flex items-center gap-3">
          <LogoMark size={44} />
          <div>
            <h1 className="text-xl font-bold">{t('admin.loginTitle')}</h1>
            <p className="text-[13px] text-ink2">{t('admin.loginSub')}</p>
          </div>
        </div>
        <div className="mt-6 space-y-4">
          <Field label={t('admin.username')}><TextInput value={username} onChange={(e) => setUsername(e.target.value)} placeholder="admin" /></Field>
          <Field label={t('admin.password')}><TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" onKeyDown={(e) => { if (e.key === 'Enter') submit() }} /></Field>
          {error && <p className="text-[13px] font-medium text-bad" role="alert">{error}</p>}
          <Button size="l" className="w-full" loading={loading} onClick={submit}>{t('admin.loginBtn')}</Button>
          {isDemo() && (
            <>
              <div className="flex items-center gap-3 text-[12px] text-ink3">
                <span className="h-px flex-1 bg-line" />{t('common.or')}<span className="h-px flex-1 bg-line" />
              </div>
              {/* Demo mode only: password-free demo-admin entry. Issues a
                  demo-scoped token — the panel stays local-only and no live
                  admin RPC is ever called with it (see liveAdminToken). */}
              <Button size="l" variant="secondary" className="w-full" onClick={() => onLogin('demo-admin-token')}>{t('admin.demoAdminEntry')}</Button>
              <p className="text-center text-[12px] text-ink3">{t('admin.demoAdminNote')}</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function AdminDashboard({ clients, totalClients, trialCount, activeCount, frozenCount, totalRevenue, onlineNow, onSelect }) {
  const top = useMemo(() => [...(clients || [])].sort((a, b) => (b.revenue || 0) - (a.revenue || 0)).slice(0, 5), [clients])
  const trialsEnding = useMemo(() => {
    const now = new Date()
    return (clients || []).filter((c) => {
      if (!c.trial_ends_at) return false
      const days = Math.floor((new Date(c.trial_ends_at) - now) / 86400000)
      return days >= 0 && days <= 14
    })
  }, [clients])
  return (
    <div>
      <h1 className="text-2xl font-bold">Welcome back, Zyam!</h1>
      <p className="mt-1 text-ink2">Platform overview — {onlineNow} client{onlineNow === 1 ? '' : 's'} online now.</p>
      {!clients && <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <StatSkeleton key={i} />)}</div>}
      {clients && <>
        <div className="stagger mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label={t('admin.totalClients')} icon={<Icon.users size={20} />} value={totalClients} />
          <StatCard label={t('admin.trial')} icon={<Icon.clock size={20} />} value={trialCount} />
          <StatCard label={t('admin.active')} icon={<Icon.check size={20} />} value={activeCount} />
          <StatCard label={t('admin.frozen')} icon={<Icon.lock size={20} />} value={frozenCount} />
        </div>
        <div className="stagger mt-4 grid gap-3 lg:grid-cols-3">
          <div className="rounded-2xl border border-line bg-card p-5 lg:col-span-2">
            <h3 className="text-[20px] font-semibold">{t('admin.revenue')} — {formatMoney(totalRevenue)}</h3>
            <BarChart data={(clients || []).map((c) => ({ label: c.name.split(' ')[0], value: c.revenue || 0 }))} />
          </div>
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="text-[20px] font-semibold">Revenue by business</h3>
            <div className="mt-4">
              <DonutChart data={top.map((c) => ({ label: c.name, value: c.revenue || 0 }))} centerLabel="Total" centerValue={formatMoney(totalRevenue)} />
            </div>
          </div>
        </div>
        <div className="stagger mt-4 grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="text-[20px] font-semibold">{t('admin.topBusinesses')}</h3>
            {top.map((c, i) => (
              <button key={c.id} type="button" onClick={() => onSelect(c)} className="mt-3 flex w-full cursor-pointer items-center gap-3 text-left">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${i === 0 ? 'bg-lime text-limeink' : 'bg-elevated text-ink'}`}>{i + 1}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="text-[12px] text-ink2">{c.orders_count} orders</span></span>
                <span className="tabular font-bold">{formatMoney(c.revenue || 0)}</span>
              </button>
            ))}
          </div>
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="text-[20px] font-semibold">{t('admin.trialsEnding')}</h3>
            {trialsEnding.length === 0 && <p className="mt-3 text-ink2">No trials ending in the next 14 days.</p>}
            {trialsEnding.map((c) => (
              <button key={c.id} type="button" onClick={() => onSelect(c)} className="mt-3 flex w-full cursor-pointer items-center gap-3 rounded-xl border border-line p-3 text-left hover:border-warn/60">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-warn/15 text-warn"><Icon.clock size={16} /></span>
                <span className="flex-1"><span className="block font-medium">{c.name}</span><span className="text-[12px] text-ink2">Trial ends {formatDate(c.trial_ends_at)}</span></span>
                <Icon.chevronRight size={16} className="text-ink2" />
              </button>
            ))}
          </div>
        </div>
      </>}
    </div>
  )
}

function ClientsTable({ clients, onSelect, onAdd, pending = [], search = '' }) {
  if (!clients) return <TableSkeleton />
  // Empty with an active search is a no-match, not missing demo data — the
  // demo-unavailable message must not appear for a search that found nothing.
  if (clients.length === 0 && search.trim()) return <EmptyState art="customers" title="No clients found" body="Try a different search." />
  if (clients.length === 0 && isDemo()) return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl font-semibold">{t('admin.tabClients')} (0)</h2>
        <Button icon={<Icon.plus size={16} />} onClick={onAdd}>{t('admin.addClient')}</Button>
      </div>
      <EmptyState art="customers" title={t('admin.demoDataUnavailable')} body={t('admin.demoDataUnavailableBody')} />
      <PendingClients pending={pending} />
    </div>
  )
  if (clients.length === 0) return <EmptyState art="customers" title="No clients found" body="Try a different search." />
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl font-semibold">{t('admin.tabClients')} ({clients.length})</h2>
        <Button icon={<Icon.plus size={16} />} onClick={onAdd}>{t('admin.addClient')}</Button>
      </div>
      <div className="hidden md:block">
        <Table
          columns={[
            { key: 'name', label: 'Business', render: (r) => <span className="font-semibold">{r.name}{r.is_demo ? <span className="ml-2 rounded-full bg-lime/15 px-2 py-0.5 text-[11px] font-bold text-limetext">{t('admin.demoBadge')}</span> : null}</span> },
            { key: 'presence', label: 'Presence', render: (r) => { const p = presence(r.last_seen_at); return <StatusPill tone={p.online ? 'green' : 'grey'}>{p.online ? t('nav.online') : `${t('nav.offline')} · ${p.label}`}</StatusPill> } },
            { key: 'mode', label: 'Mode', render: (r) => r.mode },
            { key: 'owner', label: t('admin.ownerEmail'), render: (r) => r.owner_email },
            { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={STATUS_TONE[r.status] || 'grey'}>{r.status}</StatusPill> },
            { key: 'trial', label: t('admin.trialEnds'), render: (r) => r.trial_ends_at ? formatDate(r.trial_ends_at) : '—' },
            { key: 'orders', label: t('admin.ordersCount'), numeric: true, render: (r) => r.orders_count ?? '…' },
          ]}
          rows={clients}
          onRowClick={onSelect}
        />
      </div>
      <div className="space-y-2 md:hidden">
        {clients.map((c) => {
          const p = presence(c.last_seen_at)
          return (
            <button key={c.id} type="button" onClick={() => onSelect(c)} className="w-full cursor-pointer rounded-xl border border-line bg-card p-4 text-left">
              <div className="flex items-center justify-between"><span className="font-semibold">{c.name}</span><StatusPill tone={STATUS_TONE[c.status] || 'grey'}>{c.status}</StatusPill></div>
              <div className="mt-1 text-[13px] text-ink2">{c.owner_email} · {p.online ? t('nav.online') : `last seen ${p.label}`} · {c.orders_count} orders</div>
            </button>
          )
        })}
      </div>
      <PendingClients pending={pending} />
    </div>
  )
}

// Clients collected in live mode that cannot be created yet: the
// admin_create_business RPC (migration 012) or the Vault service-role key
// it needs is not live yet. These records are kept visible here so the
// admin can action them — never shown as created.
function PendingClients({ pending = [] }) {
  if (!pending.length) return null
  return (
    <div className="mt-5 rounded-2xl border border-warn/40 bg-card p-5">
      <h3 className="font-semibold">{t('admin.pendingTitle')} ({pending.length})</h3>
      <p className="mt-1 text-[13px] text-ink2">{t('admin.pendingNote')}</p>
      <div className="mt-3 space-y-2">
        {pending.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-elevated px-4 py-3 text-[14px]">
            <span className="font-semibold">{p.business}</span>
            <span className="text-ink2">{p.owner} · {p.email}</span>
            <span className="text-ink2">{p.mode}{p.phone ? ` · ${p.phone}` : ''}</span>
            <span className="ml-auto text-[12px] text-ink2">{formatDate(p.created_at)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function AddClientModal({ open, onClose, onCreated, onPending }) {
  const [name, setName] = useState('')
  const [owner, setOwner] = useState('')
  const [email, setEmail] = useState('')
  const [mode, setMode] = useState('restaurant')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(null) // pending record, or created client (live mode)
  const reset = () => { setName(''); setOwner(''); setEmail(''); setMode('restaurant'); setPhone(''); setError(''); setBusy(false); setSaved(null) }
  const close = () => { reset(); onClose() }
  const submit = async () => {
    setError('')
    if (!name.trim()) { setError(t('common.required')); return }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError(t('auth.invalidEmail')); return }
    const now = new Date().toISOString()
    if (isDemo() || !BACKEND_CONFIGURED) {
      // Demo / offline: create the client locally — it appears in the list.
      const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'demo-client'
      onCreated({
        id: `demo-${Date.now()}`, name: name.trim(), slug, mode, owner_name: owner.trim(),
        owner_email: email.trim(), email: email.trim(), status: 'trial', is_demo: true,
        trial_ends_at: new Date(Date.now() + 7 * 86400000).toISOString(), subscription_ends_at: null,
        last_seen_at: now, orders_count: 0, revenue: 0,
        phone: phone.trim(), whatsapp: phone.trim().replace(/\D/g, ''), address: '',
        created_at: now, settings: { features: {} },
        counts: { orders: 0, products: 0, customers: 0, staff: 0, students: 0 },
      })
      close()
      return
    }
    // Live: create a REAL client via admin_create_business (migration 012) —
    // auth user + business row + 7-day trial, temp password shown once.
    const tok = liveAdminToken()
    if (!tok) { setError(t('admin.sessionExpired')); return }
    setBusy(true)
    try {
      const res = await rpc.adminCreateBusiness({
        p_token: tok, p_business_name: name.trim(), p_owner_name: owner.trim(),
        p_email: email.trim(), p_mode: mode, p_phone: phone.trim() || null,
      })
      if (!res?.ok || !res?.business_id) throw new Error('create_failed')
      const client = normalizeClient({
        id: res.business_id, name: res.name, slug: res.slug, mode: res.mode,
        email: res.email, owner_email: res.email, status: res.status || 'trial',
        trial_ends_at: res.trial_ends_at || null, subscription_ends_at: null,
        last_seen_at: null, orders_count: 0, revenue: 0,
        phone: res.phone || phone.trim(), whatsapp: (res.phone || phone.trim()).replace(/\D/g, ''),
        address: '', created_at: res.created_at || now,
        counts: { orders: 0, products: 0, customers: 0, staff: 0, students: 0 },
      })
      onCreated(client)
      setSaved({ created: true, ...res })
    } catch (e) {
      const msg = String(e?.message || '')
      // The create RPC (or the Vault service-role key it needs) is not live
      // yet: save the details as a pending record instead of faking success.
      if (msg.includes('service_key_not_configured') || msg.includes('PGRST202') || msg.includes('Could not find the function')) {
        const rec = { id: `pending-${Date.now()}`, business: name.trim(), owner: owner.trim(), email: email.trim(), mode, phone: phone.trim(), created_at: now }
        onPending(rec)
        setSaved(rec)
      } else if (msg.includes('auth_api_error_422') || msg.includes('already registered') || msg.includes('duplicate')) {
        setError(t('admin.createEmailExists'))
      } else if (msg.includes('invalid_email')) {
        setError(t('auth.invalidEmail'))
      } else if (msg.includes('invalid_mode')) {
        setError(t('admin.createInvalidMode'))
      } else {
        setError(t('admin.createFailed'))
      }
    } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={close} title={t('admin.addClientTitle')}
      footer={saved
        ? <Button onClick={close}>{t('demo.gotIt')}</Button>
        : <>
          <Button variant="secondary" onClick={close}>{t('common.cancel')}</Button>
          <Button onClick={submit} loading={busy}>{t('admin.createClient')}</Button>
        </>}>
      {saved?.created ? (
        <div>
          <p className="text-[14px] font-semibold text-limetext">{t('admin.clientCreatedLive')}</p>
          <p className="mt-2 text-[14px] text-ink2">
            {saved.name} · {saved.email} · {saved.mode} · {t('admin.trialEnds')} {formatDate(saved.trial_ends_at)}
          </p>
          <p className="mt-3 rounded-lg border border-lime/30 bg-lime/10 p-3 text-[13px] font-semibold text-limetext">
            {t('admin.tempPasswordShownOnce')} <span className="mono">{saved.temp_password}</span> — {t('admin.shownOnceOnly')}
            <button type="button" className="ml-2 cursor-pointer underline" onClick={() => { navigator.clipboard?.writeText(saved.temp_password).catch(() => {}); pushToast(t('common.copied')) }}>{t('common.copy')}</button>
          </p>
          <p className="mt-2 text-[12px] text-ink2">{t('admin.tempPasswordNote')}</p>
        </div>
      ) : saved ? (
        <div>
          <p className="text-[14px] text-ink2">{t('admin.pendingNote')}</p>
          <p className="mt-3 rounded-lg bg-elevated p-3 text-[13px] text-ink">
            {saved.business} · {saved.owner} · {saved.email} · {saved.mode}{saved.phone ? ` · ${saved.phone}` : ''}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <Field label={t('admin.businessName')}><TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Ali's Cafe" /></Field>
          <Field label={t('admin.ownerName')}><TextInput value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Ali Raza" /></Field>
          <Field label={t('admin.email')}><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></Field>
          <Field label={t('admin.businessType')}>
            <Select value={mode} onChange={(e) => setMode(e.target.value)}>
              {MODE_KEYS.map((k) => <option key={k} value={k}>{t(`modes.${k}`)}</option>)}
            </Select>
          </Field>
          <Field label={t('admin.phone')}><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" /></Field>
          {error && <p className="text-[13px] font-medium text-bad" role="alert">{error}</p>}
        </div>
      )}
    </Modal>
  )
}

function ClientDetail({ client, onBack, onUpdate, onDetail, sessionActivity: sessionActivityProp }) {
  const [confirm, setConfirm] = useState(null) // 'freeze' | 'suspend'
  const [password, setPassword] = useState('')
  const [pin, setPin] = useState('')
  const [shown, setShown] = useState(null) // {kind, value}
  const [resetBusy, setResetBusy] = useState(false)
  const [subDate, setSubDate] = useState(client.subscription_ends_at || '')
  const [features, setFeatures] = useState({})
  const [detail, setDetail] = useState(null) // live admin_business_detail (counts + settings + activity)
  const [detailError, setDetailError] = useState('')
  // Switching directly from one client to another keeps this component
  // mounted — reset per-client form state when the client changes.
  useEffect(() => {
    setPassword(''); setPin(''); setShown(null); setConfirm(null)
    setSubDate(client.subscription_ends_at || '')
    setDetail(null); setDetailError('')
    // Feature toggles start from the client's REAL settings — never all-on
    // by default. Live: admin_business_detail.settings.features; demo: the
    // demo business settings carried on the client record.
    setFeatures({ ...(client.settings?.features || {}) })
    const tok = liveAdminToken()
    if (!tok) return undefined
    let alive = true
    rpc.adminBusinessDetail({ p_token: tok, p_business_id: client.id })
      .then((d) => {
        if (!alive || !d?.business) return
        setDetail(d)
        setFeatures({ ...(d.business.settings?.features || {}) })
        onDetail({
          owner_email: d.business.email || client.owner_email,
          phone: d.business.phone || client.phone,
          whatsapp: d.business.whatsapp || client.whatsapp,
          address: d.business.address || client.address,
          counts: d.counts || client.counts,
          settings: d.business.settings || client.settings,
        })
      })
      .catch(() => { if (alive) setDetailError(t('admin.detailUnavailable')) })
    return () => { alive = false }
  }, [client.id])
  const p = presence(client.last_seen_at)
  const detailActivity = detail?.recent_activity || []
  // Per-client activity: live rows from admin_business_detail first, then
  // this session's own actions for this client (e.g. a freeze just done).
  const sessionActivity = (sessionActivityProp || []).filter((a) => a.business === client.name)
  const seen = new Set(detailActivity.map((a) => `${a.action}|${a.created_at}`))
  const clientActivity = [...detailActivity, ...sessionActivity.filter((a) => !seen.has(`${a.action}|${a.created_at}`))]
  const setAccess = async (status) => {
    const tok = liveAdminToken()
    if (tok) {
      try { await rpc.adminSetBusinessAccess({ p_token: tok, p_business_id: client.id, p_status: status }) }
      catch (e) { pushToast(e.message || 'Could not update access.'); return }
    }
    onUpdate({ status })
    pushToast(status === 'frozen' ? 'Business frozen — data NOT deleted.' : status === 'suspended' ? 'Business suspended — data NOT deleted.' : 'Business activated.')
  }
  const setClientPassword = async () => {
    if (password.length < 8) { pushToast('Password must be at least 8 characters.'); return }
    const tok = liveAdminToken()
    if (tok) {
      try { await rpc.adminSetClientPassword({ p_token: tok, p_business_id: client.id, p_password: password }) }
      catch (e) { pushToast(e.message || 'Could not reset the password.'); return }
    }
    setShown({ kind: 'password', value: password })
    setPassword('')
  }
  const setClientPin = async () => {
    if (!/^\d{6}$/.test(pin)) { pushToast('PIN must be exactly 6 digits.'); return }
    const tok = liveAdminToken()
    if (tok) {
      try { await rpc.adminSetPin({ p_token: tok, p_business_id: client.id, p_pin: pin }) }
      catch (e) { pushToast(e.message || 'Could not reset the PIN.'); return }
    }
    setShown({ kind: 'pin', value: pin })
    setPin('')
  }
  // Real reset — there is NO password-reset email RPC. The reset sets a
  // temporary password via the real admin_set_client_password RPC (live) and
  // shows it once; success/failure below comes from that real call, never
  // from a canned toast. Demo/offline has no email service either, so the
  // temporary password is set locally and shown once, like Set Password.
  const sendReset = async () => {
    if (resetBusy) return
    setResetBusy(true)
    try {
      const temp = tempPassword()
      const tok = liveAdminToken()
      if (tok) {
        await rpc.adminSetClientPassword({ p_token: tok, p_business_id: client.id, p_password: temp })
        setShown({ kind: 'password', value: temp })
        pushToast(t('admin.resetDone'))
      } else {
        setShown({ kind: 'password', value: temp })
        pushToast(t('admin.resetDemoDone'))
      }
    } catch (e) {
      pushToast(e.message || t('admin.resetFailed'))
    } finally { setResetBusy(false) }
  }
  const saveFeatures = async () => {
    const tok = liveAdminToken()
    if (tok) {
      try { await rpc.adminUpdateBusinessSettings({ p_token: tok, p_business_id: client.id, p_settings: { features } }) }
      catch (e) { pushToast(e.message || 'Could not save features.'); return }
    }
    // Demo/offline: keep the toggles on the client record so they survive
    // leaving and re-opening the detail view.
    onDetail({ settings: { ...(client.settings || {}), features } })
    pushToast(t('common.saved'))
  }
  return (
    <div>
      <Button variant="secondary" size="s" onClick={onBack}>← {t('common.back')}</Button>
      <div className="mt-3 rounded-2xl border border-line bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">{client.name} {client.is_demo && <span className="ml-1 rounded-full bg-lime/15 px-2 py-0.5 text-[11px] font-bold text-limetext">{t('admin.demoBadge')}</span>}</h2>
            <p className="text-[13px] text-ink2">{client.slug} · {client.mode} · {client.owner_email}</p>
            <p className="mt-1 text-[13px] text-ink2">{client.phone} · {client.whatsapp} · {client.address}</p>
            <p className="mt-1 text-[13px] text-ink2">Created {formatDate(client.created_at)} · Last seen {p.label} ({client.last_seen_at ? formatDate(client.last_seen_at) : 'never'})</p>
          </div>
          <StatusPill tone={STATUS_TONE[client.status] || 'grey'}>{client.status}</StatusPill>
        </div>
        <div className="mt-4 grid grid-cols-5 gap-2 text-center">
          {Object.entries(client.counts || {}).map(([k, v]) => (
            <div key={k} className="rounded-lg bg-elevated p-2"><div className="tabular text-lg font-bold">{v}</div><div className="text-[11px] capitalize text-ink2">{k}</div></div>
          ))}
        </div>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-card p-5">
          <h3 className="font-semibold">Access control</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="s" variant="secondary" onClick={() => setAccess('trial')}>{t('admin.setTrial')}</Button>
            <Button size="s" onClick={() => setAccess('active')}>{t('admin.activate')}</Button>
            <Button size="s" variant="danger" onClick={() => setConfirm('freeze')}>{t('admin.freeze')}</Button>
            <Button size="s" variant="danger" onClick={() => setConfirm('suspend')}>{t('admin.suspend')}</Button>
          </div>
          <h3 className="mt-5 font-semibold">{t('admin.setSubscription')}</h3>
          <div className="mt-2 flex gap-2">
            <TextInput type="date" value={subDate} onChange={(e) => setSubDate(e.target.value)} />
            <Button size="s" onClick={async () => {
              const tok = liveAdminToken()
              if (tok) {
                try { await rpc.adminSetSubscription({ p_token: tok, p_business_id: client.id, p_subscription_ends_at: subDate ? new Date(subDate).toISOString() : null }) }
                catch (e) { pushToast(e.message || 'Could not save subscription.'); return }
              }
              onUpdate({ subscription_ends_at: subDate }); pushToast(t('common.saved'))
            }}>{t('common.save')}</Button>
          </div>
          <h3 className="mt-5 font-semibold">{t('admin.featuresForClient')}</h3>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {FEATURE_FLAGS.map((flag) => (
              <div key={flag} className="flex items-center justify-between rounded-lg bg-elevated px-3 py-2 text-[13px]">
                <span className="capitalize">{flag.replace(/_/g, ' ')}</span>
                <Toggle checked={features[flag] !== false} label={flag} onChange={(v) => setFeatures((f) => ({ ...f, [flag]: v }))} />
              </div>
            ))}
          </div>
          <Button size="s" variant="secondary" className="mt-2" onClick={saveFeatures}>{t('common.save')}</Button>
        </div>
        <div className="rounded-2xl border border-line bg-card p-5">
          <h3 className="font-semibold">{t('admin.credentials')}</h3>
          <p className="mt-1 text-[13px] text-ink2">Username: <span className="mono font-semibold text-ink">{client.owner_email}</span></p>
          <div className="mt-3 space-y-3">
            <div className="flex gap-2">
              <TextInput type="password" placeholder="New password (min 8 chars)" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button size="s" className="shrink-0 whitespace-nowrap" onClick={setClientPassword}>{t('admin.setPassword')}</Button>
            </div>
            <div className="flex gap-2">
              <TextInput inputMode="numeric" maxLength={6} placeholder="New 6-digit PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
              <Button size="s" className="shrink-0 whitespace-nowrap" onClick={setClientPin}>{t('admin.setPin')}</Button>
            </div>
            {shown && (
              <p className="rounded-lg bg-lime/10 border border-lime/30 p-3 text-[13px] font-semibold text-limetext">
                {shown.kind === 'password' ? t('admin.passwordShownOnce') : t('admin.pinShownOnceAdmin')} <span className="mono">{shown.value}</span> — shown once only.
                <button type="button" className="ml-2 cursor-pointer underline" onClick={() => { navigator.clipboard?.writeText(shown.value).catch(() => {}); pushToast(t('common.copied')) }}>{t('common.copy')}</button>
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="s" onClick={() => { const tok = liveAdminToken(); if (!tok) { pushToast('Login-as-client needs the service-role key in Supabase Vault.'); return } rpc.adminLoginAsClient({ p_token: tok, p_business_id: client.id }).then((r) => { const link = r?.action_link || r?.url; if (link) window.open(link, '_blank'); else pushToast('Login-as-client needs the service-role key in Supabase Vault.') }).catch(() => pushToast('Login-as-client needs the service-role key in Supabase Vault.')) }}>{t('admin.loginAsClient')}</Button>
              <Button variant="secondary" size="s" loading={resetBusy} onClick={sendReset}>{t('admin.sendReset')}</Button>
            </div>
          </div>
          <h3 className="mt-5 font-semibold">{t('admin.activity')}</h3>
          {detailError && <p className="mt-1 text-[13px] text-ink2">{detailError}</p>}
          {clientActivity.length === 0 && !detailError && <p className="mt-1 text-[13px] text-ink2">{t('admin.noActivityForClient')}</p>}
          {clientActivity.length > 0 && (
            <div className="mt-2 space-y-2">
              {clientActivity.slice(0, 8).map((a, i) => (
                <div key={`${a.created_at}-${i}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-elevated px-3 py-2 text-[13px]">
                  <span className="rounded-full bg-card px-2 py-0.5 text-[12px] font-semibold">{a.action}</span>
                  <span className="text-ink2">{a.detail && typeof a.detail === 'object' ? JSON.stringify(a.detail) : (a.detail || '')}</span>
                  <span className="ml-auto text-[12px] text-ink2">{formatDate(a.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <ConfirmModal open={confirm === 'freeze'} onClose={() => setConfirm(null)} onConfirm={() => setAccess('frozen')}
        title={t('admin.freeze')} body={t('admin.freezeConfirm')} confirmLabel={t('admin.freeze')} danger />
      <ConfirmModal open={confirm === 'suspend'} onClose={() => setConfirm(null)} onConfirm={() => setAccess('suspended')}
        title={t('admin.suspend')} body={t('admin.suspendConfirm')} confirmLabel={t('admin.suspend')} danger />
    </div>
  )
}

function AdminReports({ clients, totalRevenue, onlineNow }) {
  const list = clients || []
  const avgRevenue = Math.round(totalRevenue / Math.max(1, list.length))
  return (
    <div>
      <h2 className="text-xl font-semibold">{t('admin.tabReports')}</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total revenue (all time)" icon={<Icon.wallet size={18} />} value={totalRevenue} money />
        <StatCard label="Average revenue per client" icon={<Icon.trending size={18} />} value={avgRevenue} money />
        <StatCard label={t('admin.ordersCount')} icon={<Icon.receipt size={18} />} value={list.reduce((a, c) => a + (c.orders_count || 0), 0)} />
        <StatCard label={t('admin.onlineNow')} icon={<Icon.wifi size={18} />} value={onlineNow} />
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-card p-5">
          <h3 className="font-semibold">Revenue share by business</h3>
          {list.map((c) => {
            const share = totalRevenue > 0 ? (c.revenue || 0) / totalRevenue : 0
            return (
              <div key={c.id} className="mt-3">
                <div className="flex justify-between text-[14px]"><span>{c.name}</span><span className="tabular font-bold">{formatMoney(c.revenue || 0)}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-elevated"><div className="grow-x h-full rounded-full bg-lime" style={{ width: `${Math.round(share * 100)}%` }} /></div>
              </div>
            )
          })}
          {list.length === 0 && <p className="mt-2 text-ink2">No clients yet.</p>}
        </div>
        <div className="rounded-2xl border border-line bg-card p-5">
          <h3 className="font-semibold">Revenue by business</h3>
          <BarChart data={[...list].sort((a, b) => (b.revenue || 0) - (a.revenue || 0)).slice(0, 6).map((c) => ({ label: c.name.split(' ')[0], value: c.revenue || 0 }))} />
        </div>
      </div>
      <div className="mt-4">
        <Table
          columns={[
            { key: 'name', label: 'Business' },
            { key: 'mode', label: 'Mode' },
            { key: 'orders', label: t('admin.ordersCount'), numeric: true, render: (r) => r.orders_count ?? '…' },
            { key: 'revenue', label: t('admin.revenue'), numeric: true, render: (r) => formatMoney(r.revenue || 0) },
          ]}
          rows={clients || []}
        />
      </div>
    </div>
  )
}

function AdminActivity({ activity, clients }) {
  const rows = activity || []
  return (
    <div>
      <h2 className="text-xl font-semibold">{t('admin.tabActivity')}</h2>
      {rows.length === 0 && <EmptyState art="data" title="No admin activity yet" body="Admin actions will appear here." />}
      {rows.length > 0 && (
      <div className="mt-4 space-y-2">
        {rows.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card px-4 py-3 text-[14px]">
            <span className="font-semibold">{a.business}</span>
            <span className="rounded-full bg-elevated px-2 py-0.5 text-[12px] font-semibold">{a.action}</span>
            <span className="text-ink2">{a.detail}</span>
            <span className="ml-auto text-[12px] text-ink2">{formatDate(a.created_at)}</span>
          </div>
        ))}
      </div>
      )}
    </div>
  )
}

function AdminSettings({ onLogout, authConfigured }) {
  let username = 'admin'
  try { username = sessionStorage.getItem('zyam_admin_username') || 'admin' } catch { /* ignore */ }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('admin.adminAccount')}</h3>
        <p className="mt-2 text-[14px] text-ink2">Username: <b className="text-ink">{username}</b> · Role: {t('admin.roleMaster')} · Token-based session</p>
        <Button variant="secondary" className="mt-4" onClick={onLogout}>{t('common.logout')}</Button>
      </div>
      <div className="rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('admin.serviceKey')}</h3>
        <p className="mt-2 text-[14px] text-ink2">{authConfigured === true ? t('admin.serviceKeyConfigured') : authConfigured === false ? t('admin.serviceKeyMissing') : t('admin.serviceKeyUnknown')}</p>
        <p className="mt-3 rounded-lg bg-elevated p-3 text-[13px] text-ink2">{t('admin.securityNote')}</p>
        <p className="mt-3 rounded-lg bg-elevated p-3 text-[13px] text-ink2">{t('admin.presenceNote')}</p>
      </div>
    </div>
  )
}
