// ZYAM POS v2 — unified data interface.
// Pages call `data.*`. Real mode = Supabase tables/RPCs; demo mode = local-only demo.js.
// Same method signatures and response shapes in both modes (incl. error shapes
// like `insufficient_stock`, so the UI behaves identically).
import { supabase, BACKEND_CONFIGURED, withTimeout, BUSINESS_TIMEOUT_MS } from './supabase.js'
import { rpc } from './rpc.js'
import { demoStore, isDemo, getDemoBusiness } from './demo.js'
import { localToday } from './dates.js'

export { isDemo, getDemoBusiness }

function demo() { return demoStore.get() }

// --- Business resolution -------------------------------------------------
export async function getMyBusinesses() {
  if (isDemo()) return [getDemoBusiness()]
  if (!BACKEND_CONFIGURED) return []
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { data, error } = await withTimeout(
    supabase.from('businesses').select('*').eq('owner_id', user.id).order('created_at', { ascending: true }).order('name', { ascending: true }),
    BUSINESS_TIMEOUT_MS, 'business load',
  )
  if (error) throw error
  return data || []
}

export function getStoredBusinessId() {
  try { return localStorage.getItem('zyam_pos_business_id') } catch { return null }
}
export function storeBusinessId(id) {
  try { localStorage.setItem('zyam_pos_business_id', id) } catch { /* ignore */ }
}

export function getPinSession() {
  try { return JSON.parse(sessionStorage.getItem('zyam_pin_session') || 'null') } catch { return null }
}
export function getPinToken() {
  try { return sessionStorage.getItem('zyam_pin_token') } catch { return null }
}

// --- Dashboard ------------------------------------------------------------
export async function getDashboardData(businessId) {
  if (isDemo()) {
    const s = demo()
    const today = localToday()
    const paidToday = s.orders.filter((o) => o.status === 'paid' && String(o.created_at).slice(0, 10) === today)
    const openToday = s.orders.filter((o) => o.status === 'open')
    const low = s.products.filter((p) => p.stock <= p.low_stock_at)
    const sales = paidToday.reduce((a, o) => a + o.total, 0)
    return {
      todaySales: sales, ordersToday: paidToday.length, openOrders: openToday.length,
      lowStock: low, avgBill: paidToday.length ? Math.round(sales / paidToday.length) : 0,
      recentOrders: [...s.orders].slice(0, 6),
      salesByDay: last7DaysSales(s.orders),
      ordersByStatus: statusDonut(s.orders),
      paymentSplit: paymentSplit(paidToday),
      // Restaurant flow (Counter → Kitchen → Rider → Owner) + top dishes.
      topDishes: topDishes([...paidToday, ...openToday]),
      flow: {
        counter: openToday.length,
        kitchen: (s.kot || []).filter((k) => ['new', 'preparing', 'ready'].includes(k.status)).length,
        rider: s.orders.filter((o) => o.type === 'delivery' && o.status === 'open' && String(o.created_at).slice(0, 10) === today).length,
        owner: paidToday.length,
      },
    }
  }
  if (!BACKEND_CONFIGURED) throw new Error('backend_not_configured')
  const today = localToday()
  const { data: orders, error } = await withTimeout(
    supabase.from('orders').select('*, order_items(*)').eq('business_id', businessId).gte('created_at', `${today}T00:00:00`).order('created_at', { ascending: false }).limit(100),
    BUSINESS_TIMEOUT_MS, 'orders load',
  )
  if (error) throw error
  const paidToday = (orders || []).filter((o) => o.status === 'paid')
  const openToday = (orders || []).filter((o) => o.status === 'open')
  const { data: products } = await supabase.from('products').select('*').eq('business_id', businessId).eq('active', true)
  const low = (products || []).filter((p) => p.stock <= p.low_stock_at)
  const sales = paidToday.reduce((a, o) => a + (o.total || 0), 0)
  const { data: recent } = await supabase.from('orders').select('*, order_items(*)').eq('business_id', businessId).order('created_at', { ascending: false }).limit(6)
  // Kitchen tickets still on the board (new / preparing / ready).
  const { data: kotActive } = await supabase.from('kot_tickets').select('id, status, orders!inner(business_id)').eq('orders.business_id', businessId).in('status', ['new', 'preparing', 'ready'])
  return {
    todaySales: sales, ordersToday: paidToday.length, openOrders: openToday.length,
    lowStock: low, avgBill: paidToday.length ? Math.round(sales / paidToday.length) : 0,
    recentOrders: recent || [],
    salesByDay: last7DaysSales(orders || []),
    ordersByStatus: statusDonut(orders || []),
    paymentSplit: paymentSplit(paidToday),
    topDishes: topDishes([...paidToday, ...openToday]),
    flow: {
      counter: openToday.length,
      kitchen: (kotActive || []).length,
      rider: openToday.filter((o) => o.type === 'delivery').length,
      owner: paidToday.length,
    },
  }
}

