// ZYAM POS v4 — Manual Chart of Accounts + manual Expenses (2026-12-07).
// COA-MANUAL: everything in this file is new. Demo mode = localStorage only
// (zyam-demo-accounts / zyam-demo-journal, same keys data.js uses); real mode
// = chart_accounts + post_journal_entry RPC. Journal rows are NEVER edited or
// deleted — an expense edit/delete posts a REVERSAL entry instead.
// Design direction (Zyam 2026-12-07): motion, icons over text, big icon
// buttons — the pages using this lib reuse the existing motion system
// (stagger / pressable / grow-x / modal-pop), no new animation system.
import { supabase } from './supabase.js'
import { isDemo } from './demo.js'
import { listAccounts, listJournal, postJournal, COA_SEED } from './data.js'
import { localToday } from './dates.js'

export const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense']
export const TYPE_META = {
  asset: { min: 1000, max: 1999, start: 1000 },
  liability: { min: 2000, max: 2999, start: 2000 },
  equity: { min: 3000, max: 3999, start: 3000 },
  income: { min: 4000, max: 4999, start: 4000 },
  expense: { min: 5000, max: 5999, start: 5000 },
}

export function typeForCode(code) {
  const n = Number(code)
  if (!Number.isFinite(n)) return null
  for (const [type, m] of Object.entries(TYPE_META)) if (n >= m.min && n <= m.max) return type
  return null
}

/** Next free code for a type: highest code in its range + 10 (or range start). */
export function nextCode(accounts, type) {
  const meta = TYPE_META[type]
  if (!meta) throw new Error('invalid_type')
  const codes = (accounts || [])
    .filter((a) => a.type === type)
    .map((a) => Number(a.code))
    .filter((n) => Number.isFinite(n) && n >= meta.min && n <= meta.max)
  const next = codes.length ? Math.max(...codes) + 10 : meta.start
  if (next > meta.max) throw new Error('code_range_full')
  return String(next)
}

