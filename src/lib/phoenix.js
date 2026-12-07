// ZYAM POS v4 — Phoenix-parity demo store (localStorage-backed, offline-first).
// Key: zyam-pos-phx-v1. Plain JS, no new dependencies. Money in PKR.
// Demo data is REALISTIC and INTERNALLY CONSISTENT by construction:
//   - order totals are computed from product prices (subtotal - discount = total)
//   - customer khata balances are computed from their unpaid orders
//     (balance = sum(total - advancePaid) over orders not fully paid)
//   - material stock values are computed (qty x costPerUnit); stock-item
//     values reuse the same material rows, so both agree
//   - loyalty points are computed from lifetime spend (1 point per Rs 100)
//   - payroll "to pay" is computed (salary + bonus - advance - deduction - paid)
//   - expense / voucher totals are plain sums of their rows
// Branding is ZYAM POS only (midnight + lime). Never Phoenix's name/logo/wording.
import { useEffect, useSyncExternalStore } from 'react'

export const PHX_STORE_KEY = 'zyam-pos-phx-v1'
export const PHX_VERSION = 1

// ---------------------------------------------------------------- seed data
const TODAY = '2026-12-03'
const YESTERDAY = '2026-12-02'

function money(n) { return Math.round(n) }

export function phxSeed() {
  // --- Products (general products; cake-specific options generalised to
  // variants / options). Prices are the single source of truth for orders.
  const products = [
    { id: 'p1', name: 'Chocolate Fudge Cake 1.5 lb', category: 'Cakes', type: 'ready', price: 1500, cost: 900, stock: 12, lowStockAt: 3, description: '1.5 lb, dark chocolate, serves 10', active: true, variants: null, expiryDate: '2026-12-05' },
    { id: 'p2', name: 'Vanilla Celebration Cake 2 lb', category: 'Cakes', type: 'ready', price: 1800, cost: 1050, stock: 8, lowStockAt: 3, description: '2 lb, vanilla sponge, serves 14', active: true, variants: null },
    { id: 'p3', name: 'Chicken Biryani', category: 'Main Course', type: 'ready', price: 350, cost: 210, stock: 40, lowStockAt: 10, description: 'Single serving, raita included', active: true, variants: null },
    { id: 'p4', name: 'Beef Karahi (Half)', category: 'Main Course', type: 'ready', price: 850, cost: 520, stock: 18, lowStockAt: 5, description: 'Half karahi, serves 2', active: true, variants: [{ label: 'Half', price: 850 }, { label: 'Full', price: 1450 }] },
    { id: 'p5', name: 'Doodh Patti', category: 'Beverages', type: 'ready', price: 120, cost: 45, stock: 96, lowStockAt: 20, description: 'Milk tea, single cup', active: true, variants: null },
    { id: 'p6', name: 'Gulab Jamun (2 pc)', category: 'Dessert', type: 'ready', price: 150, cost: 60, stock: 40, lowStockAt: 10, description: '2 pieces, warm', active: true, variants: null, expiryDate: '2026-12-04' },
    { id: 'p7', name: 'Naan', category: 'Main Course', type: 'ready', price: 60, cost: 20, stock: 120, lowStockAt: 30, description: 'Tandoori naan', active: true, variants: null },
    { id: 'p8', name: 'Cold Drink (345ml)', category: 'Beverages', type: 'ready', price: 100, cost: 55, stock: 8, lowStockAt: 12, description: 'Chilled soft drink', active: true, variants: null, expiryDate: '2026-12-20' },
    { id: 'p9', name: 'Custom Celebration Cake', category: 'Cakes', type: 'custom', price: 2500, cost: 1400, stock: 0, lowStockAt: 0, description: 'Made to order — pick weight, shape, frosting', active: true,
      variants: null,
      options: {
        weights: ['1 lb', '2 lb', '3 lb', '4 lb'],
        shapes: ['Round', 'Square', 'Heart'],
        frostings: ['Cream cheese', 'Fondant', 'Ganache'],
        extras: [{ name: 'Candles', price: 150 }, { name: 'Message card', price: 50 }],
      } },
    { id: 'p10', name: 'Seekh Kabab (4 pc)', category: 'Main Course', type: 'ready', price: 480, cost: 290, stock: 15, lowStockAt: 6, description: '4 pieces, with chutney', active: true, variants: null },
    { id: 'p11', name: 'Zarda', category: 'Dessert', type: 'ready', price: 180, cost: 70, stock: 22, lowStockAt: 8, description: 'Sweet rice, single serving', active: true, variants: null, expiryDate: '2026-11-28' },
    { id: 'p12', name: 'Fries', category: 'Main Course', type: 'ready', price: 200, cost: 80, stock: 60, lowStockAt: 15, description: 'Masala fries, regular', active: true, variants: null },
  ]
  const P = (id) => products.find((p) => p.id === id)

  // --- Raw materials. value = qty x costPerUnit (computed below).
  const materials = [
    { id: 'm1', name: 'Flour', unit: 'kg', qty: 25, costPerUnit: 180 },
    { id: 'm2', name: 'Sugar', unit: 'kg', qty: 18, costPerUnit: 160 },
    { id: 'm3', name: 'Butter', unit: 'kg', qty: 6, costPerUnit: 1450 },
    { id: 'm4', name: 'Eggs', unit: 'pcs', qty: 120, costPerUnit: 28 },
    { id: 'm5', name: 'Chicken', unit: 'kg', qty: 15, costPerUnit: 620 },
    { id: 'm6', name: 'Cooking Oil', unit: 'l', qty: 10, costPerUnit: 540 },
    { id: 'm7', name: 'Basmati Rice', unit: 'kg', qty: 20, costPerUnit: 420 },
    { id: 'm8', name: 'Milk', unit: 'l', qty: 12, costPerUnit: 220 },
  ]
  materials.forEach((m) => { m.value = money(m.qty * m.costPerUnit) })
  const stockValue = materials.reduce((s, m) => s + m.value, 0) // Rs 45,180

  // --- Recipes: how much of each material one unit of a product uses.
  const recipes = [
    { id: 'r1', productId: 'p1', productName: 'Chocolate Fudge Cake 1.5 lb', lines: [{ materialId: 'm1', qty: 0.4 }, { materialId: 'm2', qty: 0.3 }, { materialId: 'm3', qty: 0.2 }, { materialId: 'm4', qty: 4 }] },
    { id: 'r2', productId: 'p2', productName: 'Vanilla Celebration Cake 2 lb', lines: [{ materialId: 'm1', qty: 0.5 }, { materialId: 'm2', qty: 0.35 }, { materialId: 'm3', qty: 0.25 }, { materialId: 'm4', qty: 5 }] },
    { id: 'r3', productId: 'p3', productName: 'Chicken Biryani', lines: [{ materialId: 'm7', qty: 0.25 }, { materialId: 'm5', qty: 0.2 }, { materialId: 'm6', qty: 0.05 }] },
    { id: 'r4', productId: 'p9', productName: 'Custom Celebration Cake', lines: [{ materialId: 'm1', qty: 0.5 }, { materialId: 'm2', qty: 0.4 }, { materialId: 'm3', qty: 0.3 }, { materialId: 'm4', qty: 6 }] },
  ]
  // Recipe cost per unit, from material costs (used by Profit / dish cost).
  recipes.forEach((r) => {
    r.costPerUnit = money(r.lines.reduce((s, l) => {
      const m = materials.find((x) => x.id === l.materialId)
      return s + (m ? m.costPerUnit * l.qty : 0)
    }, 0))
  })

  // --- Stock items (Admin Inventory) reuse the same material rows so the
  // two stock values can never disagree. warnBelow drives the reorder list.
  const stockItems = materials.map((m) => ({
    id: `si-${m.id}`, materialId: m.id, name: m.name, unit: m.unit,
    qty: m.qty, rate: m.costPerUnit, value: m.value,
    warnBelow: m.unit === 'pcs' ? 24 : 5,
  }))

  const suppliers = [
    { id: 's1', name: 'Al-Noor Flour Mills', phone: '0301 1112223', balance: 12500 },
    { id: 's2', name: 'Fresh Dairy Farm', phone: '0321 4445556', balance: 4300 },
    { id: 's3', name: 'City Wholesale Market', phone: '0333 7778889', balance: 0 },
    { id: 's4', name: 'Pak Packaging House', phone: '0300 9990001', balance: 2800 },
  ]

  // --- Customers. balance / points are COMPUTED below from orders + spend.
  const customers = [
    { id: 'c1', name: 'Bilal Ahmed', phone: '0301 2345678', address: 'Madina Town, Faisalabad', creditLimit: 10000, lifetimeSpent: 32000, type: 'regular' },
    { id: 'c2', name: 'Usman Ali', phone: '0321 9876543', address: 'D Ground, Faisalabad', creditLimit: 5000, lifetimeSpent: 54000, type: 'regular' },
    { id: 'c3', name: 'Fatima Noor', phone: '0333 1122334', address: 'Canal Road, Faisalabad', creditLimit: 0, lifetimeSpent: 15000, type: 'regular' },
    { id: 'c4', name: 'Hassan Raza', phone: '0300 5566778', address: 'Jaranwala Road, Faisalabad', creditLimit: 0, lifetimeSpent: 8000, type: 'regular' },
    { id: 'c5', name: 'Zainab Khan', phone: '0345 6677889', address: 'Satiana Road, Faisalabad', creditLimit: 8000, lifetimeSpent: 22000, type: 'regular' },
    { id: 'c6', name: 'Ali Raza', phone: '0302 4455667', address: 'Peoples Colony, Faisalabad', creditLimit: 0, lifetimeSpent: 12000, type: 'regular' },
    { id: 'c7', name: 'Maryam Fatima', phone: '0331 9988776', address: 'Gulberg, Faisalabad', creditLimit: 5000, lifetimeSpent: 18000, type: 'regular' },
    { id: 'c8', name: 'Ahmed Sheikh', phone: '0300 1122334', address: 'Model City, Faisalabad', creditLimit: 0, lifetimeSpent: 6000, type: 'regular' },
    { id: 'c9', name: 'Ayesha Khan', phone: '0322 3344556', address: 'Kohinoor One, Faisalabad', creditLimit: 0, lifetimeSpent: 9500, type: 'regular' },
    { id: 'c10', name: 'Danish Malik', phone: '0312 5566778', address: 'Jinnah Colony, Faisalabad', creditLimit: 0, lifetimeSpent: 4100, type: 'regular' },
  ]
  const C = (id) => customers.find((c) => c.id === id)

  // --- Kanban orders. Totals computed from product prices; never hand-typed.
  // status: new | confirmed | baking | ready | delivered
  // paymentStatus: paid | partial | udhaar (unpaid, on khata)
  const mkOrder = ({ id, no, customerId, status, items, discount = 0, advancePaid = 0, paymentMethod = 'cash', channel = 'counter', maker = 'in-house', date = TODAY, time = '12:00', notes = '' }) => {
    const lines = items.map(([pid, qty, priceOverride]) => {
      const p = P(pid)
      const price = priceOverride ?? p.price
      return { productId: pid, name: p.name, qty, price, lineTotal: money(price * qty), cost: p.cost }
    })
    const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0)
    const total = money(subtotal - discount)
    const customer = C(customerId)
    const paymentStatus = advancePaid >= total ? 'paid' : advancePaid > 0 ? 'partial' : 'udhaar'
    return {
      id, orderNo: no, customerId, customerName: customer.name, customerPhone: customer.phone,
      status, items: lines, subtotal, discount, total, advancePaid,
      balanceDue: money(total - advancePaid), paymentStatus, paymentMethod,
      channel, maker, date, time, notes,
      costTotal: lines.reduce((s, l) => s + l.cost * l.qty, 0),
    }
  }
  const orders = [
    mkOrder({ id: 'o1', no: 1181, customerId: 'c3', status: 'new', time: '10:15', items: [['p1', 1], ['p6', 2]], paymentMethod: 'cash', notes: 'Birthday — write "Happy Birthday Amna" on the cake' }),
    mkOrder({ id: 'o2', no: 1182, customerId: 'c6', status: 'new', time: '10:40', items: [['p9', 1, 2500]], paymentMethod: 'jazzcash', channel: 'website', notes: 'Custom 2 lb, round, chocolate, fondant' }),
    mkOrder({ id: 'o3', no: 1183, customerId: 'c1', status: 'confirmed', time: '09:30', items: [['p1', 2], ['p5', 4]], discount: 100, advancePaid: 1000, paymentMethod: 'cash', notes: 'Office party, deliver by 4 pm' }),
    mkOrder({ id: 'o4', no: 1184, customerId: 'c5', status: 'confirmed', time: '11:05', items: [['p2', 1], ['p8', 4]], paymentMethod: 'easypaisa', channel: 'whatsapp' }),
    mkOrder({ id: 'o5', no: 1185, customerId: 'c2', status: 'baking', time: '08:50', items: [['p9', 1, 2500], ['p6', 2]], paymentMethod: 'bank', maker: 'partner', notes: 'Partner baker: Amina — fondant & theme' }),
    mkOrder({ id: 'o6', no: 1186, customerId: 'c4', status: 'baking', time: '09:15', items: [['p3', 3], ['p7', 6]], paymentMethod: 'cash' }),
    mkOrder({ id: 'o7', no: 1187, customerId: 'c7', status: 'ready', time: '08:20', items: [['p1', 1], ['p10', 2]], advancePaid: 1000, paymentMethod: 'cash', notes: 'Customer collecting at 2 pm' }),
    mkOrder({ id: 'o8', no: 1188, customerId: 'c9', status: 'delivered', time: '07:45', items: [['p4', 1], ['p7', 4], ['p5', 2]], advancePaid: 1330, paymentMethod: 'cash', channel: 'counter' }),
    mkOrder({ id: 'o9', no: 1189, customerId: 'c10', status: 'delivered', time: '07:10', items: [['p11', 2], ['p12', 2]], advancePaid: 760, paymentMethod: 'jazzcash', channel: 'counter' }),
    // Yesterday's paid orders — feed Reports / Profit / Today charts.
    mkOrder({ id: 'o10', no: 1179, customerId: 'c8', status: 'delivered', date: YESTERDAY, time: '18:20', items: [['p3', 2], ['p8', 2]], advancePaid: 900, paymentMethod: 'cash' }),
    mkOrder({ id: 'o11', no: 1180, customerId: 'c2', status: 'delivered', date: YESTERDAY, time: '19:05', items: [['p1', 1], ['p5', 3]], advancePaid: 1860, paymentMethod: 'easypaisa' }),
  ]
  // Khata balances: sum of balanceDue over unpaid / partially-paid orders.
  customers.forEach((c) => {
    c.balance = orders
      .filter((o) => o.customerId === c.id && o.paymentStatus !== 'paid')
      .reduce((s, o) => s + o.balanceDue, 0)
    c.points = Math.floor(c.lifetimeSpent / 100) // 1 point per Rs 100 spent
  })
  const totalToCollect = customers.reduce((s, c) => s + c.balance, 0) // Rs 14,550

  // Khata ledger: one debit per unpaid order + credits for advances received.
  const khataLedger = []
  orders.filter((o) => o.paymentStatus !== 'paid').forEach((o) => {
    khataLedger.push({ id: `kl-${o.id}-d`, customerId: o.customerId, kind: 'debit', amount: o.total, note: `Order #${o.orderNo} — on khata`, date: o.date })
    if (o.advancePaid > 0) khataLedger.push({ id: `kl-${o.id}-c`, customerId: o.customerId, kind: 'credit', amount: o.advancePaid, note: `Advance received — Order #${o.orderNo}`, date: o.date })
  })

  const staff = [
    { id: 'st1', name: 'Wajid Ali', username: 'zyam.techagency@gmail.com', role: 'owner', pin: null, active: true, permissions: ['all'], lastSignedIn: `${TODAY}T08:00:00`, salaryMonthly: 0 },
    { id: 'st2', name: 'Wajid Ali', username: 'wajid', role: 'cashier', pin: '1234', active: true, permissions: ['orders', 'take-payments'], lastSignedIn: null, salaryMonthly: 35000 },
    { id: 'st3', name: 'Sana Iqbal', username: 'sana', role: 'manager', pin: '5678', active: true, permissions: ['orders', 'take-payments', 'discounts', 'reports', 'manage-staff'], lastSignedIn: `${YESTERDAY}T17:40:00`, salaryMonthly: 45000 },
    { id: 'st4', name: 'Usman Ali', username: 'usman', role: 'helper', pin: '2468', active: true, permissions: ['orders'], lastSignedIn: `${YESTERDAY}T16:15:00`, salaryMonthly: 30000 },
  ]

  const riders = [
    { id: 'r1', name: 'Ahmed Raza', phone: '0300 1234567', vehicle: 'LEA-1234', commissionPerDelivery: 100, riding: true, cashWith: 2450, deliveredToday: 3, returnedToday: 0 },
    { id: 'r2', name: 'Hassan Malik', phone: '0321 7654321', vehicle: 'FSD-5678', commissionPerDelivery: 80, riding: true, cashWith: 0, deliveredToday: 1, returnedToday: 1 },
  ]

  const deals = [
    { id: 'd1', name: 'Family Deal 1', kind: 'combo', value: 1200, comboItems: [{ productId: 'p3', qty: 1 }, { productId: 'p5', qty: 2 }, { productId: 'p7', qty: 2 }], days: [0, 1, 2, 3, 4, 5, 6], channels: ['counter'], orderTypes: ['takeaway'], running: true },
    { id: 'd2', name: 'Weekend 10% Off', kind: 'percent', value: 10, minBill: 0, days: [5, 6], channels: ['counter', 'website'], orderTypes: ['takeaway', 'delivery'], running: true },
    { id: 'd3', name: 'Biryani Rs 100 Off', kind: 'rupees', value: 100, minBill: 500, days: [0, 1, 2, 3, 4, 5, 6], channels: ['counter'], orderTypes: ['dine-in', 'takeaway'], running: true },
  ]

  const loyalty = { enabled: false, rupeesPerPoint: 100, minPointsToUse: 0 }
  const giftCards = [
    { id: 'gc1', code: 'ZYAM-1001', balance: 5000, customerId: 'c1', customerName: 'Bilal Ahmed', createdAt: '2026-11-28' },
    { id: 'gc2', code: 'ZYAM-1002', balance: 1500, customerId: 'c5', customerName: 'Zainab Khan', createdAt: '2026-12-01' },
  ]

  const expenses = [
    { id: 'e1', category: 'Rent', amount: 25000, paidFrom: 'cash', date: '2026-12-01', note: 'Shop rent — December' },
    { id: 'e2', category: 'Electricity', amount: 8500, paidFrom: 'bank', date: '2026-12-02', note: 'November bill' },
    { id: 'e3', category: 'Packaging', amount: 3200, paidFrom: 'cash', date: '2026-12-02', note: 'Cake boxes x100' },
    { id: 'e4', category: 'Gas and fuel', amount: 4500, paidFrom: 'cash', date: TODAY, note: 'Gas cylinder refill' },
    { id: 'e5', category: 'Internet & phone', amount: 2800, paidFrom: 'jazzcash', date: TODAY, note: 'Monthly bundle' },
  ]
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0) // Rs 44,000

  // Vouchers: money received (income) + expense vouchers mirror expenses.
  const vouchers = [
    { id: 'v1', kind: 'received', for: "Owner's investment", amount: 50000, paidBy: 'bank', date: '2026-12-01', note: 'Working capital top-up' },
    { id: 'v2', kind: 'received', for: 'Other income', amount: 12000, paidBy: 'cash', date: '2026-12-02', note: 'Old equipment sold' },
    ...expenses.map((e) => ({ id: `v-${e.id}`, kind: 'expense', for: e.category, amount: e.amount, paidBy: e.paidFrom, date: e.date, note: e.note })),
  ]

  const activityLog = [
    { id: 'a1', type: 'discount', staff: 'Wajid Ali', staffId: 'st2', amount: 100, note: 'Discount Rs 100 on Order #1183', date: TODAY, time: '09:32', flagged: false },
    { id: 'a2', type: 'drawer', staff: 'Wajid Ali', staffId: 'st2', amount: 0, note: 'Cash drawer opened without a sale', date: TODAY, time: '10:02', flagged: true },
    { id: 'a3', type: 'bill-deleted', staff: 'Sana Iqbal', staffId: 'st3', amount: 760, note: 'Bill #1180 voided — wrong items', date: YESTERDAY, time: '19:12', flagged: true },
    { id: 'a4', type: 'price-change', staff: 'Sana Iqbal', staffId: 'st3', amount: 0, note: 'Cold Drink price Rs 90 → Rs 100', date: YESTERDAY, time: '16:40', flagged: false },
    { id: 'a5', type: 'refund', staff: 'Wajid Ali', staffId: 'st2', amount: 350, note: 'Refund — Chicken Biryani, Order #1179', date: YESTERDAY, time: '18:45', flagged: false },
    { id: 'a6', type: 'override', staff: 'Sana Iqbal', staffId: 'st3', amount: 0, note: 'Manager override — discount above limit', date: YESTERDAY, time: '12:20', flagged: false },
    { id: 'a7', type: 'void', staff: 'Wajid Ali', staffId: 'st2', amount: 120, note: 'Line voided — Doodh Patti x1, Order #1186', date: TODAY, time: '09:18', flagged: false },
    { id: 'a8', type: 'login', staff: 'Wajid Ali', staffId: 'st1', amount: 0, note: 'Owner signed in', date: TODAY, time: '08:00', flagged: false },
  ]

  const alerts = [
    { id: 'al1', kind: 'low-stock', severity: 'warn', title: 'Cold Drink running low', detail: '8 left — warn level is 12', date: TODAY, read: false },
    { id: 'al2', kind: 'drawer', severity: 'warn', title: 'Drawer opened without a sale', detail: 'Cashier wajid, 10:02 — 1 time this shift', date: TODAY, read: false },
    { id: 'al3', kind: 'discount', severity: 'info', title: 'Discount above 20% blocked', detail: 'Manager PIN required for discounts over 20%', date: YESTERDAY, read: true },
  ]

  // Attendance: December 2026. toPay computed: salary + bonus - advance - deduction - paid.
  const attendance = [
    { id: 'at1', staffId: 'st2', staffName: 'Wajid Ali', role: 'Cashier', month: '2026-12', days: 3, hours: 24, late: 0, salary: 35000, advance: 5000, bonus: 0, deduction: 0, paid: 0, inNow: false, shiftStart: '09:00' },
    { id: 'at2', staffId: 'st3', staffName: 'Sana Iqbal', role: 'Manager', month: '2026-12', days: 3, hours: 24, late: 1, salary: 45000, advance: 0, bonus: 2000, deduction: 0, paid: 10000, inNow: true, shiftStart: '09:00' },
    { id: 'at3', staffId: 'st4', staffName: 'Usman Ali', role: 'Helper', month: '2026-12', days: 2, hours: 16, late: 0, salary: 30000, advance: 3000, bonus: 0, deduction: 500, paid: 0, inNow: false, shiftStart: '10:00' },
  ]
  attendance.forEach((a) => { a.toPay = money(a.salary + a.bonus - a.advance - a.deduction - a.paid) })

  const payroll = attendance.map((a) => ({
    id: `pr-${a.id}`, staffId: a.staffId, staffName: a.staffName, role: a.role, month: a.month,
    days: a.days, salary: a.salary, advance: a.advance, bonus: a.bonus,
    deduction: a.deduction, paid: a.paid, toPay: a.toPay,
  }))

  const branches = [
    { id: 'b1', name: 'Main branch', address: 'Main Bazaar, Faisalabad', phone: '+92 310 8184225', active: true, isMain: true },
  ]

  const outlets = [
    { id: 'ou1', name: 'Cafe D Ground', type: 'Café', whatsapp: '0321 1112223', commission: 20, settled: 0 },
    { id: 'ou2', name: 'Sweet Corner Bakery', type: 'Shop', whatsapp: '0333 4445556', commission: 15, settled: 0 },
  ]

  const partners = [
    { id: 'pb1', name: "Amina's Home Bakery", whatsapp: '0301 5556667', best: 'Fondant & theme cakes', ordersGiven: 1, stillToPay: 1400 },
    { id: 'pb2', name: 'Sweet Treats by Sana', whatsapp: '0322 8889990', best: 'Cupcakes & brownies', ordersGiven: 0, stillToPay: 0 },
  ]

  const menuCategories = [
    { id: 'mc1', name: 'Cakes', sortOrder: 1 },
    { id: 'mc2', name: 'Main Course', sortOrder: 2 },
    { id: 'mc3', name: 'Beverages', sortOrder: 3 },
    { id: 'mc4', name: 'Dessert', sortOrder: 4 },
  ]
  const modifierGroups = [
    { id: 'mg1', name: 'Size', options: [{ label: 'Half', price: 0 }, { label: 'Full', price: 600 }] },
    { id: 'mg2', name: 'Extras', options: [{ label: 'Candles', price: 150 }, { label: 'Message card', price: 50 }] },
    { id: 'mg3', name: 'Spice level', options: [{ label: 'Mild', price: 0 }, { label: 'Medium', price: 0 }, { label: 'Hot', price: 0 }] },
  ]

  const settings = {
    businessName: 'Zyam Tech Agency', businessId: 'SMB-2605', shopName: 'Zyam Tech Agency',
    address: 'Faisalabad, Pakistan', city: 'Faisalabad', phone: '03108184225',
    whatsapp: '03108184225', email: 'zyam.techagency@gmail.com', currency: 'PKR',
    salesTarget: 50000, gst: 5, serviceCharge: 0, deliveryCharge: 0,
    dayCloseAt: '04:00', counterName: 'Main Counter', askPinAtCounter: true,
    receiptPrinter: false, defaultOrderType: 'takeaway', roundTotal: 'none',
    paperWidth: '80mm', trialEnds: '2026-12-17', plan: 'Standard',
    webSlug: 'zyam-tech-agency-pk', logo: '',
  }

  const website = {
    enabled: false, slug: 'zyam-tech-agency-pk', deliveryOrders: true, pickupOrders: true,
    minDeliveryOrder: 0, cookingTimeMin: 35, deliveryAreas: 'Gulberg, Model Town, Kohinoor One',
    tagline: 'Fresh cakes and desi food, made to order', about: '', notice: '',
    featuredDish: 'automatic', orderFrom: '', orderUntil: '',
  }

  const whatsapp = {
    connected: false, ordersToBranch: 'b1', metaPhoneNumberId: '', metaAccessToken: '', metaAppSecret: '',
    alertNumbers: ['+92 310 8184225'], instantAlerts: true, dailySummary: true,
    thresholds: { billDeletedOver: 0, refundOver: 500, discountAtLeast: 20, cashShortBy: 100, drawerWithoutSale: 6 },
  }

  const customize = {
    posMenu: [
      { id: 'register', name: 'Register', shown: true },
      { id: 'orders', name: 'Orders', shown: true },
      { id: 'shift', name: 'Shift', shown: true },
      { id: 'delivery', name: 'Delivery', shown: true },
      { id: 'customers', name: 'Customers', shown: true },
      { id: 'udhaar', name: 'Udhaar', shown: true },
      { id: 'dashboard', name: 'Dashboard', shown: true },
      { id: 'menu', name: 'Menu', shown: true },
      { id: 'customize', name: 'Customize POS', shown: true },
      { id: 'reports', name: 'Reports', shown: true },
      { id: 'settings', name: 'Settings', shown: true },
    ],
    counterLayout: { showImages: true, showCategoryRail: true, productLayout: 'comfortable' },
    branding: {
      businessName: 'Zyam Tech Agency', legalName: '', accent: 'lime',
      receiptHeader: 'Zyam Tech Agency', receiptAddress: 'Faisalabad, Pakistan',
      receiptPhone: '+92 310 8184225', receiptLanguage: 'en', ntn: '', strn: '',
      receiptFooter: 'Thank you! Please visit again.', receiptStyle: 'bold',
      receiptFont: 'Arial', receiptTextSize: '13px', receiptWeight: 'strong',
    },
    sections: [{ id: 'sec1', name: 'Main Counter', type: 'counter', color: 'lime', active: true }],
    separateBilling: true,
  }

  // --- Purchase orders, purchases, stock movements (Worker C fix).
  // PO-1001 is already received: its stock is inside the material qtys
  // above. PO-1002 is still ordered — stock rises only when it is received.
  const purchaseOrders = [
    {
      id: 'po1', poNo: 'PO-1001', supplierId: 's1', supplierName: 'Al-Noor Flour Mills',
      date: '2026-12-01', status: 'received', note: 'Weekly flour & sugar delivery',
      items: [
        { itemId: 'si-m1', name: 'Flour', unit: 'kg', qty: 25, cost: 180, receivedQty: 25 },
        { itemId: 'si-m2', name: 'Sugar', unit: 'kg', qty: 10, cost: 160, receivedQty: 10 },
      ],
      total: 6100, receivedDate: '2026-12-01',
    },
    {
      id: 'po2', poNo: 'PO-1002', supplierId: 's2', supplierName: 'Fresh Dairy Farm',
      date: TODAY, status: 'ordered', note: 'Milk & butter restock',
      items: [
        { itemId: 'si-m8', name: 'Milk', unit: 'l', qty: 20, cost: 220, receivedQty: 0 },
        { itemId: 'si-m3', name: 'Butter', unit: 'kg', qty: 4, cost: 1450, receivedQty: 0 },
      ],
      total: 10200, receivedDate: null,
    },
  ]
  const purchases = [
    {
      id: 'pu1', poId: 'po1', poNo: 'PO-1001', supplierId: 's1', supplierName: 'Al-Noor Flour Mills',
      date: '2026-12-01', note: 'Weekly flour & sugar delivery',
      items: [
        { itemId: 'si-m1', name: 'Flour', unit: 'kg', qty: 25, cost: 180 },
        { itemId: 'si-m2', name: 'Sugar', unit: 'kg', qty: 10, cost: 160 },
      ],
      total: 6100,
    },
  ]
  // Stock movements: signed qty (+ in / − out). Wastage rows double as the
  // wastage history (type === 'wastage'). Seed qtys above are post-movement.
  const stockMovements = [
    { id: 'sm1', date: '2026-12-01', productId: 'si-m1', productName: 'Flour', type: 'purchase', qty: 25, reason: 'PO-1001 received', refId: 'PO-1001' },
    { id: 'sm2', date: '2026-12-01', productId: 'si-m2', productName: 'Sugar', type: 'purchase', qty: 10, reason: 'PO-1001 received', refId: 'PO-1001' },
    { id: 'sm3', date: '2026-12-02', productId: 'p11', productName: 'Zarda', type: 'wastage', qty: -6, reason: 'Expired — batch past expiry date', refId: '' },
    { id: 'sm4', date: TODAY, productId: 'p6', productName: 'Gulab Jamun (2 pc)', type: 'wastage', qty: -4, reason: 'Spoiled in storage', refId: '' },
    { id: 'sm5', date: TODAY, productId: 'p3', productName: 'Chicken Biryani', type: 'sale', qty: -3, reason: 'Order #1186', refId: 'o6' },
  ]

  return {
    version: PHX_VERSION,
    settings, website, whatsapp, customize, loyalty,
    products, materials, recipes, stockItems, suppliers, customers, khataLedger,
    orders, staff, riders, deals, giftCards, expenses, vouchers,
    activityLog, alerts, attendance, payroll, branches, outlets, partners,
    menuCategories, modifierGroups, purchaseOrders, purchases, stockMovements,
    // Precomputed rollups (builders: recompute from rows when rows change).
    rollups: {
      stockValue, totalToCollect, totalExpenses,
      totalSupplierBalance: suppliers.reduce((s, x) => s + x.balance, 0),
      totalRiderCash: riders.reduce((s, x) => s + x.cashWith, 0),
    },
  }
}

