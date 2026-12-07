// ZYAM POS v2 — demo-mode data layer (local-only, ZERO server writes).
// Realistic Pakistani sample data: Rs formatting, real dish/product names.
// Demo is a data-layer swap behind the same pages — never a second UI.
// Demo data is strictly separated from real data (S8).
import { localToday, addDays } from './dates.js'
import { bestDeal, calcTotals } from './deals.js'

const STORE_KEY = 'zyam-demo-store-v2'

export function isDemo() {
  try { return sessionStorage.getItem('zyam_demo') === '1' } catch { return false }
}
export function getDemoBusiness() {
  try { return JSON.parse(sessionStorage.getItem('zyam_demo_business') || 'null') } catch { return null }
}
export function startDemoSession(businessName, username, email, modeOverride, opts = {}) {
  const mode = modeOverride || (/school|academy|madrasa/i.test(businessName) ? 'school' : 'restaurant')
  const business = {
    id: 'demo-business',
    name: businessName,
    slug: businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'demo-business',
    mode,
    // Restaurant POS system choice (signup / mode pick): 'one' = Phoenix-style,
    // 'two' = BizPOS-style. Owner + Customer sides stay the same for both.
    restaurant_system: opts.restaurantSystem === 'two' ? 'two' : 'one',
    status: 'trial',
    trial_ends_at: addDays(localToday(), 7),
    username,
    branding: { tax_rate: 0.05, receipt_footer: 'Thank you for visiting!', invoice_prefix: 'INV-', currency: 'Rs' },
    settings: { features: {}, theme: 'dark', language: 'en', printer: { enabled: true, size: '80mm' }, payments: { jazzcash: { enabled: true, account_number: '0300-1234567', account_title: businessName }, easypaisa: { enabled: true, account_number: '0300-1234567', account_title: businessName } } },
    phone: '0300 1234567', whatsapp: '03001234567', address: 'Main Bazaar, Faisalabad', email: (email && email.includes('@')) ? email : (username.includes('@') ? username : `${username}@demo.pk`),
  }
  try {
    sessionStorage.setItem('zyam_demo', '1')
    sessionStorage.setItem('zyam_demo_business', JSON.stringify(business))
  } catch { /* ignore */ }
  return business
}
/** One-click fixed demo: Ali's Cafe sample data, no form, no choices. */
export function startFixedDemo() {
  return startDemoSession("Ali's Cafe", 'ali@cafe.pk')
}
export function endDemoSession() {
  try { sessionStorage.removeItem('zyam_demo'); sessionStorage.removeItem('zyam_demo_business') } catch { /* ignore */ }
}