// Top dishes today: items aggregated by name across today's orders
// (voided excluded), most-sold first. No invented numbers — empty when
// there are no sales yet.
function topDishes(orders) {
  const by = new Map()
  for (const o of orders) {
    if (o.status === 'voided') continue
    for (const l of (o.items || o.order_items || [])) {
      const name = l.name || l.product_name || '—'
      const ex = by.get(name) || { name, qty: 0, revenue: 0 }
      ex.qty += l.qty || 0
      ex.revenue += (l.line_total ?? (l.price || 0) * (l.qty || 0))
      by.set(name, ex)
    }
  }
  return [...by.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 5)
}

function last7DaysSales(orders) {
  const days = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const dayOrders = orders.filter((o) => String(o.created_at).slice(0, 10) === key && o.status === 'paid')
    days.push({ day: key.slice(5), label: d.toLocaleDateString('en-GB', { weekday: 'short' }), sales: dayOrders.reduce((a, o) => a + (o.total || 0), 0), count: dayOrders.length })
  }
  return days
}
function statusDonut(orders) {
  const paid = orders.filter((o) => o.status === 'paid').length
  const open = orders.filter((o) => o.status === 'open').length
  const voided = orders.filter((o) => o.status === 'voided').length
  return [
    { label: 'paid', value: paid, color: '#C6F135' },
    { label: 'open', value: open, color: '#F59E0B' },
    { label: 'voided', value: voided, color: '#EF4444' },
  ]
}
function paymentSplit(paidOrders) {
  const by = {}
  paidOrders.forEach((o) => { const m = o.payment_method || 'cash'; by[m] = (by[m] || 0) + (o.total || 0) })
  return Object.entries(by).map(([label, value]) => ({ label, value }))
}

// --- Products / categories --------------------------------------------------
export async function listProducts(businessId) {
  if (isDemo()) return demo().products
  const { data, error } = await supabase.from('products').select('*').eq('business_id', businessId).order('name')
  if (error) throw error
  return data || []
}
export async function listCategories(businessId) {
  if (isDemo()) return demo().categories
  const { data, error } = await supabase.from('categories').select('*').eq('business_id', businessId).order('sort_order').order('name')
  if (error) throw error
  return data || []
}
export async function updateProduct(businessId, id, patch) {
  if (isDemo()) {
    const s = demo(); const p = s.products.find((x) => x.id === id)
    if (p) Object.assign(p, patch)
    demoStore.save(s); return p
  }
  const { data, error } = await supabase.from('products').update(patch).eq('id', id).eq('business_id', businessId).select().single()
  if (error) throw error
  return data
}
export async function addProduct(businessId, row) {
  if (row.price < 0 || row.cost < 0) throw new Error('negative_price')
  if (isDemo()) {
    const s = demo(); const p = { id: `p${Date.now()}`, active: true, ...row }
    s.products.push(p); demoStore.save(s); return p
  }
  const { data, error } = await supabase.from('products').insert({ ...row, business_id: businessId }).select().single()
  if (error) throw error
  return data
}