// ------------------------------------------------------------ store plumbing
const listeners = new Set()
function notify() { listeners.forEach((fn) => fn()) }

function loadRaw() {
  try {
    const raw = localStorage.getItem(PHX_STORE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && parsed.version === PHX_VERSION) {
        // Migrate stores saved before the inventory collections existed:
        // backfill purchaseOrders / purchases / stockMovements and any
        // expiryDate the seed carries, then persist once.
        const seeded = phxSeed()
        let fixed = false
        for (const k of ['purchaseOrders', 'purchases', 'stockMovements']) {
          if (!Array.isArray(parsed[k])) { parsed[k] = seeded[k]; fixed = true }
        }
        if (Array.isArray(parsed.products)) {
          const seedById = Object.fromEntries(seeded.products.map((p) => [p.id, p]))
          parsed.products.forEach((p) => {
            const s = seedById[p.id]
            if (s && s.expiryDate && !p.expiryDate) { p.expiryDate = s.expiryDate; fixed = true }
          })
        }
        if (fixed) saveRaw(parsed)
        return parsed
      }
    }
  } catch { /* ignore — reseed below */ }
  const seeded = phxSeed()
  saveRaw(seeded)
  return seeded
}
function saveRaw(store) {
  try { localStorage.setItem(PHX_STORE_KEY, JSON.stringify(store)) } catch { /* ignore */ }
}

