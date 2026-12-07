// ZYAM POS v2 — PosNav: sidebar (248px desktop) / icon rail (64px tablet) / bottom nav (phone).
// Business switcher pinned at top, theme toggle, Ctrl+K, offline indicator, logout.
// Tabs hidden in real time when the matching feature flag is false.
import { useEffect, useState } from 'react'
import { t } from '../lib/i18n/index.js'
import { tabsForMode, isPhxNavEnabled } from '../lib/modes.js'
import { usePhxStore } from '../lib/phoenix.js'
import { Icon } from './icons.jsx'
import { wipeTheme } from '../theme/theme.js'
import { useOnline } from '../hooks/index.js'
import { queueCount, onQueueChange, isOnline } from '../lib/offline.js'
import { supabase } from '../lib/supabase.js'
import { endDemoSession, isDemo } from '../lib/demo.js'
import { LogoMark } from './chrome.jsx'
import { Badge } from './Table.jsx'

const TAB_ICONS = {
  dashboard: Icon.home, billing: Icon.cart, orders: Icon.receipt, tables: Icon.table,
  kot: Icon.kitchen, inventory: Icon.box, customers: Icon.users, staff: Icon.user,
  deals: Icon.tag, reports: Icon.chart, accounts: Icon.wallet, expenses: Icon.wallet, settings: Icon.settings,
  students: Icon.grad, fees: Icon.wallet, teachers: Icon.book,
  // 19-mode hubs + Academy + Restaurant System Two.
  perfume: Icon.bottle, quick_sale: Icon.zap, hotel: Icon.home, gym: Icon.zap,
  clinic: Icon.plus, laboratory: Icon.flask, distributor: Icon.truck,
  auto_moto: Icon.car, small_business: Icon.box, academy: Icon.grad, system2: Icon.cart,
}

// ZYAM POS v4 — Customize POS menu (store.customize.posMenu, saved by
// Customize.jsx) mapped onto sidebar entries. posMenu ids that have NO
// sidebar entry (shift, delivery) cannot be applied here — there is no
// shift or delivery page/route to show or hide. Entries not listed in
// posMenu keep their default place and label.
const TAB_POS_MENU_ID = {
  dashboard: 'dashboard', billing: 'register', orders: 'orders',
  customers: 'customers', reports: 'reports', settings: 'settings',
}
const PHX_POS_MENU_ID = {
  'phx-today': 'dashboard', 'phx-reports': 'reports', 'phx-udhaar': 'udhaar',
  'phx-menu': 'menu', 'phx-customize': 'customize', 'phx-orders': 'orders',
  'phx-orders-new': 'orders', 'phx-counter': 'register',
}
const posMenuEntry = (posMenu, id) => (posMenu || []).find((m) => m.id === id)
const posMenuIndex = (posMenu, id) => {
  const i = (posMenu || []).findIndex((m) => m.id === id)
  return i === -1 ? Number.MAX_SAFE_INTEGER : i
}
/** Hide entries whose posMenu row is switched off; order the mapped ones
 *  by their posMenu position, unmapped entries keep their relative order
 *  after them. Returns items unchanged when no posMenu is saved. */
function applyPosMenu(items, idOf, posMenu) {
  if (!posMenu || posMenu.length === 0) return items
  const visible = items.filter((it) => {
    const entry = posMenuEntry(posMenu, idOf(it))
    return !entry || entry.shown !== false
  })
  const mapped = visible.filter((it) => posMenuEntry(posMenu, idOf(it)))
  const unmapped = visible.filter((it) => !posMenuEntry(posMenu, idOf(it)))
  mapped.sort((a, b) => posMenuIndex(posMenu, idOf(a)) - posMenuIndex(posMenu, idOf(b)))
  return [...mapped, ...unmapped]
}
/** Renamed label from Customize POS menu, if the customer renamed it. */
function posMenuLabel(posMenu, id, fallback) {
  const entry = posMenuEntry(posMenu, id)
  return entry && entry.name ? entry.name : fallback
}