// --- Orders -----------------------------------------------------------------
export async function listOrders(businessId, limit = 100) {
  if (isDemo()) return demo().orders.slice(0, limit)
  const { data, error } = await supabase.from('orders').select('*, order_items(*)').eq('business_id', businessId).order('created_at', { ascending: false }).limit(limit)
  if (error) throw error
  return data || []
}
export async function placeOrder(businessId, payload) {
  // Client-side guard (server re-validates): quantities must be >= 1, ever.
  if (payload.items.some((it) => !Number.isInteger(it.qty) || it.qty < 1)) throw new Error('invalid_qty')
  if (isDemo()) return demoStore.placeOrder(payload)
  // Server contract (017_delivery_address_place_order.sql): place_order(p_business_id, p_branch_id,
  // p_type, p_table_id, p_items, p_payments, p_waiter, p_customer_id, p_pay_full,
  // p_delivery_boy, p_delivery_address). Checkout always pays in full, so p_pay_full=true and the
  // server charges ITS total from p_payments->0.method — client totals are never trusted.
  return rpc.placeOrder({
    p_business_id: businessId,
    p_branch_id: null,
    p_items: payload.items.map((it) => ({ product_id: it.product_id, qty: it.qty })),
    p_type: payload.type, p_table_id: payload.tableId || null,
    p_payments: [{ method: payload.method }],
    p_waiter: payload.waiter || null,
    p_customer_id: payload.customerId || null, p_pay_full: true,
    p_delivery_boy: payload.rider || null,
    p_delivery_address: payload.address || null,
  })
}
export async function voidOrder(businessId, orderId) {
  if (isDemo()) {
    const s = demo(); const o = s.orders.find((x) => x.id === orderId)
    if (o) {
      o.status = 'voided'; o.items.forEach((l) => { const p = s.products.find((x) => x.id === l.product_id); if (p) p.stock += l.qty })
      // A voided order's kitchen tickets leave the board too (the KOT page
      // only shows new/preparing/ready/served, so 'voided' hides them).
      ;(s.kot || []).forEach((k) => { if (k.order_id === orderId) k.status = 'voided' })
    }
    demoStore.save(s); return o
  }
  return rpc.voidOrder({ p_order_id: orderId })
}
export async function recordPayment(businessId, orderId, amount, method, customerId) {
  if (amount <= 0) throw new Error('invalid_amount')
  if (!['cash', 'card', 'easypaisa', 'jazzcash', 'raast', 'udhaar', 'points'].includes(method)) throw new Error('invalid_payment_method')
  if (isDemo()) {
    const s = demo(); const o = s.orders.find((x) => x.id === orderId)
    if (o && o.status !== 'paid') { o.status = 'paid'; o.payment_received = true }
    demoStore.save(s); return o
  }
  return rpc.recordPayment({ p_order_id: orderId, p_amount: amount, p_method: method, p_customer_id: customerId || null })
}

// --- Table merge / split (restaurant) ---------------------------------------
// An OPEN (unpaid) dine-in order: the customer pays at checkout, so the
// merged/split bill stays open on its table. Demo: demoStore.placeOrder
// re-prices from products (deal + 5% GST) and marks 'paid' — the demo's
// standing quirk, same as any demo order. A real KOT ticket is fired by
// place_order on the server; in demo one is appended here, mirroring
// Billing's Send to Kitchen ticket shape.
export async function placeOpenOrder(businessId, { items, tableId, waiter, customerId }) {
  if (isDemo()) {
    const order = demoStore.placeOrder({ items, type: 'dinein', tableId, waiter, customerId, method: 'cash' })
    const s = demoStore.get()
    if (!Array.isArray(s.kot)) s.kot = []
    s.kot.unshift({
      id: `k${Date.now()}`, order_id: order.id, order_no: order.order_no,
      type: 'dinein', waiter_name: waiter || '', status: 'new',
      fired_at: new Date().toISOString(),
      items: items.map((it) => ({ product_id: it.product_id, name: it.name, qty: it.qty })),
      table_id: tableId || null,
    })
    demoStore.save(s)
    return order
  }
  const res = await rpc.placeOrder({
    p_business_id: businessId, p_branch_id: null,
    p_items: items.map((it) => ({ product_id: it.product_id, qty: it.qty, size: it.size || 'Regular' })),
    p_type: 'dinein', p_table_id: tableId || null, p_payments: [],
    p_waiter: waiter || null, p_customer_id: customerId || null,
    p_pay_full: false, p_delivery_boy: null,
  })
  return { id: res.order_id, order_no: res.order_no, total: res.total }
}