let cache = null
function getStore() {
  if (!cache) cache = loadRaw()
  return cache
}
function setStore(next) {
  cache = next
  saveRaw(next)
  notify()
}

/** Reset the Phoenix demo store to its seed (and notify subscribers). */
export function resetPhxStore() {
  const seeded = phxSeed()
  setStore(seeded)
  return seeded
}

/** Read-only snapshot (plain object). React components should use usePhxStore(). */
export function phxSnapshot() { return getStore() }

/** List a collection. Object collections (settings/website/whatsapp/customize/loyalty) return the object itself. */
export function phxList(collection) {
  const store = getStore()
  const value = store[collection]
  if (value === undefined) throw new Error(`phx: unknown collection "${collection}"`)
  return value
}

/** Add an item to an array collection. Returns the stored item (with id). */
export function phxAdd(collection, item) {
  const store = getStore()
  const list = store[collection]
  if (!Array.isArray(list)) throw new Error(`phx: "${collection}" is not a list collection`)
  const next = { ...item, id: item.id || `phx_${collection}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}` }
  setStore({ ...store, [collection]: [...list, next] })
  return next
}

/** Update an item by id. For object collections, patch is merged into the object. */
export function phxUpdate(collection, id, patch) {
  const store = getStore()
  const value = store[collection]
  if (value === undefined) throw new Error(`phx: unknown collection "${collection}"`)
  if (!Array.isArray(value)) {
    setStore({ ...store, [collection]: { ...value, ...patch } })
    return store[collection]
  }
  const next = value.map((row) => (row.id === id ? { ...row, ...patch } : row))
  setStore({ ...store, [collection]: next })
  return next.find((row) => row.id === id)
}