// ZYAM POS v4 — Phoenix nav section (Admin-menu groups from PHOENIX-ANALYSIS.md).
// id = tab id returned by routeToTab; labelKey = phx.nav.<key>; route = hash route.
const PHX_NAV_GROUPS = [
  { id: 'overview', items: [
    { id: 'phx-today', labelKey: 'today', route: '#/pos/phx/today', icon: Icon.home },
    { id: 'phx-reports', labelKey: 'reports', route: '#/pos/phx/admin-reports', icon: Icon.chart },
    { id: 'phx-profit', labelKey: 'profit', route: '#/pos/phx/profit', icon: Icon.trending },
    { id: 'phx-alerts', labelKey: 'alerts', route: '#/pos/phx/alerts', icon: Icon.bell },
  ] },
  { id: 'sell', items: [
    { id: 'phx-rewards', labelKey: 'rewards', route: '#/pos/phx/rewards', icon: Icon.star },
    { id: 'phx-deals', labelKey: 'deals', route: '#/pos/phx/deals', icon: Icon.tag },
    { id: 'phx-website', labelKey: 'website', route: '#/pos/phx/website', icon: Icon.globe },
    { id: 'phx-whatsapp', labelKey: 'whatsapp', route: '#/pos/phx/whatsapp', icon: Icon.whatsapp },
  ] },
  { id: 'productsStock', items: [
    { id: 'phx-menu', labelKey: 'menu', route: '#/pos/phx/menu', icon: Icon.menu },
    { id: 'phx-inventory', labelKey: 'inventory', route: '#/pos/phx/inventory', icon: Icon.box },
    { id: 'phx-materials', labelKey: 'materials', route: '#/pos/phx/materials', icon: Icon.package },
    { id: 'phx-products', labelKey: 'products', route: '#/pos/phx/products', icon: Icon.grid },
  ] },
  { id: 'people', items: [
    { id: 'phx-staff', labelKey: 'staff', route: '#/pos/phx/admin-staff', icon: Icon.user },
    { id: 'phx-attendance', labelKey: 'attendance', route: '#/pos/phx/attendance', icon: Icon.clock },
    { id: 'phx-riders', labelKey: 'riders', route: '#/pos/phx/riders', icon: Icon.zap },
    { id: 'phx-udhaar', labelKey: 'udhaar', route: '#/pos/phx/udhaar', icon: Icon.users },
  ] },
  { id: 'money', items: [
    { id: 'phx-accounts', labelKey: 'accounts', route: '#/pos/phx/accounts', icon: Icon.wallet },
    { id: 'phx-accounting', labelKey: 'accounting', route: '#/pos/phx/accounting', icon: Icon.refresh },
    { id: 'phx-expenses', labelKey: 'expenses', route: '#/pos/phx/expenses', icon: Icon.wallet },
    { id: 'phx-payroll', labelKey: 'payroll', route: '#/pos/phx/payroll', icon: Icon.clock },
  ] },
  { id: 'safety', items: [
    { id: 'phx-radar', labelKey: 'radar', route: '#/pos/phx/radar', icon: Icon.shield },
    { id: 'phx-activity', labelKey: 'activity', route: '#/pos/phx/activity', icon: Icon.alert },
  ] },
  { id: 'business', items: [
    { id: 'phx-orders', labelKey: 'orders', route: '#/pos/phx/orders', icon: Icon.receipt },
    { id: 'phx-orders-new', labelKey: 'ordersNew', route: '#/pos/phx/orders/new', icon: Icon.plus },
    { id: 'phx-counter', labelKey: 'counter', route: '#/pos/phx/counter', icon: Icon.cart },
    { id: 'phx-outlets', labelKey: 'outlets', route: '#/pos/phx/outlets', icon: Icon.grid },
    { id: 'phx-partners', labelKey: 'partners', route: '#/pos/phx/partners', icon: Icon.users },
    { id: 'phx-suppliers', labelKey: 'suppliers', route: '#/pos/phx/suppliers', icon: Icon.box },
    { id: 'phx-customize', labelKey: 'customize', route: '#/pos/phx/customize', icon: Icon.edit },
    { id: 'phx-branches', labelKey: 'branches', route: '#/pos/phx/branches', icon: Icon.grid },
    { id: 'phx-settings', labelKey: 'settings', route: '#/pos/phx/admin-settings', icon: Icon.settings },
    { id: 'phx-backup', labelKey: 'backup', route: '#/pos/phx/backup', icon: Icon.download },
    { id: 'phx-profile', labelKey: 'profile', route: '#/pos/phx/profile', icon: Icon.user },
  ] },
]