const orderItemsFor = (o) => (o.items || o.order_items || []).map((l) => ({
  product_id: l.product_id, name: l.name || l.product_name, qty: l.qty, size: l.size || 'Regular',
}))
const combineItems = (orders) => {
  const byId = new Map()
  for (const o of orders) for (const l of orderItemsFor(o)) {
    const key = `${l.product_id}__${l.size || 'Regular'}`
    const ex = byId.get(key)
    if (ex) ex.qty += l.qty
    else byId.set(key, { ...l })
  }
  return [...byId.values()]
}

// Merge: the source orders are voided FIRST (stock comes back), then one
// combined open order is placed on the target table. If placing fails, the
// sources are re-placed on their own tables (best effort) and the error is
// thrown so the UI can say so — a bill is never silently lost.
export async function mergeTableOrders(businessId, { sourceOrders, targetTableId }) {
  const items = combineItems(sourceOrders)
  const waiter = sourceOrders.find((o) => o.table_id === targetTableId)?.waiter_name
    || sourceOrders[0]?.waiter_name || ''
  for (const o of sourceOrders) await voidOrder(businessId, o.id)
  try {
    return await placeOpenOrder(businessId, { items, tableId: targetTableId, waiter })
  } catch (e) {
    for (const o of sourceOrders) {
      try { await placeOpenOrder(businessId, { items: orderItemsFor(o), tableId: o.table_id, waiter: o.waiter_name || '' }) } catch { /* best effort restore */ }
    }
    throw e
  }
}

// Split: move `moved` lines (each { product_id, qty, size }) to a free
// table; the remainder stays on the source table as a fresh open order.
// Moving EVERYTHING is a table move (no remainder order is placed).
export async function splitTableOrder(businessId, { sourceOrder, moved, targetTableId }) {
  const all = orderItemsFor(sourceOrder)
  const movedItems = moved.filter((m) => m.qty > 0)
  const remainder = all.map((l) => {
    const m = movedItems.find((x) => x.product_id === l.product_id && (x.size || 'Regular') === (l.size || 'Regular'))
    return m ? { ...l, qty: l.qty - m.qty } : l
  }).filter((l) => l.qty > 0)
  await voidOrder(businessId, sourceOrder.id)
  try {
    const placed = await placeOpenOrder(businessId, { items: movedItems, tableId: targetTableId, waiter: sourceOrder.waiter_name || '' })
    if (remainder.length) {
      await placeOpenOrder(businessId, { items: remainder, tableId: sourceOrder.table_id, waiter: sourceOrder.waiter_name || '' })
    }
    return placed
  } catch (e) {
    try { await placeOpenOrder(businessId, { items: all, tableId: sourceOrder.table_id, waiter: sourceOrder.waiter_name || '' }) } catch { /* best effort restore */ }
    throw e
  }
}
export async function listTables(businessId) {
  if (isDemo()) return demo().tables
  const { data, error } = await supabase.from('pos_tables').select('*').eq('business_id', businessId).order('label')
  if (error) throw error
  return data || []
}
export async function listKot(businessId) {
  if (isDemo()) return demo().kot
  const { data, error } = await supabase.from('kot_tickets').select('*, orders(*)').eq('orders.business_id', businessId).order('fired_at', { ascending: false })
  if (error) throw error
  return (data || []).filter((k) => k.orders?.status !== 'voided')
}
export async function advanceKot(ticketId, nextStatus) {
  if (isDemo()) {
    const s = demo(); const k = s.kot.find((x) => x.id === ticketId)
    if (k) k.status = nextStatus
    demoStore.save(s); return k
  }
  return rpc.setKotStatus({ p_ticket_id: ticketId, p_status: nextStatus })
}

