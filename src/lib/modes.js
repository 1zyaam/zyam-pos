// ZYAM POS v4 — mode registry.
// CANONICAL SET = master features list (~/workspace/pos-features-list.md,
// "Business type modes — A to Z", 19 entries = 18 business types +
// restaurant's 2 POS systems). The v3-prompt 19 (restaurant, cafe,
// fast_food, retail, pharmacy, grocery, bakery, electronics, mobile_shop,
// clothing, shoes, cosmetics, hardware, bookshop, school, academy, salon,
// laundry, services) STAY selectable as additional modes — do not delete
// working modes. Naming overlaps, kept consistent (no duplicates):
//   master "Book Depot POS"      = existing `bookshop`
//   master "Garments POS"        = existing `clothing`
//   master "Mobile & Electronics POS" = existing `electronics` + `mobile_shop`
//   master "Hardware & Sanitary POS"  = existing `hardware`
// New keys added 2026-12-07: perfume, quick_sale, hotel, gym, clinic,
// laboratory, distributor, auto_moto, small_business.
// Restaurant is ONE mode key with TWO selectable POS systems
// (business.restaurant_system: 'one' = Phoenix-style, 'two' = BizPOS-style).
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
  { key: 'perfume' },
  { key: 'quick_sale' },
  { key: 'hotel' },
  { key: 'gym' },
  { key: 'clinic' },
  { key: 'laboratory' },
  { key: 'distributor' },
  { key: 'auto_moto' },
  { key: 'small_business' },
]
export const MODE_KEYS = MODES.map((m) => m.key)

// The master list's 19 canonical entries (for reference / landing copy).
// Restaurant counts once here — its two systems are a signup choice, not
// two mode keys.
export const MASTER_19 = [
  'perfume', 'quick_sale', 'restaurant', 'hotel', 'grocery', 'gym', 'clinic',
  'laboratory', 'bookshop', 'clothing', 'electronics', 'pharmacy', 'hardware',
  'distributor', 'auto_moto', 'small_business', 'school', 'academy',
]
// Master-list display names for the modes whose v3 key differs from the
// master name (bookshop/clothing/electronics/mobile_shop/hardware keep
// their v3 keys; the master name is shown via i18n modes.* labels).
export const MASTER_ALIASES = {
  bookshop: 'Book Depot POS',
  clothing: 'Garments POS',
  electronics: 'Mobile & Electronics POS',
  mobile_shop: 'Mobile & Electronics POS',
  hardware: 'Hardware & Sanitary POS',
}

export const SCHOOL_MODES = ['school', 'academy']
export const isSchoolMode = (mode) => SCHOOL_MODES.includes(mode)

// Restaurant POS systems. 'one' = Phoenix-style (tables, merge/split, KOT,
// shifts). 'two' = BizPOS-style (Walk In / Take Away / Delivery, photo
// menu, auto confirm, petty cash, approval workflow, live ETA).
export const RESTAURANT_SYSTEMS = ['one', 'two']
export function restaurantSystem(business) {
  return business?.restaurant_system === 'two' ? 'two' : 'one'
}

// New business modes added 2026-12-07 — each has its own hub page at
// #/pos/mode/<key> with its own tabs (src/pages/modes/<Key>.jsx).
export const MODE_HUBS = [
  'perfume', 'quick_sale', 'hotel', 'gym', 'clinic', 'laboratory',
  'distributor', 'auto_moto', 'small_business',
]
export const isModeHub = (mode) => MODE_HUBS.includes(mode)

export const FEATURE_FLAGS = [
  'billing', 'kot', 'tables', 'inventory', 'customers', 'udhaar', 'loyalty', 'deals',
  'staff', 'reports', 'accounts', 'appointments', 'leads', 'whatsapp_orders',
  'multi_branch', 'printer', 'website', 'ai_assistant',
]

