// ZYAM POS v3 — 19 modes exactly as the final prompt §5 lists them.
// Restaurant is ONE mode (the two restaurant systems differ only in the
// cashier/POS screen, not in the mode list).
export const MODES = [
  { key: 'restaurant' },
  { key: 'cafe' },
  { key: 'fast_food' },
  { key: 'retail' },
  { key: 'pharmacy' },
  { key: 'grocery' },
  { key: 'bakery' },
  { key: 'electronics' },
  { key: 'mobile_shop' },
  { key: 'clothing' },
  { key: 'shoes' },
  { key: 'cosmetics' },
  { key: 'hardware' },
  { key: 'bookshop' },
  { key: 'school' },
  { key: 'academy' },
  { key: 'salon' },
  { key: 'laundry' },
  { key: 'services' },
]
export const MODE_KEYS = MODES.map((m) => m.key)
export const SCHOOL_MODES = ['school', 'academy']
export const isSchoolMode = (mode) => SCHOOL_MODES.includes(mode)

export const FEATURE_FLAGS = [
  'billing', 'kot', 'tables', 'inventory', 'customers', 'udhaar', 'loyalty', 'deals',
  'staff', 'reports', 'accounts', 'appointments', 'leads', 'whatsapp_orders',
  'multi_branch', 'printer', 'website', 'ai_assistant',
]

// Only these flags gate actual tabs today (parity — same wiring state, not new wiring).
// Worker D (2026-12-04): 15 of 18 now wired. The 3 NOT wired have no UI
// surface anywhere in src to gate — appointments, leads and ai_assistant
// (zero matches for an appointments screen, a leads screen or any AI
// assistant entry point). They are deliberately left out of WIRED_FLAGS;
// do not add them until a real screen for them exists.
export const WIRED_FLAGS = ['billing', 'kot', 'tables', 'inventory', 'customers', 'staff', 'deals', 'reports', 'accounts', 'udhaar', 'loyalty', 'whatsapp_orders', 'multi_branch', 'printer', 'website']

// Phoenix sidebar items gated by a feature flag (id = PHX nav item id in
// PosNav.jsx). Missing settings = all on; flag === false hides the entry.
// printer has no sidebar entry — it gates the printer options in
// Settings.jsx instead. appointments / leads / ai_assistant have no entry
// point anywhere, so they are not listed here either.
export const PHX_NAV_FLAGS = {
  'phx-udhaar': 'udhaar',
  'phx-rewards': 'loyalty',
  'phx-whatsapp': 'whatsapp_orders',
  'phx-website': 'website',
  'phx-branches': 'multi_branch',
}

/** True when a Phoenix nav item may show for these feature settings. */
export function isPhxNavEnabled(itemId, features = {}) {
  const flag = PHX_NAV_FLAGS[itemId]
  return !flag || features[flag] !== false
}

// Tab list per mode. The 7-item sidebar (§7.2) is the organised presentation of these.
export const POS_TABS = [
  { id: 'dashboard', route: '#/pos', flag: null },
  { id: 'billing', route: '#/pos/billing', flag: 'billing' },
  { id: 'orders', route: '#/pos/orders', flag: 'billing' },
  { id: 'tables', route: '#/pos/tables', flag: 'tables' },
  { id: 'kot', route: '#/pos/kot', flag: 'kot' },
  { id: 'inventory', route: '#/pos/inventory', flag: 'inventory' },
  { id: 'customers', route: '#/pos/customers', flag: 'customers' },
  { id: 'staff', route: '#/pos/staff', flag: 'staff' },
  { id: 'deals', route: '#/pos/deals', flag: 'deals' },
  { id: 'reports', route: '#/pos/reports', flag: 'reports' },
  { id: 'accounts', route: '#/pos/accounts', flag: 'accounts' },
  { id: 'settings', route: '#/pos/settings', flag: null },
]
export const SCHOOL_TABS = [
  { id: 'dashboard', route: '#/pos', flag: null },
  { id: 'students', route: '#/pos/students', flag: null },
  { id: 'fees', route: '#/pos/fees', flag: null },
  { id: 'teachers', route: '#/pos/teachers', flag: null },
  { id: 'reports', route: '#/pos/reports', flag: 'reports' },
  { id: 'accounts', route: '#/pos/accounts', flag: 'accounts' },
  { id: 'settings', route: '#/pos/settings', flag: null },
]

// Counter-sale modes never seat diners: no Tables, no KOT.
export const COUNTER_TABS = POS_TABS.filter((tab) => tab.id !== 'tables' && tab.id !== 'kot')

export function tabsForMode(mode, features = {}) {
  const tabs = isSchoolMode(mode) ? SCHOOL_TABS
    : ['restaurant', 'cafe', 'fast_food'].includes(mode) ? POS_TABS
    : COUNTER_TABS
  // Missing settings = all on. Hidden in real time when flag === false.
  return tabs.filter((tab) => !tab.flag || features[tab.flag] !== false)
}

export const MONTHLY_PRICE_PKR = 1500
export const TRIAL_DAYS = 7
export const WHATSAPP_NUMBER = '+92 320 0025667'
export const WHATSAPP_LINK = 'https://wa.me/923200025667?text=Assalam-o-Alaikum!%20I%20want%20to%20start%20the%207-day%20free%20trial%20of%20Zyam%20POS.'