// --- Customers / staff / deals --------------------------------------------------
export async function listCustomers(businessId) {
  if (isDemo()) return demo().customers
  const { data, error } = await supabase.from('customers').select('*').eq('business_id', businessId).order('name')
  if (error) throw error
  return data || []
}
export async function addCustomer(businessId, row) {
  if (isDemo()) { const s = demo(); const c = { id: `cu${Date.now()}`, balance: 0, points: 0, ...row }; s.customers.push(c); demoStore.save(s); return c }
  const { data, error } = await supabase.from('customers').insert({ ...row, business_id: businessId }).select().single()
  if (error) throw error
  return data
}
export async function listLedger(businessId, customerId) {
  if (isDemo()) return demo().ledger.filter((l) => l.customer_id === customerId)
  const { data, error } = await supabase.from('customer_ledger').select('*').eq('business_id', businessId).eq('customer_id', customerId).order('created_at', { ascending: false }).limit(100)
  if (error) throw error
  return data || []
}
export async function addLedgerEntry(businessId, row) {
  if (row.amount <= 0) throw new Error('invalid_amount')
  if (isDemo()) {
    const s = demo(); const e = { id: `l${Date.now()}`, created_at: new Date().toISOString(), ...row }; s.ledger.push(e)
    const c = s.customers.find((x) => x.id === row.customer_id)
    if (c) c.balance = (c.balance || 0) + (row.kind === 'debit' ? row.amount : -row.amount)
    demoStore.save(s); return e
  }
  const { data, error } = await supabase.from('customer_ledger').insert({ ...row, business_id: businessId }).select().single()
  if (error) throw error
  return data
}
export async function listStaff(businessId) {
  if (isDemo()) return demo().staff
  const { data, error } = await supabase.from('staff').select('id, name, role, active').eq('business_id', businessId).order('name')
  if (error) throw error
  return data || []
}
export async function addStaff(businessId, row) {
  if (isDemo()) { const s = demo(); const m = { id: `st${Date.now()}`, active: true, ...row }; s.staff.push(m); demoStore.save(s); return m }
  const { data, error } = await supabase.from('staff').insert({ ...row, business_id: businessId }).select().single()
  if (error) throw error
  return data
}
export async function listDeals(businessId) {
  if (isDemo()) return demo().deals
  const { data, error } = await supabase.from('deals').select('*').eq('business_id', businessId).order('name')
  if (error) throw error
  return data || []
}
export async function addDeal(businessId, row) {
  if (row.kind === 'percent' && row.value > 100) throw new Error('percent_max')
  if (row.value < 0) throw new Error('negative_value')
  if (isDemo()) { const s = demo(); const d = { id: `d${Date.now()}`, ...row }; s.deals.push(d); demoStore.save(s); return d }
  const { data, error } = await supabase.from('deals').insert({ ...row, business_id: businessId }).select().single()
  if (error) throw error
  return data
}

// --- School ---------------------------------------------------------------------
export async function listStudents(businessId) {
  if (isDemo()) return demo().students
  const { data, error } = await supabase.from('students').select('*').eq('business_id', businessId).order('class').order('name')
  if (error) throw error
  return data || []
}
export async function addStudent(businessId, row) {
  if (isDemo()) {
    const s = demo(); const n = 100 + s.students.length + 1
    const st = { id: `s${Date.now()}`, reg_no: row.reg_no || `BFS-${n}`, ...row }
    s.students.push(st); demoStore.save(s); return st
  }
  const { data, error } = await supabase.from('students').insert({ ...row, business_id: businessId }).select().single()
  if (error) throw error
  return data
}
export async function listVouchers(businessId) {
  if (isDemo()) return demo().vouchers
  const { data, error } = await supabase.from('fee_vouchers').select('*, students(name)').eq('business_id', businessId).order('due_date')
  if (error) throw error
  return (data || []).map((v) => ({ ...v, student_name: v.students?.name || '' }))
}
export async function listFeeHeads(businessId) {
  if (isDemo()) return demo().feeHeads
  const { data, error } = await supabase.from('fee_heads').select('*').eq('business_id', businessId).order('name')
  if (error) throw error
  return data || []
}
export async function addFeeHead(businessId, row) {
  if (isDemo()) { const s = demo(); const h = { id: `fh${Date.now()}`, ...row }; s.feeHeads.push(h); demoStore.save(s); return h }
  const { data, error } = await supabase.from('fee_heads').insert({ ...row, business_id: businessId }).select().single()
  if (error) throw error
  return data
}
export async function collectFee(businessId, voucherId, amount, method, head) {
  if (isDemo()) {
    const s = demo(); const v = s.vouchers.find((x) => x.id === voucherId)
    if (!v) throw new Error('not_found')
    if (amount <= 0 || amount > v.balance) throw new Error('invalid_amount')
    v.paid += amount; v.balance -= amount
    v.status = v.balance === 0 ? 'paid' : 'partial'
    demoStore.save(s); return v
  }
  return rpc.recordFeeCollection({ p_voucher_id: voucherId, p_amount: amount, p_method: method, p_head: head })
}
export async function listTeachers(businessId) {
  if (isDemo()) return demo().teachers
  const { data, error } = await supabase.from('teachers').select('*').eq('business_id', businessId).order('name')
  if (error) throw error
  return data || []
}
export async function addTeacher(businessId, row) {
  if (isDemo()) { const s = demo(); const tchr = { id: `t${Date.now()}`, ...row }; s.teachers.push(tchr); demoStore.save(s); return tchr }
  const { data, error } = await supabase.from('teachers').insert({ ...row, business_id: businessId }).select().single()
  if (error) throw error
  return data
}