/** Remove an item by id from an array collection. Returns true if removed. */
export function phxRemove(collection, id) {
  const store = getStore()
  const list = store[collection]
  if (!Array.isArray(list)) throw new Error(`phx: "${collection}" is not a list collection`)
  const next = list.filter((row) => row.id !== id)
  const removed = next.length !== list.length
  if (removed) setStore({ ...store, [collection]: next })
  return removed
}

/** Recompute the rollup block from current rows (call after bulk edits). */
export function phxRecomputeRollups() {
  const store = getStore()
  const stockValue = store.materials.reduce((s, m) => s + money(m.qty * m.costPerUnit), 0)
  const totalToCollect = store.customers.reduce((s, c) => s + (c.balance || 0), 0)
  const totalExpenses = store.expenses.reduce((s, e) => s + e.amount, 0)
  const rollups = {
    stockValue,
    totalToCollect,
    totalExpenses,
    totalSupplierBalance: store.suppliers.reduce((s, x) => s + (x.balance || 0), 0),
    totalRiderCash: store.riders.reduce((s, x) => s + (x.cashWith || 0), 0),
  }
  setStore({ ...store, rollups })
  return rollups
}

/** Derived KPIs for Today / Reports, computed live from orders + expenses. */
export function phxTodaySummary(store) {
  const s = store || getStore()
  const todayOrders = s.orders.filter((o) => o.date === TODAY)
  const paidToday = todayOrders.filter((o) => o.paymentStatus === 'paid' || o.advancePaid > 0)
  const salesToday = todayOrders.reduce((sum, o) => sum + o.total, 0)
  const collectedToday = todayOrders.reduce((sum, o) => sum + o.advancePaid, 0)
  const itemsSold = todayOrders.reduce((sum, o) => sum + o.items.reduce((a, l) => a + l.qty, 0), 0)
  const monthOrders = s.orders.filter((o) => o.date.startsWith('2026-12'))
  const salesMonth = monthOrders.reduce((sum, o) => sum + o.total, 0)
  // Canonical profit (same formula as computeProfit in adminMoneyShared.jsx):
  // sales − recipe food cost − expenses − salaries paid in the month.
  const recipeCost = (pid) => {
    const r = s.recipes.find((x) => x.productId === pid)
    return r ? (typeof r.costPerUnit === 'number' ? r.costPerUnit : r.lines.reduce((a, l) => {
      const m = s.materials.find((x) => x.id === l.materialId)
      return a + (m ? m.costPerUnit * l.qty : 0)
    }, 0)) : 0
  }
  const foodCostMonth = monthOrders.reduce((sum, o) => sum + o.items.reduce((a, l) => a + recipeCost(l.productId) * l.qty, 0), 0)
  const salariesMonth = s.payroll.filter((p) => p.month === '2026-12').reduce((sum, p) => sum + (p.paid || 0), 0)
  return {
    salesToday, collectedToday, ordersToday: todayOrders.length, paidToday: paidToday.length,
    itemsSold, salesMonth, newOrdersToday: todayOrders.filter((o) => o.status === 'new').length,
    toCollect: s.rollups.totalToCollect, stockValue: s.rollups.stockValue,
    expensesMonth: s.rollups.totalExpenses,
    profitMonth: money(salesMonth - Math.round(foodCostMonth) - s.rollups.totalExpenses - salariesMonth),
  }
}