function seed() {
  const today = localToday()
  const products = [
    { id: 'p1', name: 'Chicken Biryani', category: 'Main Course', price: 350, cost: 210, stock: 42, low_stock_at: 10, barcode: '1001', active: true },
    { id: 'p2', name: 'Beef Karahi (Half)', category: 'Main Course', price: 850, cost: 520, stock: 18, low_stock_at: 8, barcode: '1002', active: true },
    { id: 'p3', name: 'Chicken Karahi (Full)', category: 'Main Course', price: 1450, cost: 880, stock: 12, low_stock_at: 5, barcode: '1003', active: true },
    { id: 'p4', name: 'Doodh Patti', category: 'Beverages', price: 120, cost: 45, stock: 96, low_stock_at: 20, barcode: '1004', active: true },
    { id: 'p5', name: 'Mint Margarita', category: 'Beverages', price: 250, cost: 90, stock: 34, low_stock_at: 10, barcode: '1005', active: true, expiryDate: addDays(today, 25) },
    { id: 'p6', name: 'Zarda', category: 'Dessert', price: 180, cost: 70, stock: 22, low_stock_at: 8, barcode: '1006', active: true, expiryDate: addDays(today, -1) },
    { id: 'p7', name: 'Gulab Jamun (2 pc)', category: 'Dessert', price: 150, cost: 60, stock: 40, low_stock_at: 10, barcode: '1007', active: true, expiryDate: addDays(today, 12) },
    { id: 'p8', name: 'Naan', category: 'Main Course', price: 60, cost: 20, stock: 120, low_stock_at: 30, barcode: '1008', active: true },
    { id: 'p9', name: 'Raita', category: 'Main Course', price: 80, cost: 25, stock: 55, low_stock_at: 10, barcode: '1009', active: true },
    { id: 'p10', name: 'Cold Drink (345ml)', category: 'Beverages', price: 100, cost: 55, stock: 8, low_stock_at: 12, barcode: '1010', active: true, expiryDate: addDays(today, 2) },
    { id: 'p11', name: 'Seekh Kabab (4 pc)', category: 'Main Course', price: 480, cost: 290, stock: 15, low_stock_at: 6, barcode: '1011', active: true },
    { id: 'p12', name: 'Fries', category: 'Main Course', price: 200, cost: 80, stock: 60, low_stock_at: 15, barcode: '1012', active: true },
  ]
  const categories = [
    { id: 'c1', name: 'Main Course', sort_order: 1 },
    { id: 'c2', name: 'Beverages', sort_order: 2 },
    { id: 'c3', name: 'Dessert', sort_order: 3 },
  ]
  const mkOrder = (no, items, method, status, hour, customer, tableId) => {
    const subtotal = items.reduce((s, it) => s + it.price * it.qty, 0)
    const tax = Math.round(subtotal * 0.05)
    return {
      id: `o${no}`, order_no: no, type: tableId ? 'dinein' : (no % 3 === 0 ? 'takeaway' : 'dinein'), status,
      table_id: tableId || null,
      subtotal, discount: 0, tax, total: subtotal + tax, cost_total: items.reduce((s, it) => s + it.cost * it.qty, 0),
      waiter_name: 'Ahmed', customer_name: customer || null, payment_method: method,
      payment_received: status === 'paid', payment_proof_status: 'none',
      created_at: `${today}T${String(hour).padStart(2, '0')}:${String((no * 7) % 60).padStart(2, '0')}:00`,
      items: items.map((it, i) => ({ id: `oi${no}-${i}`, product_id: it.id, name: it.name, qty: it.qty, price: it.price, line_total: it.price * it.qty })),
    }
  }
  const P = (id) => products.find((p) => p.id === id)
  const orders = [
    mkOrder(1042, [{ ...P('p1'), qty: 2 }, { ...P('p4'), qty: 2 }], 'cash', 'paid', 13, 'Bilal Ahmed'),
    mkOrder(1041, [{ ...P('p2'), qty: 1 }, { ...P('p8'), qty: 4 }, { ...P('p5'), qty: 2 }], 'jazzcash', 'paid', 12, 'Usman Ali'),
    mkOrder(1040, [{ ...P('p3'), qty: 1 }, { ...P('p9'), qty: 1 }], 'card', 'paid', 11, null),
    mkOrder(1039, [{ ...P('p1'), qty: 3 }, { ...P('p6'), qty: 2 }], 'cash', 'paid', 10, 'Hassan Raza'),
    mkOrder(1038, [{ ...P('p11'), qty: 1 }, { ...P('p12'), qty: 1 }, { ...P('p10'), qty: 2 }], 'easypaisa', 'paid', 9, 'Fatima Noor'),
    mkOrder(1037, [{ ...P('p2'), qty: 1 }, { ...P('p8'), qty: 2 }], 'cash', 'open', 13, 'Ali Raza', 'tb2'),
    mkOrder(1036, [{ ...P('p1'), qty: 1 }, { ...P('p4'), qty: 1 }], 'cash', 'open', 12, null, null),
    mkOrder(1035, [{ ...P('p3'), qty: 1 }], 'cash', 'open', 11, 'Zainab Khan', 'tb4'),
  ]
  const customers = [
    { id: 'cu1', name: 'Bilal Ahmed', phone: '0301 2345678', area: 'Madina Town', notes: '', balance: 2500, points: 320 },
    { id: 'cu2', name: 'Usman Ali', phone: '0321 9876543', area: 'D Ground', notes: '', balance: 0, points: 540 },
    { id: 'cu3', name: 'Fatima Noor', phone: '0333 1122334', area: 'Canal Road', notes: '', balance: 1200, points: 150 },
    { id: 'cu4', name: 'Hassan Raza', phone: '0300 5566778', area: 'Jaranwala Road', notes: '', balance: 0, points: 80 },
  ]
  const students = [
    { id: 's1', reg_no: 'BFS-101', name: 'Ahmed Raza', father_name: 'Muhammad Raza', class: '5th', section: 'A', roll_no: '12', guardian_phone: '0301 1112223', family_name: 'Raza Family' },
    { id: 's2', reg_no: 'BFS-102', name: 'Ayesha Khan', father_name: 'Imran Khan', class: '6th', section: 'B', roll_no: '5', guardian_phone: '0321 4445556', family_name: 'Khan Family' },
    { id: 's3', reg_no: 'BFS-103', name: 'Bilal Hussain', father_name: 'Nadeem Hussain', class: '5th', section: 'A', roll_no: '21', guardian_phone: '0333 7778889', family_name: 'Hussain Family' },
    { id: 's4', reg_no: 'BFS-104', name: 'Maryam Fatima', father_name: 'Abdul Qadir', class: '7th', section: 'A', roll_no: '8', guardian_phone: '0300 9990001', family_name: 'Qadir Family' },
  ]
  const vouchers = [
    { id: 'v1', student_id: 's1', student_name: 'Ahmed Raza', month: 'December 2026', particulars: [{ head: 'Monthly Fee', amount: 3500 }, { head: 'Transport', amount: 800 }], total: 4300, paid: 2000, balance: 2300, status: 'partial', due_date: addDays(today, 5) },
    { id: 'v2', student_id: 's2', student_name: 'Ayesha Khan', month: 'December 2026', particulars: [{ head: 'Monthly Fee', amount: 3500 }], total: 3500, paid: 0, balance: 3500, status: 'pending', due_date: addDays(today, 5) },
    { id: 'v3', student_id: 's3', student_name: 'Bilal Hussain', month: 'November 2026', particulars: [{ head: 'Monthly Fee', amount: 3500 }], total: 3500, paid: 3500, balance: 0, status: 'paid', due_date: addDays(today, -25) },
    { id: 'v4', student_id: 's4', student_name: 'Maryam Fatima', month: 'December 2026', particulars: [{ head: 'Monthly Fee', amount: 4000 }, { head: 'Exam Fee', amount: 500 }], total: 4500, paid: 0, balance: 4500, status: 'pending', due_date: addDays(today, -35) },
  ]
  const teachers = [
    { id: 't1', name: 'Sana Iqbal', qualification: 'M.A. English', subjects: ['English', 'Urdu'], salary_monthly: 45000, joining_date: '2024-03-01', cnic: '35202-1234567-1' },
    { id: 't2', name: 'Tariq Mehmood', qualification: 'M.Sc. Mathematics', subjects: ['Maths', 'Physics'], salary_monthly: 52000, joining_date: '2023-08-15', cnic: '35202-7654321-2' },
  ]
  const deals = [
    { id: 'd1', name: 'Family Feast — 10% off', kind: 'percent', value: 10, active: true, day_mask: 127, start_time: '', end_time: '', channels: ['counter'], product_id: null, combo_items: [] },
    { id: 'd2', name: 'Biryani + Drink Combo', kind: 'combo', value: 400, active: true, day_mask: 127, start_time: '', end_time: '', channels: ['counter'], product_id: null, combo_items: [{ product_id: 'p1', qty: 1 }, { product_id: 'p4', qty: 1 }] },
  ]
  const staff = [
    { id: 'st1', name: 'Ahmed (Owner)', role: 'owner', active: true },
    { id: 'st2', name: 'Bilal — Cashier', role: 'cashier', active: true },
    { id: 'st3', name: 'Usman — Kitchen', role: 'kitchen', active: true },
  ]
  const tables = [
    { id: 'tb1', label: 'T1', status: 'free' }, { id: 'tb2', label: 'T2', status: 'occupied' },
    { id: 'tb3', label: 'T3', status: 'free' }, { id: 'tb4', label: 'T4', status: 'occupied' },
    { id: 'tb5', label: 'T5', status: 'free' }, { id: 'tb6', label: 'T6', status: 'free' },
    { id: 'tb7', label: 'T7', status: 'reserved' }, { id: 'tb8', label: 'T8', status: 'free' },
  ]
  const kot = [
    { id: 'k1', order_id: 'o1037', order_no: 1037, type: 'dinein', waiter_name: 'Ahmed', status: 'new', fired_at: `${today}T13:05:00`, items: [{ name: 'Beef Karahi (Half)', qty: 1 }, { name: 'Naan', qty: 2 }] },
    { id: 'k2', order_id: 'o1036', order_no: 1036, type: 'takeaway', waiter_name: 'Ahmed', status: 'preparing', fired_at: `${today}T12:40:00`, items: [{ name: 'Chicken Biryani', qty: 1 }, { name: 'Doodh Patti', qty: 1 }] },
    { id: 'k3', order_id: 'o1035', order_no: 1035, type: 'dinein', waiter_name: 'Ahmed', status: 'ready', fired_at: `${today}T11:20:00`, items: [{ name: 'Chicken Karahi (Full)', qty: 1 }] },
  ]
  const feeHeads = [
    { id: 'fh1', name: 'Monthly Fee', amount: 3500 },
    { id: 'fh2', name: 'Transport', amount: 800 },
    { id: 'fh3', name: 'Exam Fee', amount: 500 },
  ]
  // --- Purchase orders, purchases, stock movements (Worker C fix).
  // PO-1001 is already received: its stock is inside the product qtys
  // above. PO-1002 is still ordered — stock rises only when it is received.
  // Wastage rows live in stockMovements (type === 'wastage').
  const purchaseOrders = [
    {
      id: 'po1', poNo: 'PO-1001', supplierId: null, supplierName: 'Al-Noor Flour Mills',
      date: addDays(today, -3), status: 'received', note: 'Biryani restock',
      items: [{ productId: 'p1', productName: 'Chicken Biryani', qty: 20, cost: 210, receivedQty: 20 }],
      total: 4200, receivedDate: addDays(today, -3),
    },
    {
      id: 'po2', poNo: 'PO-1002', supplierId: null, supplierName: 'Fresh Dairy Farm',
      date: today, status: 'ordered', note: 'Cold drinks restock',
      items: [{ productId: 'p10', productName: 'Cold Drink (345ml)', qty: 48, cost: 55, receivedQty: 0 }],
      total: 2640, receivedDate: null,
    },
  ]
  const purchases = [
    {
      id: 'pu1', poId: 'po1', poNo: 'PO-1001', supplierId: null, supplierName: 'Al-Noor Flour Mills',
      date: addDays(today, -3), note: 'Biryani restock',
      items: [{ productId: 'p1', productName: 'Chicken Biryani', qty: 20, cost: 210 }],
      total: 4200,
    },
  ]
  const stockMovements = [
    { id: 'sm1', date: addDays(today, -3), productId: 'p1', productName: 'Chicken Biryani', type: 'purchase', qty: 20, reason: 'PO-1001 received', refId: 'PO-1001' },
    { id: 'sm2', date: addDays(today, -1), productId: 'p6', productName: 'Zarda', type: 'wastage', qty: -4, reason: 'Spoiled — expired', refId: '' },
    { id: 'sm3', date: addDays(today, -2), productId: 'p10', productName: 'Cold Drink (345ml)', type: 'wastage', qty: -6, reason: 'Damaged bottles', refId: '' },
    { id: 'sm4', date: today, productId: 'p1', productName: 'Chicken Biryani', type: 'sale', qty: -2, reason: 'Order #1042', refId: 'o1042' },
  ]
  return { products, categories, orders, customers, students, vouchers, teachers, deals, staff, tables, kot, feeHeads, purchaseOrders, purchases, stockMovements, nextOrderNo: 1043, ledger: [
    { id: 'l1', customer_id: 'cu1', kind: 'debit', amount: 3500, note: 'Order #1042 — udhaar', created_at: `${today}T13:10:00` },
    { id: 'l2', customer_id: 'cu1', kind: 'credit', amount: 1000, note: 'Payment received', created_at: `${today}T12:00:00` },
  ],
  // --- 19-mode collections (2026-12-07). Local-first demo store: every
  // new-mode hub page reads/writes these via demoStore.update(). ---------
  // Perfume: bottle-size prices (50/100/200ml), barcode billing.
  perfumeProducts: [
    { id: 'pf1', name: 'Oud Royal', brand: 'Al-Rehab', barcode: 'PF1001', prices: { '50ml': 1800, '100ml': 3200, '200ml': 5500 }, stock: 14 },
    { id: 'pf2', name: 'Rose Musk', brand: 'Rasasi', barcode: 'PF1002', prices: { '50ml': 2400, '100ml': 4200, '200ml': 7500 }, stock: 9 },
    { id: 'pf3', name: 'Amber Night', brand: 'Ajmal', barcode: 'PF1003', prices: { '50ml': 1500, '100ml': 2600, '200ml': 4600 }, stock: 22 },
  ],
  perfumeSuppliers: [
    { id: 'ps1', name: 'Al-Noor Perfumes', phone: '0301 5551234', balance: 45000 },
    { id: 'ps2', name: 'Rasasi Traders', phone: '0321 7778899', balance: 0 },
  ],
  perfumeBills: [
    { id: 'pb1', billNo: 'PF-501', customer: 'Bilal Ahmed', phone: '0301 2345678', items: [{ name: 'Oud Royal', size: '100ml', qty: 1, price: 3200 }], total: 3200, paid: 3200, balance: 0, status: 'paid', date: today },
    { id: 'pb2', billNo: 'PF-502', customer: 'Fatima Noor', phone: '0333 1122334', items: [{ name: 'Rose Musk', size: '50ml', qty: 2, price: 2400 }], total: 4800, paid: 3000, balance: 1800, status: 'partial', date: today },
  ],
  perfumeReturns: [
    { id: 'pr1', billNo: 'PF-498', customer: 'Hassan Raza', item: 'Amber Night — 50ml', qty: 1, amount: 1500, reason: 'Seal broken', date: addDays(today, -1) },
  ],
  // Quick Sale: manual items, per-sale prices, partial payments, balances.
  quickSales: [
    { id: 'qs1', date: today, customer: 'Usman Ali', phone: '0321 9876543', items: [{ name: 'Steel gate repair', price: 8500, qty: 1 }], total: 8500, paid: 5000, balance: 3500, status: 'partial' },
    { id: 'qs2', date: today, customer: 'Walk-in', phone: '', items: [{ name: 'Cement bag × 4', price: 4800, qty: 1 }], total: 4800, paid: 4800, balance: 0, status: 'paid' },
  ],
  quickStock: [
    { id: 'qk1', name: 'Cement bag', stock: 60, price: 1200 },
    { id: 'qk2', name: 'Steel rod 10mm', stock: 120, price: 950 },
  ],
  quickTrackStock: false,
  // Hotel: room board, housekeeping, folios, room service.
  hotelRooms: [
    { id: 'hr101', no: '101', type: 'Deluxe', rate: 6500, status: 'occupied' },
    { id: 'hr102', no: '102', type: 'Standard', rate: 4500, status: 'free' },
    { id: 'hr103', no: '103', type: 'Standard', rate: 4500, status: 'cleaning' },
    { id: 'hr104', no: '104', type: 'Suite', rate: 12000, status: 'occupied' },
    { id: 'hr105', no: '105', type: 'Deluxe', rate: 6500, status: 'free' },
    { id: 'hr106', no: '106', type: 'Standard', rate: 4500, status: 'free' },
  ],
  hotelGuests: [
    { id: 'hg1', name: 'Ahmed Raza', phone: '0301 1112223', cnic: '35202-1111111-1', room: '101', checkIn: addDays(today, -1), checkOut: addDays(today, 1), status: 'checked-in', advance: 5000 },
    { id: 'hg2', name: 'Sara Malik', phone: '0333 4445556', cnic: '35202-2222222-2', room: '104', checkIn: today, checkOut: addDays(today, 2), status: 'checked-in', advance: 10000 },
  ],
  hotelFolios: [
    { id: 'hf1', guest: 'Ahmed Raza', room: '101', charges: [{ label: 'Room — 2 nights', amount: 13000 }, { label: 'Room service — dinner', amount: 1800 }], total: 14800, paid: 5000, balance: 9800 },
  ],
  hotelHousekeeping: [
    { id: 'hh1', room: '103', task: 'Deep clean after checkout', status: 'pending', assigned: 'Naseem' },
    { id: 'hh2', room: '101', task: 'Fresh towels + linen', status: 'done', assigned: 'Naseem' },
  ],
  // Gym: plans, members, check-ins, freezes, trainers, classes.
  gymPlans: [
    { id: 'gp1', name: 'Monthly', duration: '1 month', fee: 5000 },
    { id: 'gp2', name: 'Quarterly', duration: '3 months', fee: 12000 },
    { id: 'gp3', name: 'Annual', duration: '12 months', fee: 40000 },
  ],
  gymMembers: [
    { id: 'gm1', name: 'Bilal Ahmed', phone: '0301 2345678', plan: 'Monthly', fee: 5000, joined: addDays(today, -20), validTill: addDays(today, 10), status: 'active', cardNo: 'GYM-1001' },
    { id: 'gm2', name: 'Usman Ali', phone: '0321 9876543', plan: 'Quarterly', fee: 12000, joined: addDays(today, -40), validTill: addDays(today, 50), status: 'active', cardNo: 'GYM-1002' },
    { id: 'gm3', name: 'Hassan Raza', phone: '0300 5566778', plan: 'Monthly', fee: 5000, joined: addDays(today, -35), validTill: addDays(today, -5), status: 'expired', cardNo: 'GYM-1003' },
  ],
  gymCheckins: [
    { id: 'gc1', member: 'Bilal Ahmed', cardNo: 'GYM-1001', time: `${today}T08:15:00` },
    { id: 'gc2', member: 'Usman Ali', cardNo: 'GYM-1002', time: `${today}T07:40:00` },
  ],
  gymTrainers: [
    { id: 'gt1', name: 'Imran Khan', specialty: 'Strength', phone: '0300 1231234', salary: 60000 },
    { id: 'gt2', name: 'Ayesha Noor', specialty: 'Yoga / Cardio', phone: '0333 3213210', salary: 50000 },
  ],
  gymClasses: [
    { id: 'gcl1', name: 'Morning Yoga', trainer: 'Ayesha Noor', time: '07:00 – 08:00', days: 'Mon–Sat', capacity: 20, booked: 14 },
    { id: 'gcl2', name: 'Strength Training', trainer: 'Imran Khan', time: '18:00 – 19:30', days: 'Mon–Fri', capacity: 15, booked: 12 },
  ],
  gymFreezes: [
    { id: 'gf1', member: 'Hassan Raza', from: addDays(today, -10), to: addDays(today, 5), reason: 'Travel', status: 'active' },
  ],
  // Clinic: patients, doctors, appointments, prescriptions, billing.
  clinicPatients: [
    { id: 'cp1', name: 'Ahmed Raza', phone: '0301 1112223', age: 34, gender: 'Male', history: 'Diabetes — on metformin', notes: 'Prefers evening appointments' },
    { id: 'cp2', name: 'Fatima Noor', phone: '0333 1122334', age: 28, gender: 'Female', history: '—', notes: '' },
  ],
  clinicDoctors: [
    { id: 'cd1', name: 'Dr. Sana Iqbal', specialty: 'General Physician', fee: 1500, timings: '10:00 – 14:00' },
    { id: 'cd2', name: 'Dr. Tariq Mehmood', specialty: 'Paediatrician', fee: 2000, timings: '17:00 – 21:00' },
  ],
  clinicAppointments: [
    { id: 'ca1', patient: 'Ahmed Raza', doctor: 'Dr. Sana Iqbal', date: today, time: '11:30', status: 'booked', reminder: 'WhatsApp 24h + 1h before' },
    { id: 'ca2', patient: 'Fatima Noor', doctor: 'Dr. Tariq Mehmood', date: today, time: '18:00', status: 'booked', reminder: 'WhatsApp 24h + 1h before' },
  ],
  clinicPrescriptions: [
    { id: 'crx1', patient: 'Ahmed Raza', doctor: 'Dr. Sana Iqbal', date: addDays(today, -2), medicines: 'Metformin 500mg — 1+0+1 · 30 days', advice: 'Walk 30 min daily, sugar check weekly' },
  ],
  clinicBills: [
    { id: 'cb1', patient: 'Ahmed Raza', doctor: 'Dr. Sana Iqbal', date: addDays(today, -2), fee: 1500, paid: 1000, balance: 500, status: 'partial' },
    { id: 'cb2', patient: 'Fatima Noor', doctor: 'Dr. Tariq Mehmood', date: addDays(today, -5), fee: 2000, paid: 2000, balance: 0, status: 'paid' },
  ],
  // Laboratory: catalog, bookings, reports, reagents, referrals.
  labTests: [
    { id: 'lt1', name: 'CBC (Complete Blood Count)', category: 'Blood', price: 1200, sample: 'Blood' },
    { id: 'lt2', name: 'Blood Sugar (Fasting)', category: 'Blood', price: 500, sample: 'Blood' },
    { id: 'lt3', name: 'Urine Complete Examination', category: 'Urine', price: 800, sample: 'Urine' },
    { id: 'lt4', name: 'Chest X-Ray', category: 'X-Ray', price: 1800, sample: '—' },
    { id: 'lt5', name: 'Abdominal Ultrasound', category: 'Ultrasound', price: 3500, sample: '—' },
    { id: 'lt6', name: 'Lipid Profile', category: 'Blood', price: 2500, sample: 'Blood' },
  ],
  labPackages: [
    { id: 'lp1', name: 'Basic Health Package', tests: ['CBC (Complete Blood Count)', 'Blood Sugar (Fasting)', 'Urine Complete Examination'], price: 2000 },
    { id: 'lp2', name: 'Full Body Checkup', tests: ['CBC (Complete Blood Count)', 'Lipid Profile', 'Blood Sugar (Fasting)', 'Urine Complete Examination'], price: 4500 },
  ],
  labPatients: [
    { id: 'lpa1', name: 'Ahmed Raza', phone: '0301 1112223', age: 34, gender: 'Male' },
    { id: 'lpa2', name: 'Maryam Fatima', phone: '0300 9990001', age: 41, gender: 'Female' },
  ],
  labBookings: [
    { id: 'lb1', patient: 'Ahmed Raza', test: 'CBC (Complete Blood Count)', date: today, status: 'collected', homeCollection: false, price: 1200, paid: 1200, balance: 0, doctor: 'Dr. Sana Iqbal' },
    { id: 'lb2', patient: 'Maryam Fatima', test: 'Lipid Profile', date: today, status: 'processing', homeCollection: true, price: 2500, paid: 1500, balance: 1000, doctor: '—' },
  ],
  labReports: [
    { id: 'lr1', bookingId: 'lb1', patient: 'Ahmed Raza', test: 'CBC (Complete Blood Count)', status: 'ready', result: 'Hb 14.2 g/dL · WBC 7,800 · Platelets 245,000 — Normal', date: today, delivery: 'WhatsApp' },
  ],
  labReagents: [
    { id: 'lre1', name: 'CBC Reagent Kit', stock: 18, expiry: addDays(today, 40) },
    { id: 'lre2', name: 'Glucose Strips (100)', stock: 6, expiry: addDays(today, 12) },
    { id: 'lre3', name: 'Urine Dipsticks', stock: 0, expiry: addDays(today, -3) },
  ],
  labReferrals: [
    { id: 'lrf1', doctor: 'Dr. Sana Iqbal', month: 'December 2026', referrals: 12, commissionRate: 10, commission: 3600, status: 'unpaid' },
  ],
  // Distributor: retailers, reps, routes, trips, invoices, ageing.
  distRetailers: [
    { id: 'dr1', name: 'Madina General Store', area: 'Madina Town', phone: '0301 2223344', creditLimit: 100000, balance: 32500 },
    { id: 'dr2', name: 'Al-Noor Kiryana', area: 'D Ground', phone: '0321 5556677', creditLimit: 75000, balance: 0 },
    { id: 'dr3', name: 'Canal Super Store', area: 'Canal Road', phone: '0333 8889900', creditLimit: 150000, balance: 78200 },
  ],
  distReps: [
    { id: 'drep1', name: 'Zahid Hussain', phone: '0300 4445566', route: 'Madina Town' },
    { id: 'drep2', name: 'Nadeem Akhtar', phone: '0333 1112233', route: 'Canal Road' },
  ],
  distRoutes: [
    { id: 'drt1', name: 'Madina Town — Route A', rep: 'Zahid Hussain', shops: 24 },
    { id: 'drt2', name: 'Canal Road — Route B', rep: 'Nadeem Akhtar', shops: 18 },
  ],
  distTrips: [
    { id: 'dt1', route: 'Madina Town — Route A', rep: 'Zahid Hussain', date: today, status: 'dispatched', orders: 8, value: 86400 },
  ],
  distInvoices: [
    { id: 'di1', no: 'INV-D-201', retailer: 'Madina General Store', date: addDays(today, -6), total: 32500, paid: 0, balance: 32500, status: 'unpaid', cartons: 14 },
    { id: 'di2', no: 'INV-D-202', retailer: 'Canal Super Store', date: addDays(today, -32), total: 78200, paid: 20000, balance: 58200, status: 'partial', cartons: 26 },
    { id: 'di3', no: 'INV-D-203', retailer: 'Al-Noor Kiryana', date: addDays(today, -2), total: 15400, paid: 15400, balance: 0, status: 'paid', cartons: 6 },
  ],
  distReturns: [
    { id: 'dret1', retailer: 'Madina General Store', item: 'Cooking Oil 1L × 12', amount: 4200, reason: 'Damaged cartons', date: addDays(today, -1) },
  ],
  // Auto & Moto: vehicles, tyre finder, qist plans, job cards.
  autoVehicles: [
    { id: 'av1', owner: 'Bilal Ahmed', phone: '0301 2345678', vehicle: 'Honda CD 70', chassis: 'CD70-884512', engine: 'ENG-77231', model: '2023' },
    { id: 'av2', owner: 'Usman Ali', phone: '0321 9876543', vehicle: 'Toyota Corolla', chassis: 'JTDBR32E-55210', engine: 'ENG-99120', model: '2021' },
  ],
  autoTyres: [
    { id: 'at1', size: '175/65 R14', brand: 'General', dot: 'DOT 1225', stock: 8, price: 14500 },
    { id: 'at2', size: '185/65 R15', brand: 'Dunlop', dot: 'DOT 0825', stock: 5, price: 18900 },
    { id: 'at3', size: '2.75-18', brand: 'Servis', dot: 'DOT 3024', stock: 20, price: 4200 },
  ],
  autoQists: [
    { id: 'aq1', customer: 'Bilal Ahmed', item: 'Honda CD 70', total: 185000, paid: 95000, balance: 90000, monthly: 15000, nextDue: addDays(today, 4), status: 'active' },
  ],
  autoJobCards: [
    { id: 'aj1', no: 'JC-101', vehicle: 'Toyota Corolla', owner: 'Usman Ali', job: 'Oil change + brake pads', estimate: 12500, status: 'in-progress', date: today },
    { id: 'aj2', no: 'JC-102', vehicle: 'Honda CD 70', owner: 'Bilal Ahmed', job: 'Chain + sprocket set', estimate: 6800, status: 'open', date: today },
  ],
  // Small Business: order board, café stock, visits & khata, baker margins.
  smallOrders: [
    { id: 'sb1', customer: 'Fatima Noor', phone: '0333 1122334', item: 'Birthday cake — 2kg chocolate', advance: 1500, total: 4500, balance: 3000, delivery: addDays(today, 1), status: 'in-progress' },
    { id: 'sb2', customer: 'Hassan Raza', phone: '0300 5566778', item: 'Cupcakes × 24', advance: 2000, total: 3600, balance: 1600, delivery: today, status: 'ready' },
  ],
  smallStock: [
    { id: 'ss1', name: 'Flour 10kg', stock: 12, unit: 'bag' },
    { id: 'ss2', name: 'Sugar 5kg', stock: 8, unit: 'bag' },
    { id: 'ss3', name: 'Eggs (tray)', stock: 15, unit: 'tray' },
  ],
  smallVisits: [
    { id: 'sv1', customer: 'Fatima Noor', date: today, note: 'Tasted new chocolate cake — wants 3kg next month', balance: 3000 },
    { id: 'sv2', customer: 'Bilal Ahmed', date: addDays(today, -2), note: 'Monthly cake order confirmed', balance: 0 },
  ],
  smallPartners: [
    { id: 'sp1', name: 'Al-Noor Bakery (partner)', share: 40, orders: 6, margin: 12400 },
    { id: 'sp2', name: 'Sweet Home Bakers', share: 35, orders: 4, margin: 7800 },
  ],
  // Academy (real separate module): batches by subject, evening timings,
  // per-subject/monthly fee, test series + marks, pay per batch/lecture.
  academyBatches: [
    { id: 'ab1', subject: 'Mathematics', teacher: 'Tariq Mehmood', timing: '17:00 – 18:30', days: 'Mon–Fri', fee: 4000, students: 18 },
    { id: 'ab2', subject: 'English', teacher: 'Sana Iqbal', timing: '18:30 – 20:00', days: 'Mon–Fri', fee: 3500, students: 22 },
    { id: 'ab3', subject: 'Physics', teacher: 'Tariq Mehmood', timing: '20:00 – 21:30', days: 'Mon–Thu', fee: 4000, students: 12 },
  ],
  academyTests: [
    { id: 'atst1', batch: 'Mathematics', title: 'Test 1 — Algebra', date: addDays(today, -3), totalMarks: 50, topScore: 47, students: 18 },
    { id: 'atst2', batch: 'English', title: 'Test 1 — Grammar', date: addDays(today, -1), totalMarks: 40, topScore: 38, students: 22 },
  ],
  academyPay: [
    { id: 'ap1', teacher: 'Tariq Mehmood', batch: 'Mathematics', lectures: 20, ratePerLecture: 800, amount: 16000, month: 'December 2026', status: 'unpaid' },
    { id: 'ap2', teacher: 'Sana Iqbal', batch: 'English', lectures: 20, ratePerLecture: 700, amount: 14000, month: 'December 2026', status: 'paid' },
  ],
  academyFees: [],
  // Restaurant System Two (BizPOS-style): online orders awaiting approval,
  // petty cash accounts, live ETA.
  onlineOrders: [
    { id: 'oo1', customer: 'Bilal Ahmed', phone: '0301 2345678', type: 'delivery', items: 'Chicken Biryani × 2, Mint Margarita × 2', total: 1450, status: 'pending', eta: '45 min', placedAt: `${today}T12:20:00` },
    { id: 'oo2', customer: 'Fatima Noor', phone: '0333 1122334', type: 'pickup', items: 'Beef Karahi (Half) × 1, Naan × 4', total: 1090, status: 'approved', eta: '25 min', placedAt: `${today}T11:50:00` },
  ],
  pettyCash: [
    { id: 'pc1', account: 'Counter Cash', balance: 70000 },
    { id: 'pc2', account: 'Delivery Float', balance: 15000 },
  ],
  pettyEntries: [
    { id: 'pe1', account: 'Counter Cash', type: 'expense', amount: 2500, note: 'Gas cylinder refill', date: today },
    { id: 'pe2', account: 'Delivery Float', type: 'expense', amount: 800, note: 'Rider fuel', date: today },
  ],
  // Restaurant System One: shifts (open with drawer count, close with
  // expected vs counted + variance).
  shifts: [
    { id: 'sh1', openedBy: 'Ahmed (Owner)', openedAt: `${today}T09:00:00`, openingCash: 5000, status: 'open', expectedCash: 0, countedCash: 0, variance: 0, closedAt: null },
  ],
} }

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) {
      const s = JSON.parse(raw)
      // Migrate stores saved before the inventory collections existed.
      const fresh = seed()
      let fixed = false
      for (const k of ['purchaseOrders', 'purchases', 'stockMovements', 'perfumeProducts', 'perfumeSuppliers', 'perfumeBills', 'perfumeReturns', 'quickSales', 'quickStock', 'hotelRooms', 'hotelGuests', 'hotelFolios', 'hotelHousekeeping', 'gymPlans', 'gymMembers', 'gymCheckins', 'gymTrainers', 'gymClasses', 'gymFreezes', 'clinicPatients', 'clinicDoctors', 'clinicAppointments', 'clinicPrescriptions', 'clinicBills', 'labTests', 'labPackages', 'labPatients', 'labBookings', 'labReports', 'labReagents', 'labReferrals', 'distRetailers', 'distReps', 'distRoutes', 'distTrips', 'distInvoices', 'distReturns', 'autoVehicles', 'autoTyres', 'autoQists', 'autoJobCards', 'smallOrders', 'smallStock', 'smallVisits', 'smallPartners', 'academyBatches', 'academyTests', 'academyPay', 'academyFees', 'onlineOrders', 'pettyCash', 'pettyEntries', 'shifts']) {
        if (!Array.isArray(s[k])) { s[k] = fresh[k]; fixed = true }
      }
      if (typeof s.quickTrackStock !== 'boolean') { s.quickTrackStock = false; fixed = true }
      if (Array.isArray(s.products)) {
        const freshById = Object.fromEntries(fresh.products.map((p) => [p.id, p]))
        s.products.forEach((p) => {
          const f = freshById[p.id]
          if (f && f.expiryDate && !p.expiryDate) { p.expiryDate = f.expiryDate; fixed = true }
        })
      }
      if (fixed) save(s)
      return s
    }
  } catch { /* ignore */ }
  const s = seed()
  save(s)
  return s
}
function save(s) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)) } catch { /* ignore */ }
  // Notify every useModeStore() hook (a page and its Crud children hold
  // separate snapshots — without this a Crud add never reaches the parent).
  listeners.forEach((fn) => { try { fn() } catch { /* ignore */ } })
}
export function resetDemoStore() {
  try { localStorage.removeItem(STORE_KEY) } catch { /* ignore */ }
  return load()
}
/** demoStore subscribers (useModeStore hooks re-render on any save). */
const listeners = new Set()