// --- Urdu names for the 57 seeded SQL heads -------------------------------
// Verbatim (code, english, urdu) from ~/workspace/zyam-pos-guide/build_coa.py
// (itself extracted from 008 + 012_coa_expansion_pakistan.sql). The demo seed
// uses different codes/names, so names are matched by English name too;
// a few demo names are the same head under a shorter name (e.g. demo
// "JazzCash Account" = SQL "JazzCash Wallet") — those aliases reuse the SQL
// head's Urdu, never an invented translation. No match → English only.
export const COA_URDU_BY_CODE = {
  '1010': 'ہاتھ میں نقدی', '1011': 'پیٹی کیش', '1020': 'بینک میں نقدی',
  '1021': 'کرنٹ اکاؤنٹ', '1022': 'سیونگز اکاؤنٹ', '1030': 'وصولیاں / ادھار',
  '1040': 'اسٹاک', '1050': 'پیشگی اخراجات', '1060': 'مستقل اثاثے',
  '1061': 'فرنیچر اور فکسچر', '1062': 'آلات', '1070': 'موبائل والیٹ',
  '1071': 'ایزی پیسہ والیٹ', '1072': 'جاز کیش والیٹ', '1080': 'سپلائرز کو پیشگی ادائیگی',
  '1090': 'سیکیورٹی ڈپازٹ',
  '2010': 'واجب الادا رقم', '2020': 'جی ایس ٹی / سیلز ٹیکس',
  '2021': 'سروسز سیلز ٹیکس (پی آر اے)', '2030': 'ودہولڈنگ ٹیکس',
  '2040': 'تنخواہیں واجب الادا', '2050': 'قرضے', '2060': 'ای او بی آئی',
  '2070': 'پروویڈنٹ فنڈ', '2080': 'گاہکوں سے پیشگی وصولی', '2090': 'انکم ٹیکس',
  '3010': 'مالک کا سرمایہ', '3020': 'ذاتی نکالی گئی رقم', '3030': 'بچا ہوا منافع',
  '4010': 'فروخت', '4020': 'فروخت واپسی', '4030': 'خدمات کی آمدنی',
  '4040': 'دیگر آمدنی', '4050': 'ڈیلیوری چارجز کی آمدنی',
  '5010': 'خریداری', '5020': 'خریداری واپسی', '5030': 'تنخواہیں اور اجرت',
  '5040': 'کرایہ', '5050': 'بجلی، گیس، پانی', '5051': 'بجلی', '5052': 'گیس',
  '5053': 'پانی', '5060': 'مارکیٹنگ اور اشتہارات', '5070': 'مرمت اور دیکھ بھال',
  '5080': 'متفرق اخراجات', '5090': 'ایندھن اور ٹرانسپورٹ', '5100': 'بینک چارجز',
  '5110': 'انٹرنیٹ اور ٹیلیفون', '5120': 'پرنٹنگ اور اسٹیشنری', '5130': 'بیمہ',
  '5140': 'فرسودگی', '5150': 'قانونی اور پیشہ ورانہ فیس', '5160': 'عطیات اور زکوة',
  '5170': 'ناقابل وصول قرضے', '5180': 'پیکنگ', '5190': 'عملے کی فلاح و بہبود',
  '5200': 'ای او بی آئی — آجر کا حصہ',
}
const SQL_NAME_BY_CODE = {
  '1010': 'Cash in Hand', '1011': 'Petty Cash', '1020': 'Cash at Bank',
  '1021': 'Bank — Current Account', '1022': 'Bank — Savings Account',
  '1030': 'Accounts Receivable / Udhaar', '1040': 'Inventory / Stock',
  '1050': 'Prepaid Expenses', '1060': 'Fixed Assets', '1061': 'Furniture & Fixtures',
  '1062': 'Equipment', '1070': 'Mobile Wallet — Easypaisa / JazzCash',
  '1071': 'Easypaisa Wallet', '1072': 'JazzCash Wallet', '1080': 'Advances to Suppliers',
  '1090': 'Security Deposits', '2010': 'Accounts Payable', '2020': 'GST / Sales Tax Payable',
  '2021': 'Sales Tax on Services (PRA) Payable', '2030': 'Withholding Tax Payable',
  '2040': 'Salaries Payable', '2050': 'Loans / Borrowings', '2060': 'EOBI Payable',
  '2070': 'Provident Fund Payable', '2080': 'Advance from Customers',
  '2090': 'Income Tax Payable', '3010': "Owner's Capital", '3020': 'Drawings',
  '3030': 'Retained Earnings', '4010': 'Sales', '4020': 'Sales Returns',
  '4030': 'Service Income', '4040': 'Other Income', '4050': 'Delivery Charges Income',
  '5010': 'Purchases', '5020': 'Purchase Returns', '5030': 'Salaries & Wages',
  '5040': 'Rent', '5050': 'Utilities', '5051': 'Electricity', '5052': 'Gas',
  '5053': 'Water', '5060': 'Marketing & Advertising', '5070': 'Repairs & Maintenance',
  '5080': 'Miscellaneous Expenses', '5090': 'Fuel & Transport', '5100': 'Bank Charges',
  '5110': 'Internet & Telephone', '5120': 'Printing & Stationery', '5130': 'Insurance',
  '5140': 'Depreciation', '5150': 'Legal & Professional Fees', '5160': 'Donations & Zakat',
  '5170': 'Bad Debts', '5180': 'Packaging', '5190': 'Staff Welfare',
  '5200': 'EOBI — Employer Contribution',
}
export const COA_URDU_BY_NAME = Object.fromEntries(
  Object.entries(SQL_NAME_BY_CODE).map(([code, name]) => [name, COA_URDU_BY_CODE[code]]),
)
// Demo-seed names that are the same head under a shorter name.
Object.assign(COA_URDU_BY_NAME, {
  'JazzCash Account': COA_URDU_BY_CODE['1072'],
  'Easypaisa Account': COA_URDU_BY_CODE['1071'],
  'Accounts Receivable (Udhaar)': COA_URDU_BY_CODE['1030'],
  'GST Payable': COA_URDU_BY_CODE['2020'],
  'EOBI / Social Security Payable': COA_URDU_BY_CODE['2060'],
  'Loans Payable': COA_URDU_BY_CODE['2050'],
  'Utilities (Electricity / Gas / Water)': COA_URDU_BY_CODE['5050'],
  'Internet & Phone': COA_URDU_BY_CODE['5110'],
  'Fuel & Transport': COA_URDU_BY_CODE['5090'],
  'Stationery & Printing': COA_URDU_BY_CODE['5120'],
})