// --- Reports / Accounts -------------------------------------------------------------
export async function getReportData(businessId, from, to) {
  const orders = await listOrders(businessId, 500)
  const paid = orders.filter((o) => o.status === 'paid' && String(o.created_at).slice(0, 10) >= from && String(o.created_at).slice(0, 10) <= to)
  const total = paid.reduce((a, o) => a + (o.total || 0), 0)
  const profit = paid.reduce((a, o) => a + ((o.total || 0) - (o.cost_total || 0)), 0)
  const discount = paid.reduce((a, o) => a + (o.discount || 0), 0)
  const byMethod = {}
  paid.forEach((o) => { const m = o.payment_method || 'cash'; byMethod[m] = (byMethod[m] || 0) + (o.total || 0) })
  const byItem = {}
  paid.forEach((o) => (o.items || o.order_items || []).forEach((l) => {
    const name = l.name || ''; const key = name
    byItem[key] = byItem[key] || { name, qty: 0, revenue: 0 }
    byItem[key].qty += l.qty || 0; byItem[key].revenue += l.line_total || 0
  }))
  const topItems = Object.values(byItem).sort((a, b) => b.revenue - a.revenue).slice(0, 10)
  const products = await listProducts(businessId)
  const lowStock = products.filter((p) => p.stock <= p.low_stock_at)
  return { paid, total, profit, discount, byMethod, topItems, lowStock }
}

export const COA_SEED = [
  ['1000', 'Assets', 'asset'], ['1100', 'Cash in Hand', 'asset'], ['1110', 'Bank — Current Account', 'asset'],
  ['1120', 'JazzCash Account', 'asset'], ['1130', 'Easypaisa Account', 'asset'], ['1140', 'Petty Cash', 'asset'],
  ['1200', 'Accounts Receivable (Udhaar)', 'asset'], ['1210', 'Advances to Staff', 'asset'],
  ['1220', 'Prepaid Expenses', 'asset'],
  ['1300', 'Inventory / Stock', 'asset'], ['1310', 'Stock — Raw Material', 'asset'],
  ['1400', 'Fixed Assets', 'asset'], ['1410', 'Furniture & Fixtures', 'asset'],
  ['1420', 'Equipment', 'asset'], ['1430', 'Computers & POS Hardware', 'asset'],
  ['1440', 'Motor Vehicles', 'asset'], ['1450', 'Leasehold Improvements', 'asset'],
  ['2000', 'Liabilities', 'liability'], ['2100', 'Accounts Payable', 'liability'], ['2200', 'GST Payable', 'liability'],
  ['2210', 'Withholding Tax Payable', 'liability'], ['2220', 'EOBI / Social Security Payable', 'liability'],
  ['2300', 'Salaries Payable', 'liability'], ['2400', 'Loans Payable', 'liability'],
  ['2410', 'Short-term Loan', 'liability'],
  ['3000', 'Equity', 'equity'], ['3100', "Owner's Capital", 'equity'], ['3200', 'Retained Earnings', 'equity'],
  ['3300', 'Drawings', 'equity'],
  ['4000', 'Income', 'income'], ['4100', 'Sales — Dine-in', 'income'], ['4110', 'Sales — Takeaway', 'income'],
  ['4120', 'Sales — Delivery', 'income'], ['4130', 'Sales — Online', 'income'], ['4200', 'Fee Income', 'income'],
  ['4210', 'Admission Fee Income', 'income'], ['4220', 'Delivery Charges Income', 'income'],
  ['4300', 'Other Income', 'income'], ['4310', 'Discount Received', 'income'], ['4320', 'Service Charges', 'income'],
  ['5000', 'Expenses', 'expense'], ['5100', 'Cost of Goods Sold', 'expense'], ['5200', 'Salaries & Wages', 'expense'],
  ['5210', 'Rent', 'expense'], ['5220', 'Utilities (Electricity / Gas / Water)', 'expense'],
  ['5230', 'Internet & Phone', 'expense'], ['5240', 'Fuel & Transport', 'expense'],
  ['5250', 'Marketing & Advertising', 'expense'], ['5260', 'Repairs & Maintenance', 'expense'],
  ['5270', 'Packaging', 'expense'], ['5280', 'Stationery & Printing', 'expense'],
  ['5290', 'Bank Charges', 'expense'], ['5300', 'Miscellaneous Expenses', 'expense'],
  ['5310', 'Travelling', 'expense'], ['5320', 'Entertainment', 'expense'],
  ['5330', 'Insurance', 'expense'], ['5340', 'Depreciation', 'expense'],
].map(([code, name, type]) => ({ code, name, type, is_system: true, is_active: true }))

