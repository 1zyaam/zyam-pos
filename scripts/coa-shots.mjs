// COA-MANUAL verification shots (2026-12-07).
// Manual Chart of Accounts + Expenses, demo restaurant (Ali's Cafe):
// Settings COA card -> Chart of Accounts (grouped, icon-led) -> add a custom
// head -> Expenses (form + totals + list) -> Dashboard expenses card ->
// Accounts P&L after the expense. Desktop 1280px.
// Design check (Zyam 2026-12-07): motion, icons over text, big icon
// buttons — no screen should look text-heavy.
// Run: vite preview on :4173 + local proxy :8899, then node scripts/coa-shots.mjs
import { chromium } from 'playwright-core'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const OUT = '/home/hatch/workspace/zyam-pos-v4/verification/screenshots-coa'

const BIZ = {
  id: 'demo-business', name: "Ali's Cafe", slug: 'alis-cafe', mode: 'restaurant', status: 'trial',
  trial_ends_at: '2026-12-10', username: 'admin@cafe.pk',
  branding: { tax_rate: 0.05, receipt_footer: 'Thank you!', invoice_prefix: 'INV-', currency: 'Rs' },
  settings: { features: {}, theme: 'dark', language: 'en', printer: { enabled: true, size: '80mm' }, payments: { jazzcash: { enabled: true, account_number: '0300-1234567', account_title: "Ali's Cafe" }, easypaisa: { enabled: true, account_number: '0300-1234567', account_title: "Ali's Cafe" } } },
  phone: '0300 1234567', whatsapp: '03001234567', address: 'Canal Road, Faisalabad', email: 'admin@cafe.pk',
}

const results = []
function check(name, ok, extra = '') {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}

const browser = await chromium.launch({
  executablePath: EXE,
  args: ['--no-sandbox', '--proxy-server=http://127.0.0.1:8899', '--ignore-certificate-errors'],
})
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
await ctx.addInitScript((biz) => {
  sessionStorage.setItem('zyam_demo', '1')
  sessionStorage.setItem('zyam_demo_business', JSON.stringify(biz))
}, BIZ)
const page = await ctx.newPage()
const errs = []
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` })

// --- 1. Settings: Chart of Accounts card ---
await page.goto(BASE + '#/pos/settings', { waitUntil: 'networkidle' })
await page.getByRole('link', { name: 'Open chart of accounts' }).waitFor({ state: 'visible', timeout: 15000 })
await page.getByRole('link', { name: 'Open chart of accounts' }).scrollIntoViewIfNeeded()
await page.waitForTimeout(500)
check('settings: COA card visible', await page.getByRole('link', { name: 'Open chart of accounts' }).isVisible())
await shot('01-settings-coa-card')

// --- 2. Chart of Accounts: grouped heads, icon-led ---
await page.getByRole('link', { name: 'Open chart of accounts' }).click()
await page.getByText('Chart of Accounts').first().waitFor({ state: 'visible', timeout: 15000 })
await page.getByRole('heading', { name: 'Assets', exact: true }).waitFor({ state: 'visible', timeout: 15000 })
await page.waitForTimeout(500)
check('coa: groups visible', await page.getByRole('heading', { name: 'Assets', exact: true }).isVisible() && await page.getByRole('heading', { name: 'Expenses', exact: true }).isVisible())
check('coa: seeded heads are standard (no Custom pill on Cash in Hand)', await page.locator('li', { hasText: 'Cash in Hand' }).locator('text=Custom').count() === 0)
check('coa: seeded head visible', await page.getByText('Cash in Hand').first().isVisible())
await shot('02-coa-list')

// --- 3. Add custom head "Generator Fuel" (expense) ---
await page.getByLabel('Type').selectOption('expense')
await page.getByLabel('Name (English)').fill('Generator Fuel')
await page.getByLabel('Name (Urdu)').fill('جنریٹر فیول')
await page.getByRole('button', { name: 'Save head' }).click()
await page.getByText('Generator Fuel').first().waitFor({ state: 'visible', timeout: 10000 })
await page.waitForTimeout(500)
check('coa: custom head added', await page.getByText('Generator Fuel').first().isVisible())
check('coa: custom Urdu name shown', await page.getByText('جنریٹر فیول').first().isVisible())
await page.evaluate(() => document.querySelector('section, div')?.scrollIntoView?.())
await shot('03-coa-custom-head')
const headId = await page.evaluate(() => (JSON.parse(localStorage.getItem('zyam-demo-accounts') || '[]').find((a) => a.name === 'Generator Fuel') || {}).id)
const cashId = await page.evaluate(() => (JSON.parse(localStorage.getItem('zyam-demo-accounts') || '[]').find((a) => a.name === 'Cash in Hand') || {}).id)

// --- 4. Expenses: form + add Rs 1,500 paid from Cash ---
await page.goto(BASE + '#/pos/expenses', { waitUntil: 'networkidle' })
await page.getByText('Day-to-day spending').waitFor({ state: 'visible', timeout: 15000 })
await page.waitForTimeout(500)
await shot('04-expenses-empty')
await page.getByLabel('Expense head').selectOption(headId)
await page.getByLabel('Paid from').selectOption(cashId)
await page.getByLabel('Amount').fill('1500')
await page.getByLabel('Note').fill('Generator diesel')
await page.getByRole('button', { name: 'Save expense' }).click()
await page.getByText('Entries: 1 · Rs 1,500').waitFor({ state: 'visible', timeout: 10000 })
await page.waitForTimeout(500)
check('expenses: totals show Rs 1,500', await page.getByText('Entries: 1 · Rs 1,500').isVisible())
await shot('05-expenses-added')

// --- 5. Dashboard: expenses card ---
await page.goto(BASE + '#/pos', { waitUntil: 'networkidle' })
await page.getByText("Today's expenses").waitFor({ state: 'visible', timeout: 15000 })
await page.waitForTimeout(800)
check('dashboard: expenses card visible', await page.getByText("Today's expenses").isVisible())
await shot('06-dashboard-expenses')

// --- 6. Accounts P&L: custom head + Rs 1,500 ---
await page.goto(BASE + '#/pos/accounts', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Profit & loss' }).click()
await page.getByText('Generator Fuel').first().waitFor({ state: 'visible', timeout: 10000 })
await page.waitForTimeout(1000)
check('accounts: P&L shows Generator Fuel Rs 1,500', (await page.locator('body').innerText()).includes('Rs 1,500'))
await shot('07-accounts-pnl')

// --- 7. Reports: manual expenses row ---
await page.goto(BASE + '#/pos/reports', { waitUntil: 'networkidle' })
await page.getByText('Manual expenses').waitFor({ state: 'visible', timeout: 15000 })
await page.waitForTimeout(500)
check('reports: manual expenses row visible', await page.getByText('Manual expenses').isVisible())
await shot('08-reports-manual-expenses')

check('no console/page errors in COA flow', errs.length === 0, errs.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nCOA-SHOTS: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)