/** React hook: live store + CRUD bound to this store. Re-renders on any change. */
export function usePhxStore() {
  const store = useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
    () => getStore(),
  )
  useEffect(() => { getStore() }, [])
  return {
    store,
    list: (collection) => store[collection],
    add: (collection, item) => phxAdd(collection, item),
    update: (collection, id, patch) => phxUpdate(collection, id, patch),
    remove: (collection, id) => phxRemove(collection, id),
    reset: resetPhxStore,
    summary: phxTodaySummary(store),
  }
}

/** Stock movement types. qty is signed: positive = stock in, negative = stock out. */
export const STOCK_MOVEMENT_TYPES = ['sale', 'purchase', 'adjustment', 'wastage', 'return']

/**
 * Log one stock movement. Returns the stored row, or null when the call
 * carries nothing to log (missing product/type, or qty 0).
 * Every stock-change path should call this next to the qty update.
 */
export function logStockMovement({ productId, productName, type, qty, reason = '', refId = '', date = TODAY }) {
  if (!productId || !type || !qty) return null
  return phxAdd('stockMovements', { date, productId, productName, type, qty, reason, refId })
}

/**
 * Expiry alerts: rows with an expiryDate that is already past, or falls
 * within `withinDays` of `refDate`. Earliest expiry first (expired rows
 * sort first). Each row gains `status` ('expired' | 'expiring') and
 * `daysLeft` (negative when expired). Accepts `expiryDate` or `expiry_date`.
 */