export async function listAccounts(businessId) {
  if (isDemo()) {
    try { const raw = localStorage.getItem('zyam-demo-accounts'); if (raw) return JSON.parse(raw) } catch { /* ignore */ }
    return COA_SEED.map((a, i) => ({ id: `a${i}`, ...a, balance: 0 }))
  }
  const { data, error } = await supabase.from('chart_accounts').select('*').eq('business_id', businessId).order('code')
  if (error) throw error
  return data || []
}
export async function listJournal(businessId) {
  if (isDemo()) {
    try { return JSON.parse(localStorage.getItem('zyam-demo-journal') || '[]') } catch { return [] }
  }
  const { data, error } = await supabase.from('journal_entries').select('*, journal_lines(*)').eq('business_id', businessId).order('entry_date', { ascending: false }).limit(100)
  if (error) throw error
  return data || []
}
export async function postJournal(businessId, entry) {
  const debits = entry.lines.reduce((a, l) => a + (l.debit || 0), 0)
  const credits = entry.lines.reduce((a, l) => a + (l.credit || 0), 0)
  if (debits !== credits || debits === 0 || entry.lines.filter((l) => l.debit || l.credit).length < 2) throw new Error('unbalanced')
  if (isDemo()) {
    const j = JSON.parse(localStorage.getItem('zyam-demo-journal') || '[]')
    j.unshift({ id: `j${Date.now()}`, entry_no: j.length + 1, ...entry })
    try { localStorage.setItem('zyam-demo-journal', JSON.stringify(j)) } catch { /* ignore */ }
    return j[0]
  }
  return rpc.postJournalEntry({ p_business_id: businessId, p_entry_date: entry.entry_date, p_narration: entry.narration, p_is_opening: !!entry.is_opening, p_lines: entry.lines })
}

// --- Public (order web / school site) -------------------------------------------------
export async function getPublicOrderSite(slug) {
  if (isDemo()) {
    const s = demo()
    return { business: getDemoBusiness(), products: s.products, payments: getDemoBusiness().settings.payments }
  }
  return rpc.getPublicOrderSite({ p_slug: slug })
}
export async function getPublicSchoolSite(slug) {
  if (isDemo()) {
    return { business: getDemoBusiness(), students_count: demo().students.length, teachers_count: demo().teachers.length, rooms_count: 12, announcements: [{ title: 'Admissions open for 2027', body: 'New admissions for all classes are now open.' }], classes: ['Nursery', '1st', '5th', '6th', '7th'] }
  }
  return rpc.getPublicSchoolSite({ p_slug: slug })
}