// 16 of 18 flags now gate real UI. `appointments` got its first real
// screen with Clinic mode (2026-12-07) — the Clinic hub's Appointments tab
// hides when the flag is off. Still unwired (no UI surface anywhere):
// leads, ai_assistant.
export const WIRED_FLAGS = ['billing', 'kot', 'tables', 'inventory', 'customers', 'staff', 'deals', 'reports', 'accounts', 'udhaar', 'loyalty', 'whatsapp_orders', 'multi_branch', 'printer', 'website', 'appointments']

// Phoenix sidebar items gated by a feature flag (id = PHX nav item id in
// PosNav.jsx). Missing settings = all on; flag === false hides the entry.
// printer has no sidebar entry — it gates the printer options in
// Settings.jsx instead. leads / ai_assistant have no entry point
// anywhere, so they are not listed here either.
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
// Restaurant System Two (BizPOS-style): no tables/KOT — the System Two hub
// (#/pos/rest2) carries approval workflow, petty cash, live ETA, forecast.
export const REST2_TABS = [
  { id: 'dashboard', route: '#/pos', flag: null },
  { id: 'billing', route: '#/pos/billing', flag: 'billing' },
  { id: 'orders', route: '#/pos/orders', flag: 'billing' },
  { id: 'system2', route: '#/pos/rest2', flag: null },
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
// Academy is a REAL separate mode, not a School clone (2026-12-07):
// batches by subject, evening timings, per-subject/monthly fee, test
// series + marks, teacher pay per batch/lecture. School keeps classes +
// sections, academic session, timetable, exams/marks + report cards,
// teacher monthly salaries, transport/van fee.
export const ACADEMY_TABS = [
  { id: 'dashboard', route: '#/pos', flag: null },
  { id: 'academy', route: '#/pos/academy', flag: null },
  { id: 'students', route: '#/pos/students', flag: null },
  { id: 'fees', route: '#/pos/fees', flag: null },
  { id: 'reports', route: '#/pos/reports', flag: 'reports' },
  { id: 'accounts', route: '#/pos/accounts', flag: 'accounts' },
  { id: 'settings', route: '#/pos/settings', flag: null },
]

// Counter-sale modes never seat diners: no Tables, no KOT.
export const COUNTER_TABS = POS_TABS.filter((tab) => tab.id !== 'tables' && tab.id !== 'kot')

// New business-mode hubs: dashboard + the mode's own hub page + shared
// reports/accounts/settings. The hub page itself carries that business's
// own tabs (billing, stock, members, patients …) — only the selected
// business's tabs show; everything else stays hidden.
export function hubTabsForMode(mode) {
  return [
    { id: 'dashboard', route: '#/pos', flag: null },
    { id: mode, route: `#/pos/mode/${mode}`, flag: null },
    { id: 'reports', route: '#/pos/reports', flag: 'reports' },
    { id: 'accounts', route: '#/pos/accounts', flag: 'accounts' },
    { id: 'settings', route: '#/pos/settings', flag: null },
  ]
}

export function tabsForMode(mode, features = {}, business = null) {
  let tabs
  if (mode === 'school') tabs = SCHOOL_TABS
  else if (mode === 'academy') tabs = ACADEMY_TABS
  else if (mode === 'restaurant') tabs = restaurantSystem(business) === 'two' ? REST2_TABS : POS_TABS
  else if (isModeHub(mode)) tabs = hubTabsForMode(mode)
  else if (['cafe', 'fast_food'].includes(mode)) tabs = POS_TABS
  else tabs = COUNTER_TABS
  // Missing settings = all on. Hidden in real time when flag === false.
  return tabs.filter((tab) => !tab.flag || features[tab.flag] !== false)
}

export const MONTHLY_PRICE_PKR = 1500
export const TRIAL_DAYS = 7
export const WHATSAPP_NUMBER = '+92 320 0025667'
export const WHATSAPP_LINK = 'https://wa.me/923200025667?text=Assalam-o-Alaikum!%20I%20want%20to%20start%20the%207-day%20free%20trial%20of%20Zyam%20POS.'