/** Urdu name for a head: typed-in name first, then the seeded map, else ''. */
export function urduNameFor(account) {
  if (!account) return ''
  return account.nameUr || account.name_ur
    || COA_URDU_BY_CODE[String(account.code)]
    || COA_URDU_BY_NAME[account.name]
    || ''
}

// --- Demo persistence -------------------------------------------------------
// Demo listAccounts() reads this key, else COA_SEED — mirror that here.
const DEMO_ACCOUNTS_KEY = 'zyam-demo-accounts'
const urduSidecarKey = (businessId) => `zyam-coa-ur-${businessId || 'demo'}`
function readDemoAccounts() {
  try {
    const raw = localStorage.getItem(DEMO_ACCOUNTS_KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* ignore */ }
  return COA_SEED.map((a, i) => ({ id: `a${i}`, ...a, balance: 0 }))
}
function saveDemoAccounts(list) {
  try { localStorage.setItem(DEMO_ACCOUNTS_KEY, JSON.stringify(list)) } catch { /* ignore */ }
}
// Real mode: chart_accounts has no name_ur column, so a custom head's Urdu
// name lives in a per-business local sidecar (keyed by id + code).
function readUrduSidecar(businessId) {
  try { return JSON.parse(localStorage.getItem(urduSidecarKey(businessId)) || '{}') } catch { return {} }
}
function saveUrduSidecar(businessId, map) {
  try { localStorage.setItem(urduSidecarKey(businessId), JSON.stringify(map)) } catch { /* ignore */ }
}
function withSidecarUrdu(businessId, accounts) {
  const side = readUrduSidecar(businessId)
  return accounts.map((a) => (side[a.id] || side[a.code]) && !a.nameUr
    ? { ...a, nameUr: side[a.id] || side[a.code] } : a)
}

// Demo seed rows predate the is_system flag (COA_SEED had none until
// 2026-12-07) — a saved demo list may carry seed heads without it.
// Normalise: missing flag + non-custom id = system head. Real-mode rows
// always carry the flag from SQL, so this is a no-op there.
function normalizeAccounts(list) {
  return (list || []).map((a) => (a.is_system === undefined
    ? { ...a, is_system: !String(a.id || '').startsWith('a-custom-') }
    : a))
}
async function loadAccounts(businessId) {
  return normalizeAccounts(await listAccounts(businessId))
}

// --- Custom heads -----------------------------------------------------------
function validateHeadInput(accounts, type, code, name, excludeId) {
  const meta = TYPE_META[type]
  if (!meta) throw new Error('invalid_type')
  const cleanName = String(name || '').trim()
  if (!cleanName) throw new Error('name_required')
  const n = Number(code)
  if (!/^\d{4}$/.test(String(code)) || !Number.isFinite(n) || n < meta.min || n > meta.max) {
    throw new Error('code_out_of_range')
  }
  if ((accounts || []).some((a) => String(a.code) === String(code) && a.id !== excludeId)) {
    throw new Error('code_taken')
  }
  return cleanName
}

export async function addCustomHead(businessId, { type, code, name, nameUr }) {
  const accounts = await loadAccounts(businessId)
  const cleanName = validateHeadInput(accounts, type, code, name)
  const ur = String(nameUr || '').trim()
  if (isDemo()) {
    const list = readDemoAccounts()
    const head = {
      id: `a-custom-${Date.now()}`, code: String(code), name: cleanName,
      nameUr: ur, type, is_system: false, is_active: true, balance: 0,
    }
    list.push(head)
    saveDemoAccounts(list)
    return head
  }
  const { data, error } = await supabase.from('chart_accounts')
    .insert({ business_id: businessId, code: String(code), name: cleanName, type, is_system: false, is_active: true })
    .select().single()
  if (error) throw error
  if (ur) {
    const side = readUrduSidecar(businessId)
    side[data.id] = ur
    side[data.code] = ur
    saveUrduSidecar(businessId, side)
  }
  return { ...data, nameUr: ur }
}

/** Edit a CUSTOM head only (seeded 57 are view-only). Name / code / Urdu name. */
export async function updateCustomHead(businessId, id, { name, nameUr, code }) {
  const accounts = await loadAccounts(businessId)
  const head = accounts.find((a) => a.id === id)
  if (!head) throw new Error('not_found')
  if (head.is_system) throw new Error('system_head_readonly')
  const cleanName = validateHeadInput(accounts, head.type, code ?? head.code, name ?? head.name, id)
  const ur = String(nameUr ?? head.nameUr ?? '').trim()
  if (isDemo()) {
    const list = readDemoAccounts()
    const row = list.find((a) => a.id === id)
    if (!row) throw new Error('not_found')
    row.name = cleanName
    row.code = String(code ?? head.code)
    row.nameUr = ur
    saveDemoAccounts(list)
    return row
  }
  const { data, error } = await supabase.from('chart_accounts')
    .update({ name: cleanName, code: String(code ?? head.code) })
    .eq('id', id).eq('business_id', businessId).select().single()
  if (error) throw error
  const side = readUrduSidecar(businessId)
  if (ur) { side[data.id] = ur; side[data.code] = ur } else { delete side[data.id]; delete side[data.code] }
  saveUrduSidecar(businessId, side)
  return { ...data, nameUr: ur }
}

/** Hide / restore any head (seeded or custom). There is NO delete grant —
 *  "delete" is always deactivation, never a DELETE query. */
export async function setHeadActive(businessId, id, active) {
  if (isDemo()) {
    const list = readDemoAccounts()
    const row = list.find((a) => a.id === id)
    if (!row) throw new Error('not_found')
    row.is_active = Boolean(active)
    saveDemoAccounts(list)
    return row
  }
  const { data, error } = await supabase.from('chart_accounts')
    .update({ is_active: Boolean(active) })
    .eq('id', id).eq('business_id', businessId).select().single()
  if (error) throw error
  return data
}

// --- Balances ---------------------------------------------------------------
function balancesFromJournal(journal) {
  const bal = new Map()
  for (const e of journal || []) {
    for (const l of (e.journal_lines || e.lines || [])) {
      bal.set(l.account_id, (bal.get(l.account_id) || 0) + (Number(l.debit) || 0) - (Number(l.credit) || 0))
    }
  }
  return bal
}

/** Accounts with real balances (debits − credits per account from journal
 *  lines). Real mode tries the fn_account_balances RPC (migration 016);
 *  until 016 lands live it falls back to the last 100 journal entries
 *  (listJournal's limit — older entries are missed, noted in BUILD-LOG). */
export async function listAccountsWithBalances(businessId) {
  const accounts = withSidecarUrdu(businessId, await loadAccounts(businessId))
  if (isDemo()) {
    const bal = balancesFromJournal(await listJournal(businessId))
    return accounts.map((a) => ({ ...a, balance: bal.get(a.id) || 0 }))
  }
  try {
    const { data, error } = await supabase.rpc('fn_account_balances', { p_business_id: businessId })
    if (error) throw error
    const bal = new Map((data || []).map((r) => [r.account_id, Number(r.balance) || 0]))
    return accounts.map((a) => ({ ...a, balance: bal.get(a.id) || 0 }))
  } catch {
    const bal = balancesFromJournal(await listJournal(businessId).catch(() => []))
    return accounts.map((a) => ({ ...a, balance: bal.get(a.id) || 0, _balancesCapped: true }))
  }
}

// --- Expenses ---------------------------------------------------------------
/** Asset heads money can be paid from — matches BOTH the SQL seed codes
 *  (Cash in Hand / Cash at Bank / Mobile Wallet / Petty Cash) and the demo
 *  seed (Cash in Hand / Bank / JazzCash / Easypaisa / Petty Cash). */
const PAY_FROM_RE = /cash|bank|wallet|jazzcash|easypaisa|petty/i
export function isPayFromAccount(a) {
  return a?.type === 'asset' && PAY_FROM_RE.test(a?.name || '')
}
export function payFromAccounts(accounts) {
  return (accounts || []).filter((a) => a.is_active !== false && isPayFromAccount(a))
}
export function expenseAccounts(accounts) {
  return (accounts || []).filter((a) => a.type === 'expense' && a.is_active !== false)
}

/** One balanced journal entry: Dr expense head / Cr asset head. */
export async function postExpense(businessId, { date, expenseAccountId, payFromAccountId, amount, note }) {
  const amt = Number(amount)
  if (!Number.isFinite(amt) || amt <= 0) throw new Error('invalid_amount')
  const accounts = await loadAccounts(businessId)
  const exp = accounts.find((a) => a.id === expenseAccountId)
  const pay = accounts.find((a) => a.id === payFromAccountId)
  if (!exp || exp.type !== 'expense') throw new Error('expense_head_not_found')
  if (!pay || pay.type !== 'asset') throw new Error('pay_from_not_found')
  if (exp.is_active === false || pay.is_active === false) throw new Error('account_inactive')
  const narration = `Expense — ${String(note || '').trim() || exp.name}`
  return postJournal(businessId, {
    entry_date: date || localToday(),
    narration,
    is_opening: false,
    lines: [
      { account_id: exp.id, debit: amt, credit: 0 },
      { account_id: pay.id, debit: 0, credit: amt },
    ],
  })
}

const REVERSAL_RE = /^Reversal of entry #(\d+)$/

/** Expenses derived from the journal — so they always match Accounts P&L.
 *  Returns { items (active), reversedItems, reversedCount }. A reversed
 *  original + its reversal are hidden from `items` by default. */
export async function listExpenses(businessId, { includeReversed = false } = {}) {
  const [accounts, journal] = await Promise.all([loadAccounts(businessId), listJournal(businessId)])
  const byId = new Map(accounts.map((a) => [a.id, a]))
  const reversedNos = new Set()
  for (const e of journal || []) {
    const m = REVERSAL_RE.exec(String(e.narration || '').trim())
    if (m) reversedNos.add(Number(m[1]))
  }
  const items = []
  const reversedItems = []
  for (const e of journal || []) {
    if (REVERSAL_RE.test(String(e.narration || '').trim())) continue
    const lines = e.journal_lines || e.lines || []
    const debit = lines.find((l) => (Number(l.debit) || 0) > 0 && byId.get(l.account_id)?.type === 'expense')
    if (!debit) continue
    const credit = lines.find((l) => (Number(l.credit) || 0) > 0)
    const head = byId.get(debit.account_id)
    const payFrom = credit ? byId.get(credit.account_id) : null
    const note = String(e.narration || '').replace(/^Expense — /, '')
    const item = {
      id: e.id,
      entryNo: e.entry_no,
      date: String(e.entry_date || '').slice(0, 10),
      headName: head?.name || '—',
      headCode: head?.code || '',
      headId: debit.account_id,
      amount: Number(debit.debit) || 0,
      payFromName: payFrom?.name || '—',
      payFromId: credit?.account_id || '',
      note: note === head?.name ? '' : note,
      reversed: reversedNos.has(Number(e.entry_no)),
    }
    if (item.reversed) reversedItems.push(item)
    else items.push(item)
  }
  const byDate = (a, b) => b.date.localeCompare(a.date) || (b.entryNo || 0) - (a.entryNo || 0)
  items.sort(byDate)
  reversedItems.sort(byDate)
  return {
    items: includeReversed ? [...items, ...reversedItems] : items,
    reversedItems,
    reversedCount: reversedItems.length,
  }
}

/** Delete = post a reversing entry (Dr/Cr swapped). Journal rows are never
 *  edited or deleted, in either mode. */
export async function reverseExpense(businessId, expense) {
  const accounts = await loadAccounts(businessId)
  const exp = accounts.find((a) => a.id === expense.headId)
  const pay = accounts.find((a) => a.id === expense.payFromId)
  if (!exp || !pay) throw new Error('account_not_found')
  return postJournal(businessId, {
    entry_date: localToday(),
    narration: `Reversal of entry #${expense.entryNo}`,
    is_opening: false,
    lines: [
      { account_id: pay.id, debit: expense.amount, credit: 0 },
      { account_id: exp.id, debit: 0, credit: expense.amount },
    ],
  })
}

/** Edit = reverse the original, then post the new expense. */
export async function editExpense(businessId, expense, patch) {
  await reverseExpense(businessId, expense)
  return postExpense(businessId, patch)
}
