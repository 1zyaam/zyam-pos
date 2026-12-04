// ZYAM POS v2 — demo-mode data layer (local-only, ZERO server writes).
// Realistic Pakistani sample data: Rs formatting, real dish/product names.
// Demo is a data-layer swap behind the same pages — never a second UI.
// Demo data is strictly separated from real data (S8).
import { localToday, addDays } from './dates.js'

const STORE_KEY = 'zyam-demo-store-v2'

export function isDemo() {
  try { return sessionStorage.getItem('zyam_demo') === '1' } catch { return false }
}
export function getDemoBusiness() {
  try { return JSON.parse(sessionStorage.getItem('zyam_demo_business') || 'null') } catch { return null }
}
export function startDemoSession(businessName, username, email, modeOverride) {
  const mode = modeOverride || (/school|academy|madrasa/i.test(businessName) ? 'school' : 'restaurant')
  const business = {
    id: 'demo-business',
    name: businessName,
    slug: businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'demo-business',
    mode,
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
  ] }
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) {
      const s = JSON.parse(raw)
      // Migrate stores saved before the inventory collections existed.
      const fresh = seed()
      let fixed = false
      for (const k of ['purchaseOrders', 'purchases', 'stockMovements']) {
        if (!Array.isArray(s[k])) { s[k] = fresh[k]; fixed = true }
      }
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
}
export function resetDemoStore() {
  try { localStorage.removeItem(STORE_KEY) } catch { /* ignore */ }
  return load()
}
export const demoStore = {
  get: load,
  save,
  // Local place_order mirror: re-prices from products, applies best single deal, GST 5%.
  placeOrder({ items, type, tableId, waiter, rider, customerId, method }) {
    const s = load()
    const lines = items.map((it) => {
      const p = s.products.find((x) => x.id === it.product_id)
      if (!p) throw new Error('product_not_found')
      if (p.track_stock !== false && p.stock < it.qty) throw new Error('insufficient_stock')
      return { product_id: p.id, name: p.name, qty: it.qty, price: p.price, cost: p.cost, line_total: p.price * it.qty }
    })
    let subtotal = lines.reduce((a, l) => a + l.line_total, 0)
    // Best single deal: 10% off beats combo here when it saves more.
    let discount = 0
    const pct = s.deals.find((d) => d.active && d.kind === 'percent')
    if (pct) discount = Math.round(subtotal * (pct.value / 100))
    subtotal -= discount
    const tax = Math.round(subtotal * 0.05)
    const total = subtotal + tax
    const order = {
      id: `o${s.nextOrderNo}`, order_no: s.nextOrderNo, type, status: 'paid',
      table_id: tableId || null,
      subtotal, discount, tax, total,
      cost_total: lines.reduce((a, l) => a + l.cost * l.qty, 0),
      waiter_name: waiter || '', rider_name: rider || '', customer_name: customerId ? (s.customers.find((c) => c.id === customerId)?.name || null) : null,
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