export function PosNav({ business, businesses, onSwitchBusiness, theme, onThemeChange, route, openOrders = 0, lowStock = 0 }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [unsynced, setUnsynced] = useState(queueCount())
  const online = useOnline()
  useEffect(() => onQueueChange((q) => setUnsynced(q.length)), [])
  // Customer font choice (Settings → branding.font_family): applied here so
  // it covers every POS page, not just Settings. tokens.css reads
  // html[data-pos-font]; 'manrope' is the default (no attribute).
  useEffect(() => {
    const f = business?.branding?.font_family || 'manrope'
    if (f && f !== 'manrope') document.documentElement.dataset.posFont = f
    else delete document.documentElement.dataset.posFont
  }, [business?.branding?.font_family])
  const features = business?.settings?.features || {}
  // Customised POS menu (Customize.jsx saves it to store.customize.posMenu —
  // one shared menu, not per business). Read live so a save in Customize
  // re-orders / hides this sidebar without a reload.
  const { store: phxStore } = usePhxStore()
  const posMenu = phxStore?.customize?.posMenu || []
  const tabs = applyPosMenu(
    tabsForMode(business?.mode || 'restaurant', features),
    (tab) => TAB_POS_MENU_ID[tab.id] || tab.id, posMenu,
  )
  // COA-MANUAL: Expenses is ungated (not a feature flag) — always right
  // after Accounts, whatever the mode / customised menu does. Inserted here,
  // after applyPosMenu, so it can never be reordered or hidden by it.
  const expensesTab = { id: 'expenses', route: '#/pos/expenses', flag: null }
  const accountsIdx = tabs.findIndex((tb) => tb.id === 'accounts')
  const navTabs = accountsIdx >= 0
    ? [...tabs.slice(0, accountsIdx + 1), expensesTab, ...tabs.slice(accountsIdx + 1)]
    : [...tabs, expensesTab]
  const activeId = routeToTab(route)

  const logout = async () => {
    if (isDemo()) { endDemoSession(); window.location.hash = '#/'; window.location.reload(); return }
    try { sessionStorage.removeItem('zyam_pin_session'); sessionStorage.removeItem('zyam_pin_token') } catch { /* ignore */ }
    if (supabase) await supabase.auth.signOut()
    window.location.hash = '#/login'
  }

  const registerEntry = posMenuEntry(posMenu, 'register')
  const nav = (
    <nav className="flex flex-col gap-1 p-3" aria-label="Main">
      {registerEntry?.shown === false ? null : (
        <a href="#/pos/billing" className="pressable mb-2 flex h-11 items-center justify-center gap-2 rounded-lg bg-lime text-[15px] font-semibold text-limeink hover:bg-limehover active:scale-[0.97]">
          <Icon.plus size={18} /> {t('common.newOrder')}
        </a>
      )}
      {navTabs.map((tab) => {
        const Ico = TAB_ICONS[tab.id] || Icon.home
        const active = activeId === tab.id
        const badge = tab.id === 'orders' ? openOrders : tab.id === 'inventory' ? lowStock : 0
        return (
          <a key={tab.id} href={tab.route} onClick={() => setMobileOpen(false)}
            className={`group pressable flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium ${active ? 'bg-elevated text-ink' : 'text-ink2 hover:bg-elevated/60 hover:text-ink'}`}>
            {active && <span className="absolute left-0 h-6 w-1 rounded-r bg-lime" aria-hidden="true" />}
            <span className={`group-icon flex h-7 w-7 items-center justify-center rounded-full ${active ? 'bg-lime text-limeink' : 'bg-elevated text-ink2'}`}>
              <Ico size={16} />
            </span>
            <span className="relative flex-1 text-left">{posMenuLabel(posMenu, TAB_POS_MENU_ID[tab.id] || tab.id, t(`nav.${tab.id}`))}</span>
            {badge > 0 && <Badge count={badge} />}
          </a>
        )
      })}
      {/* ZYAM POS v4 — Phoenix section (additive; v3 tabs above untouched).
          Entries hide in real time when their feature flag is off, and follow
          the customised POS menu (order / visibility / rename) like the tabs. */}
      <div className="mt-4 border-t border-line pt-3">
        <div className="px-3 pb-1 text-[11px] font-bold tracking-wider text-ink3 uppercase">{t('phx.common.phoenixSection')}</div>
        {PHX_NAV_GROUPS.map((group) => {
          const items = applyPosMenu(
            group.items.filter((item) => isPhxNavEnabled(item.id, features)),
            (item) => PHX_POS_MENU_ID[item.id] || item.id, posMenu,
          )
          if (items.length === 0) return null
          return (
            <div key={group.id} className="mt-2">
              <div className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-ink3 uppercase">{t(`phx.navGroups.${group.id}`)}</div>
              {items.map((item) => {
                const Ico = item.icon
                const active = activeId === item.id
                return (
                  <a key={item.id} href={item.route} onClick={() => setMobileOpen(false)}
                    className={`group pressable relative flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium ${active ? 'bg-elevated text-ink' : 'text-ink2 hover:bg-elevated/60 hover:text-ink'}`}>
                    {active && <span className="absolute left-0 h-6 w-1 rounded-r bg-lime" aria-hidden="true" />}
                    <span className={`group-icon flex h-7 w-7 items-center justify-center rounded-full ${active ? 'bg-lime text-limeink' : 'bg-elevated text-ink2'}`}>
                      <Ico size={16} />
                    </span>
                    <span className="relative flex-1 text-left">{posMenuLabel(posMenu, PHX_POS_MENU_ID[item.id] || item.id, t(`phx.nav.${item.labelKey}`))}</span>
                  </a>
                )
              })}
            </div>
          )
        })}
      </div>
    </nav>
  )

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-line bg-rail lg:flex">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-4">
          <LogoMark size={36} />
          <div className="min-w-0">
            <div className="text-[15px] font-bold tracking-wide text-ink">ZYAM POS</div>
            <div className="truncate text-[12px] text-ink2">{business?.name || '—'}</div>
          </div>
        </div>
        <div className="border-b border-line px-3 py-2">
          <BusinessSwitcher business={business} businesses={businesses} onSwitch={onSwitchBusiness} />
        </div>
        <div className="relative flex-1 overflow-y-auto">{nav}</div>
        <div className="border-t border-line p-3">
          <TopBarActions theme={theme} onThemeChange={onThemeChange} online={online} unsynced={unsynced} onLogout={logout} compact={false} />
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-line bg-rail px-3 lg:hidden">
        <button type="button" aria-label="Menu" onClick={() => setMobileOpen(true)} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink">
          <Icon.menu size={20} />
        </button>
        <LogoMark size={32} />
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-bold text-ink">ZYAM POS</div>
          <div className="truncate text-[11px] text-ink2">{business?.name || '—'}</div>
        </div>
        <TopBarActions theme={theme} onThemeChange={onThemeChange} online={online} unsynced={unsynced} onLogout={logout} compact />
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="backdrop-in fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setMobileOpen(false)}>
          <div className="drawer-in-left absolute top-0 left-0 h-full w-[280px] overflow-y-auto bg-rail" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="font-bold text-ink">ZYAM POS</span>
              <button type="button" aria-label="Close menu" onClick={() => setMobileOpen(false)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink"><Icon.x size={18} /></button>
            </div>
            <div className="border-b border-line px-3 py-2">
              <BusinessSwitcher business={business} businesses={businesses} onSwitch={onSwitchBusiness} />
            </div>
            {nav}
          </div>
        </div>
      )}

      {/* Phone bottom nav: 5 most-used items */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around border-t border-line bg-rail px-1 py-1 lg:hidden">
        {tabs.filter((tb) => ['dashboard', 'billing', 'orders', 'inventory', 'settings'].includes(tb.id)).map((tab) => {
          const Ico = TAB_ICONS[tab.id] || Icon.home
          const active = activeId === tab.id
          return (
            <a key={tab.id} href={tab.route} className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium ${active ? 'text-lime' : 'text-ink2'}`}>
              <Ico size={20} />
              <span className="truncate">{t(`nav.${tab.id}`)}</span>
            </a>
          )
        })}
      </div>
    </>
  )
}

function BusinessSwitcher({ business, businesses, onSwitch }) {
  const [open, setOpen] = useState(false)
  if (!businesses || businesses.length <= 1) {
    return <div className="rounded-lg bg-elevated px-3 py-2 text-[13px] font-medium text-ink">{business?.name || '—'}</div>
  }
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(!open)} className="flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-elevated px-3 text-[13px] font-medium text-ink">
        <span className="truncate">{business?.name}</span>
        <Icon.chevronDown size={16} />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-11 z-50 overflow-hidden rounded-lg border border-line bg-modal shadow-xl">
          {businesses.map((b) => (
            <button key={b.id} type="button" onClick={() => { onSwitch(b.id); setOpen(false) }}
              className="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-[13px] text-ink hover:bg-elevated">
              <span className="truncate">{b.name}</span>
              {b.id === business?.id && <Icon.check size={15} className="text-lime" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function TopBarActions({ theme, onThemeChange, online, unsynced, onLogout, compact }) {
  return (
    <div className={`flex items-center ${compact ? 'gap-1' : 'justify-between gap-2'}`}>
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-semibold ${online ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn'}`}>
        {online ? <span className="live-dot" aria-hidden="true" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
        {online ? t('nav.online') : t('nav.offline')}
        {!online && unsynced > 0 ? ` · ${unsynced}` : ''}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Toggle theme" title="Toggle theme"
          onClick={(e) => { const next = theme === 'dark' ? 'light' : 'dark'; wipeTheme(next, e, onThemeChange) }}
          className="icon-anim flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink hover:bg-modal">
          <span key={theme} className="modal-pop inline-flex">{theme === 'dark' ? <Icon.sun size={18} /> : <Icon.moon size={18} />}</span>
        </button>
        {!compact && (
          <button type="button" onClick={onLogout} className="flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-elevated px-3 text-[13px] font-medium text-ink hover:bg-modal">
            <Icon.logout size={16} /> {t('common.logout')}
          </button>
        )}
        {compact && (
          <button type="button" aria-label="Log out" onClick={onLogout} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink hover:bg-modal">
            <Icon.logout size={18} />
          </button>
        )}
      </div>
    </div>
  )
}

// ZYAM POS v4 — Phoenix routes map to phx tab ids. Studio-only pages that
// share a nav item with an Admin page (reports / staff / customers / settings)
// highlight that shared tab.
const PHX_ROUTE_TO_TAB = {
  'today': 'phx-today', 'admin-reports': 'phx-reports', 'reports': 'phx-reports',
  'profit': 'phx-profit', 'alerts': 'phx-alerts', 'rewards': 'phx-rewards',
  'deals': 'phx-deals', 'website': 'phx-website', 'whatsapp': 'phx-whatsapp',
  'menu': 'phx-menu', 'inventory': 'phx-inventory', 'materials': 'phx-materials',
  'products': 'phx-products', 'admin-staff': 'phx-staff', 'staff': 'phx-staff',
  'attendance': 'phx-attendance', 'riders': 'phx-riders', 'udhaar': 'phx-udhaar',
  'customers': 'phx-udhaar', 'accounts': 'phx-accounts', 'accounting': 'phx-accounting',
  'expenses': 'phx-expenses', 'payroll': 'phx-payroll', 'radar': 'phx-radar',
  'activity': 'phx-activity', 'orders': 'phx-orders', 'orders/new': 'phx-orders-new',
  'counter': 'phx-counter', 'outlets': 'phx-outlets', 'partners': 'phx-partners',
  'suppliers': 'phx-suppliers', 'customize': 'phx-customize', 'branches': 'phx-branches',
  'admin-settings': 'phx-settings', 'settings': 'phx-settings', 'backup': 'phx-backup',
  'profile': 'phx-profile',
}

export function routeToTab(route) {
  const r = (route || '').split('?')[0]
  if (r === '#/pos' || r === '#pos' || r === '') return 'dashboard'
  const seg = r.replace(/^#\/?pos\//, '').replace(/^#\/?/, '')
  if (seg.startsWith('phx/')) {
    const key = seg.replace(/^phx\//, '')
    return PHX_ROUTE_TO_TAB[key] || 'phx-today'
  }
  // 19-mode hubs: #/pos/mode/<key> highlights that mode's sidebar tab.
  if (seg.startsWith('mode/')) return seg.replace(/^mode\//, '')
  if (seg === 'rest2') return 'system2'
  return seg || 'dashboard'
}

export function isOnlineNow() { return isOnline() }