export const demoStore = {
  get: load,
  save,
  /** Subscribe to store changes; returns an unsubscribe fn. */
  subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
  /** Apply a mutation to the store and persist it; returns the new store.
   *  New-mode hub pages use this (local-first collections). */
  update(fn) {
    const s = load()
    fn(s)
    save(s)
    return s
  },
  /** One-row insert into a named collection (id auto-generated). */
  add(collection, row) {
    const s = load()
    if (!Array.isArray(s[collection])) s[collection] = []
    const item = { id: `${collection}-${Date.now()}`, ...row }
    s[collection].unshift(item)
    save(s)
    return item
  },
  // Local place_order mirror: re-prices from products, applies the best
  // deal and GST with the SAME math as the server (lib/deals.js mirrors
  // fn_best_deal + place_order), so the demo receipt total always equals
  // the till's charged total. Subtotal stays pre-discount like the server
  // (it used to be mutated to post-discount here).
  placeOrder({ items, type, tableId, waiter, rider, address, customerId, method, gstRate }) {
    const s = load()
    const lines = items.map((it) => {
      const p = s.products.find((x) => x.id === it.product_id)
      if (!p) throw new Error('product_not_found')
      if (p.track_stock !== false && p.stock < it.qty) throw new Error('insufficient_stock')
      return { product_id: p.id, name: p.name, qty: it.qty, price: p.price, cost: p.cost, line_total: p.price * it.qty }
    })
    const subtotal = lines.reduce((a, l) => a + l.line_total, 0)
    const { discount } = bestDeal(s.deals, items, (id) => s.products.find((x) => x.id === id)?.price ?? 0)
    const { tax, total } = calcTotals(subtotal, discount, gstRate ?? 0.05)
    const customer = customerId ? s.customers.find((c) => c.id === customerId) : null
    const order = {
      id: `o${s.nextOrderNo}`, order_no: s.nextOrderNo, type, status: 'paid',
      table_id: tableId || null,
      subtotal, discount, tax, total,
      cost_total: lines.reduce((a, l) => a + l.cost * l.qty, 0),
      waiter_name: waiter || '', rider_name: rider || '',
      // Delivery detail persists on the order (was receipt-only): the
      // Orders delivery panel + rider actions read it back.
      delivery_address: type === 'delivery' ? (address || '') : '',
      customer_name: customer?.name || null, customer_phone: customer?.phone || null,
      payment_method: method, payment_received: true, payment_proof_status: 'none',
      created_at: new Date().toISOString(), items: lines.map((l, i) => ({ id: `oi-${Date.now()}-${i}`, ...l })),
    }
    lines.forEach((l) => { const p = s.products.find((x) => x.id === l.product_id); if (p) p.stock = Math.max(0, p.stock - l.qty) })
    // Log one 'sale' stock movement per line (signed qty: negative = out).
    if (!Array.isArray(s.stockMovements)) s.stockMovements = []
    lines.forEach((l) => {
      s.stockMovements.push({ id: `sm-${Date.now()}-${l.product_id}`, date: localToday(), productId: l.product_id, productName: l.name, type: 'sale', qty: -l.qty, reason: `Order #${order.order_no}`, refId: order.id })
    })
    s.orders.unshift(order)
    s.nextOrderNo += 1
    save(s)
    return order
  },
}