export function getExpiryAlerts(items, refDate = TODAY, withinDays = 30) {
  const ref = new Date(`${refDate}T00:00:00`)
  return (items || [])
    .filter((p) => p && (p.expiryDate || p.expiry_date))
    .map((p) => {
      const expiryDate = p.expiryDate || p.expiry_date
      const daysLeft = Math.round((new Date(`${expiryDate}T00:00:00`) - ref) / 86400000)
      return { ...p, expiryDate, daysLeft, status: daysLeft < 0 ? 'expired' : 'expiring' }
    })
    .filter((p) => p.daysLeft <= withinDays)
    .sort((a, b) => String(a.expiryDate).localeCompare(String(b.expiryDate)))
}

/** All collection names (array collections + object collections). */
export const PHX_COLLECTIONS = [
  'products', 'materials', 'recipes', 'stockItems', 'suppliers', 'customers',
  'khataLedger', 'orders', 'staff', 'riders', 'deals', 'giftCards', 'expenses',
  'vouchers', 'activityLog', 'alerts', 'attendance', 'payroll', 'branches',
  'outlets', 'partners', 'menuCategories', 'modifierGroups',
  'purchaseOrders', 'purchases', 'stockMovements',
  'settings', 'website', 'whatsapp', 'customize', 'loyalty',
]
