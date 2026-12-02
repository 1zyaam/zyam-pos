// Zyam POS — 19 business modes (18 business types, restaurant has 2 systems).
// ONE system: login opens only this mode's features/tabs, the rest stay hidden.
// Restaurant signup chooses System One or System Two; Owner + Customer modules
// are the SAME in both — only the POS (cashier/billing) is different.
// NO separate waiter account/tab in either option (waiter = name field only).
export const MODES = [
  { key: 'perfume', label: 'Perfume POS', tagline: 'Bottle-size prices, barcode billing, stock & returns' },
  { key: 'quick_sale', label: 'Quick Sale POS', tagline: 'Manual items, per-sale prices, partial payments' },
  {
    key: 'restaurant_one',
    label: 'Restaurant POS — System One',
    tagline: 'Phoenix-style: tables, KOT, shifts, deals, loyalty',
    restaurantSystem: 'one',
  },
  {
    key: 'restaurant_two',
    label: 'Restaurant POS — System Two',
    tagline: 'Walk In / Take Away / Delivery, photo menu, live ETA',
    restaurantSystem: 'two',
  },
  { key: 'hotel', label: 'Hotel POS', tagline: 'Room board, housekeeping, folios, room service' },
  { key: 'grocery', label: 'Grocery POS', tagline: 'Barcode, weight sales, batches & expiry' },
  { key: 'gym', label: 'Gym POS', tagline: 'Memberships, renewals, check-in, trainers & classes' },
  { key: 'clinic', label: 'Clinic POS', tagline: 'Patients, doctors, appointments, prescriptions' },
  { key: 'laboratory', label: 'Laboratory POS', tagline: 'Test catalog, samples, reports, referrals' },
  { key: 'book_depot', label: 'Book Depot POS', tagline: 'ISBN, authors, school book lists, branches' },
  { key: 'garments', label: 'Garments POS', tagline: 'Size & colour stock, barcode billing, returns' },
  { key: 'mobile', label: 'Mobile & Electronics POS', tagline: 'IMEI stock, warranties, repairs, installments' },
  { key: 'pharmacy', label: 'Pharmacy POS', tagline: 'Medicine packs, expiry alerts, earliest-expiry billing' },
  { key: 'hardware', label: 'Hardware & Sanitary POS', tagline: 'Piece/box/length/weight, quotations, credit' },
  { key: 'distributor', label: 'Distributor POS', tagline: 'Cartons, wholesale rates, routes, dispatch' },
  { key: 'auto_moto', label: 'Auto & Moto POS', tagline: 'Chassis & engine tracking, tyre finder, job cards' },
  { key: 'small_business', label: 'Small Business POS', tagline: 'Order board, advances, café stock, khata' },
  { key: 'school', label: 'School POS', tagline: 'Admissions, fees, exams, attendance, transport' },
  { key: 'academy', label: 'Academy POS', tagline: 'Batches by subject, test series, per-lecture pay' },
]

// Feature flags every mode can toggle in Settings (real-time, per business).
// Phase 2 wires each flag to its tab/component; Phase 1 scaffold lists them.
export const FEATURE_FLAGS = [
  'billing',
  'kot',
  'tables',
  'inventory',
  'customers',
  'udhaar',
  'loyalty',
  'deals',
  'staff',
  'reports',
  'accounts',
  'appointments',
  'leads',
  'whatsapp_orders',
  'multi_branch',
  'printer',
  'website',
  'ai_assistant',
]
