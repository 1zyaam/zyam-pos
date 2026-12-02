// PosNav — POS top bar + navigation.
// Tabs depend on business.settings.features (missing settings = all on) and
// on mode: school/academy get Students/Fees/Teachers, other modes get the
// full POS set (Billing, Tables, KOT, Inventory, Customers, Staff, Deals…).
// Mobile: the same links as a scrollable bottom nav.
// Language (i18n, 2026-12-02): all labels go through t(); the nav
// re-renders on language toggle via useLang().
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { MODES } from '../lib/modes'
import { useLang } from '../lib/i18n'
import { Icon } from './icons'

const POS_TABS = [
  { key: 'dashboard', labelKey: 'nav.dashboard', href: '#/pos', feature: null, icon: 'dashboard' },
  { key: 'billing', labelKey: 'nav.billing', href: '#/pos/billing', feature: 'billing', icon: 'receipt' },
  { key: 'orders', labelKey: 'nav.orders', href: '#/pos/orders', feature: 'billing', icon: 'layers' },
  { key: 'tables', labelKey: 'nav.tables', href: '#/pos/tables', feature: 'tables', icon: 'table' },
  { key: 'kot', labelKey: 'nav.kot', href: '#/pos/kot', feature: 'kot', icon: 'kot' },
  { key: 'inventory', labelKey: 'nav.inventory', href: '#/pos/inventory', feature: 'inventory', icon: 'box' },
  { key: 'customers', labelKey: 'nav.customers', href: '#/pos/customers', feature: 'customers', icon: 'users' },
  { key: 'staff', labelKey: 'nav.staff', href: '#/pos/staff', feature: 'staff', icon: 'user' },
  { key: 'deals', labelKey: 'nav.deals', href: '#/pos/deals', feature: 'deals', icon: 'tag' },
  { key: 'reports', labelKey: 'nav.reports', href: '#/pos/reports', feature: 'reports', icon: 'chart' },
  { key: 'accounts', labelKey: 'nav.accounts', href: '#/pos/accounts', feature: 'accounts', icon: 'wallet' },
  { key: 'settings', labelKey: 'nav.settings', href: '#/pos/settings', feature: null, icon: 'gear' },
]

const SCHOOL_TABS = [
  { key: 'dashboard', labelKey: 'nav.dashboard', href: '#/pos', feature: null, icon: 'dashboard' },
  { key: 'students', labelKey: 'nav.students', href: '#/pos/students', feature: null, icon: 'grad' },
  { key: 'fees', labelKey: 'nav.fees', href: '#/pos/fees', feature: null, icon: 'money' },
  { key: 'teachers', labelKey: 'nav.teachers', href: '#/pos/teachers', feature: null, icon: 'chalk' },
  { key: 'reports', labelKey: 'nav.reports', href: '#/pos/reports', feature: 'reports', icon: 'chart' },
  { key: 'accounts', labelKey: 'nav.accounts', href: '#/pos/accounts', feature: 'accounts', icon: 'wallet' },
  { key: 'settings', labelKey: 'nav.settings', href: '#/pos/settings', feature: null, icon: 'gear' },
]

function isActive(hash, href) {
  if (href === '#/pos') return hash === '#/pos' || hash === '#/pos/' || hash === ''
  return hash.startsWith(href)
}

export default function PosNav({ business, businesses, onSwitchBusiness, pinSession }) {
  const [, setHash] = useState(window.location.hash || '#/pos')
  const { t } = useLang()

  useEffect(() => {
    const onHash = () => setHash(window.location.hash || '#/pos')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const hash = window.location.hash || '#/pos'
  const isSchool = business?.mode === 'school' || business?.mode === 'academy'
  const features = business?.settings?.features
  const allTabs = isSchool ? SCHOOL_TABS : POS_TABS
  const tabs = allTabs.filter((tab) => {
    if (!tab.feature) return true
    if (!features) return true // settings missing = all features on
    return features[tab.feature] !== false
  })
  // Business-mode label: translated when the mode has a dict key, else the
  // English label from lib/modes (data fallback, never a raw key).
  const modeKey = `mode.${business?.mode || ''}`
  const modeLabel = t(modeKey) !== modeKey
    ? t(modeKey)
    : (MODES.find((m) => m.key === business?.mode)?.label) || business?.mode || 'POS'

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

  // Pulso motion polish: .nav-link cross-fades the active pill and lifts
  // the icon on hover. Layout and tabs are unchanged.
  const linkCls = (href) =>
    isActive(hash, href)
      ? 'nav-link flex shrink-0 items-center gap-1.5 rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink'
      : 'nav-link flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 hover:border-lime/50'

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/10 bg-midnight/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <a href="#/pos" className="flex h-10 w-10 items-center justify-center rounded-2xl bg-lime font-display text-xl font-extrabold text-ink">Z</a>
          <div className="min-w-0">
            <div className="truncate font-display text-lg font-extrabold leading-tight">{business?.name || 'ZYAM POS'}</div>
            <div className="text-xs text-white/50">
              {modeLabel}
              {pinSession ? ` · ${t('nav.pin_session')}` : ''}
            </div>
          </div>
          {showSwitcher && (
            <label className="flex items-center gap-2 text-xs font-semibold text-white/60">
              {t('nav.business')}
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
          <button onClick={logout} className="nav-link ml-auto flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold hover:border-lime/60">
            <Icon name="logout" size={16} />
            {t('nav.logout')}
          </button>
        </div>
        <nav className="mx-auto hidden max-w-6xl gap-2 overflow-x-auto px-4 pb-3 md:flex">
          {tabs.map((tab) => (
            <a key={tab.key} href={tab.href} className={linkCls(tab.href)}>
              <Icon name={tab.icon} size={16} />
              {t(tab.labelKey)}
            </a>
          ))}
        </nav>
      </header>

      {/* Mobile bottom nav — same links, scrollable */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex gap-2 overflow-x-auto border-t border-white/10 bg-midnight/95 px-3 py-2 backdrop-blur md:hidden">
        {tabs.map((tab) => (
          <a key={tab.key} href={tab.href} className={linkCls(tab.href)}>
            <Icon name={tab.icon} size={16} />
            {t(tab.labelKey)}
          </a>
        ))}
      </nav>
      <div className="h-14 md:hidden" aria-hidden />
    </>
  )
}
