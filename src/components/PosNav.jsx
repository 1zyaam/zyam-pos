// PosNav — POS top bar + navigation.
// Tabs depend on business.settings.features (missing settings = all on) and
// on mode: school/academy get Students/Fees/Teachers, other modes get the
// full POS set (Billing, Tables, KOT, Inventory, Customers, Staff, Deals…).
// Mobile: the same links as a scrollable bottom nav.
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { MODES } from '../lib/modes'

const POS_TABS = [
  { key: 'dashboard', label: 'Dashboard', href: '#/pos', feature: null },
  { key: 'billing', label: 'Billing', href: '#/pos/billing', feature: 'billing' },
  { key: 'tables', label: 'Tables', href: '#/pos/tables', feature: 'tables' },
  { key: 'kot', label: 'KOT', href: '#/pos/kot', feature: 'kot' },
  { key: 'inventory', label: 'Inventory', href: '#/pos/inventory', feature: 'inventory' },
  { key: 'customers', label: 'Customers', href: '#/pos/customers', feature: 'customers' },
  { key: 'staff', label: 'Staff', href: '#/pos/staff', feature: 'staff' },
  { key: 'deals', label: 'Deals', href: '#/pos/deals', feature: 'deals' },
  { key: 'reports', label: 'Reports', href: '#/pos/reports', feature: 'reports' },
  { key: 'accounts', label: 'Accounts', href: '#/pos/accounts', feature: 'accounts' },
  { key: 'settings', label: 'Settings', href: '#/pos/settings', feature: null },
]

const SCHOOL_TABS = [
  { key: 'dashboard', label: 'Dashboard', href: '#/pos', feature: null },
  { key: 'students', label: 'Students', href: '#/pos/students', feature: null },
  { key: 'fees', label: 'Fees', href: '#/pos/fees', feature: null },
  { key: 'teachers', label: 'Teachers', href: '#/pos/teachers', feature: null },
  { key: 'reports', label: 'Reports', href: '#/pos/reports', feature: 'reports' },
  { key: 'accounts', label: 'Accounts', href: '#/pos/accounts', feature: 'accounts' },
  { key: 'settings', label: 'Settings', href: '#/pos/settings', feature: null },
]

function isActive(hash, href) {
  if (href === '#/pos') return hash === '#/pos' || hash === '#/pos/' || hash === ''
  return hash.startsWith(href)
}

export default function PosNav({ business, businesses, onSwitchBusiness, pinSession }) {
  const [, setHash] = useState(window.location.hash || '#/pos')

  useEffect(() => {
    const onHash = () => setHash(window.location.hash || '#/pos')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const hash = window.location.hash || '#/pos'
  const isSchool = business?.mode === 'school' || business?.mode === 'academy'
  const features = business?.settings?.features
  const allTabs = isSchool ? SCHOOL_TABS : POS_TABS
  const tabs = allTabs.filter((t) => {
    if (!t.feature) return true
    if (!features) return true // settings missing = all features on
    return features[t.feature] !== false
  })
  const modeLabel = (MODES.find((m) => m.key === business?.mode)?.label) || business?.mode || 'POS'

  async function logout() {
    try { await supabase.auth.signOut() } catch { /* ignore */ }
    sessionStorage.removeItem('zyam_pin_session')
    sessionStorage.removeItem('zyam_pin_token')
    window.location.hash = '#/login'
  }

  // Business switcher — an owner with several businesses (e.g. Ali's Cafe
  // + Bright Future School) picks which one this POS shows. The choice is
  // persisted by useBusiness; the default is the oldest business.
  const showSwitcher = !pinSession && Array.isArray(businesses) && businesses.length > 1

  const linkCls = (href) =>
    isActive(hash, href)
      ? 'shrink-0 rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink'
      : 'shrink-0 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 hover:border-lime/50'

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/10 bg-midnight/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <a href="#/pos" className="flex h-10 w-10 items-center justify-center rounded-2xl bg-lime font-display text-xl font-extrabold text-ink">Z</a>
          <div className="min-w-0">
            <div className="truncate font-display text-lg font-extrabold leading-tight">{business?.name || 'ZYAM POS'}</div>
            <div className="text-xs text-white/50">
              {modeLabel}
              {pinSession ? ' · PIN session (read-only billing)' : ''}
            </div>
          </div>
          {showSwitcher && (
            <label className="flex items-center gap-2 text-xs font-semibold text-white/60">
              Business
              <select
                value={business?.id || ''}
                onChange={(e) => onSwitchBusiness && onSwitchBusiness(e.target.value)}
                className="max-w-44 rounded-full border border-white/20 bg-midnight-soft px-3 py-2 text-sm font-semibold text-white outline-none focus:border-lime/60"
              >
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </label>
          )}
          <button onClick={logout} className="ml-auto rounded-full border border-white/20 px-4 py-2 text-sm font-semibold hover:border-lime/60">
            Logout
          </button>
        </div>
        <nav className="mx-auto hidden max-w-6xl gap-2 overflow-x-auto px-4 pb-3 md:flex">
          {tabs.map((t) => (
            <a key={t.key} href={t.href} className={linkCls(t.href)}>{t.label}</a>
          ))}
        </nav>
      </header>

      {/* Mobile bottom nav — same links, scrollable */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex gap-2 overflow-x-auto border-t border-white/10 bg-midnight/95 px-3 py-2 backdrop-blur md:hidden">
        {tabs.map((t) => (
          <a key={t.key} href={t.href} className={linkCls(t.href)}>{t.label}</a>
        ))}
      </nav>
      <div className="h-14 md:hidden" aria-hidden />
    </>
  )
}
