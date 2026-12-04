// ZYAM POS v4 — E2E verification for the Hermes-review fixes (coordinator script).
// Drives the real UI in demo mode: landing (no Settings button), demo entry,
// PosNav customers visible, Billing size buttons + split payment + Send to
// Kitchen, Inventory PO create/receive + expiry/wastage/movements tabs,
// Alerts expiry card, GST report, Settings font picker + real Close Day,
// Admin demo entry (no hardcoded password) + Add New Client modal.
// Asserts ZERO console/page errors. Screenshots -> ~/workspace/hermes-pos-fix/shots/
// Run: node scripts/e2e-fixes.mjs   (needs vite preview on :4173 + local proxy :8899)
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const SHOTS = process.env.SHOTS_DIR || '/home/hatch/workspace/hermes-pos-fix/shots'
fs.mkdirSync(SHOTS, { recursive: true })
const results = []
function check(name, ok, extra = '') {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}
const shot = (page, n) => page.screenshot({ path: `${SHOTS}/${n}.png` })

const browser = await chromium.launch({
  executablePath: EXE,
  args: ['--no-sandbox', '--proxy-server=http://127.0.0.1:8899', '--ignore-certificate-errors'],
})
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await ctx.newPage()
const errs = []
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })

// ---------- 1. Landing: NO Settings button, demo entry ----------
await page.goto(BASE + '#/', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const settingsBtns = await page.getByRole('button', { name: 'Settings', exact: true }).count()
check('landing: no Settings button', settingsBtns === 0, `${settingsBtns} found`)
await shot(page, '01-landing')
await page.getByRole('button', { name: /Try the demo/i }).click()
await page.waitForTimeout(1200)
check('demo entry: dashboard opens', page.url().includes('#/pos'), page.url())
await page.getByText('This is only a demo version').waitFor({ timeout: 15000 }).catch(() => {})
check('demo banner visible', await page.getByText('This is only a demo version').isVisible())
await shot(page, '02-dashboard')

// ---------- 2. PosNav: Customers tab visible (posMenu default fix) ----------
await page.getByRole('link', { name: 'Customers', exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {})
check('sidebar: Customers visible', await page.getByRole('link', { name: 'Customers', exact: true }).first().isVisible().catch(() => false)
  || await page.locator('nav >> text=Customers').first().isVisible().catch(() => false))

// ---------- 3. Billing: size buttons, split payment, receipt split lines ----------
await page.goto(BASE + '#/pos/billing', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
await page.getByText('Chicken Biryani', { exact: true }).first().click()
await page.waitForTimeout(400)
// Size sheet opens on right-click (grid tap adds Regular)
await page.getByText('Chicken Biryani', { exact: true }).first().click({ button: 'right' })
await page.waitForTimeout(500)
const largeBtn = page.getByRole('button', { name: /Large/ }).first()
check('size sheet: Large button present', await largeBtn.isVisible().catch(() => false))
await largeBtn.click().catch(() => {})
await page.waitForTimeout(300)
// The sheet stays open: confirm with its footer Add button (adds the Large line, closes sheet)
const sheetAdd = page.locator('div[role="dialog"]').getByRole('button', { name: /^Add/ }).first()
if (await sheetAdd.isVisible().catch(() => false)) { await sheetAdd.click(); await page.waitForTimeout(500) }
check('size sheet closed after Add', (await page.locator('div[role="dialog"]').count()) === 0)
await page.waitForTimeout(400)
const cartText = await page.locator('body').innerText()
check('cart: Large tag shown', /Large/.test(cartText))
await shot(page, '03-billing-large')
const chargeBtn = page.getByRole('button', { name: /Charge Rs/ })
check('cart: charge button shows total', /Charge Rs \d/.test((await chargeBtn.textContent()) || ''))
await chargeBtn.click()
await page.waitForTimeout(600)
// Split payment: add a second line, Rs 100 cash + remainder on card
check('pay modal: Split payment heading', await page.getByText('Split payment').isVisible())
await page.getByRole('button', { name: /Add payment line/ }).click()
await page.waitForTimeout(300)
const amountInputs = page.getByLabel('Amount')
await amountInputs.nth(0).fill('100')
await page.getByRole('button', { name: /Fill remainder/ }).nth(1).click()
await page.waitForTimeout(300)
const remaining = await page.getByText(/Remaining to allocate/).textContent()
check('split: remaining allocates to 0', /Rs 0\b/.test(remaining || ''), remaining)
await page.getByRole('button', { name: 'Exact', exact: true }).click()
await page.getByRole('button', { name: /^Pay Rs/ }).click()
await page.waitForTimeout(1000)
const receiptText = await page.locator('body').innerText()
check('receipt shown after split payment', /Thank you for visiting!/.test(receiptText))
const printArea = await page.locator('#print-area').innerText()
check('receipt lists split lines (Cash + Card)', /Split payment/.test(printArea) && /Cash/.test(printArea) && /Card/.test(printArea),
  printArea.split('\n').filter((l) => /Cash|Card|Split/.test(l)).join(' | ') || 'no split lines')
// Reset to a fresh cart for the kitchen test (same-hash goto would not reload)
await page.getByRole('button', { name: 'New order', exact: true }).click()
await page.waitForTimeout(600)
await shot(page, '04-receipt-split')

// ---------- 4. Send to Kitchen -> KOT board ----------
await page.goto(BASE + '#/pos/billing', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await page.getByText('Chicken Biryani', { exact: true }).first().click()
await page.waitForTimeout(400)
const kotBtn = page.getByRole('button', { name: /Send to kitchen/ })
check('kitchen button visible (restaurant mode)', await kotBtn.isVisible())
await kotBtn.click()
await page.waitForTimeout(900)
const kotLabel = await page.getByRole('button', { name: /Sent — KOT/ }).textContent().catch(() => null)
check('kitchen: sent, shows KOT number', !!kotLabel, kotLabel || 'no KOT label')
await page.goto(BASE + '#/pos/kot', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
await page.getByText('Chicken Biryani').first().waitFor({ timeout: 15000 }).catch(() => {})
const kotText = await page.locator('body').innerText()
check('KOT board shows the ticket', /Chicken Biryani/.test(kotText))
await shot(page, '05-kot-board')

// ---------- 5. Inventory: PO create + receive, expiry/wastage/movements ----------
await page.goto(BASE + '#/pos/phx/inventory', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
await page.getByRole('tab', { name: /Purchases/ }).waitFor({ timeout: 15000 }).catch(() => {})
for (const tab of ['Purchases', 'Expiry', 'Wastage', 'Movements']) {
  check(`inventory tab renders: ${tab}`, await page.getByRole('tab', { name: new RegExp(tab) }).isVisible().catch(() => false))
}
await page.getByRole('tab', { name: 'Expiry' }).click()
await page.waitForTimeout(500)
check('expiry tab: heading shown', await page.getByText('Expiry alerts').first().isVisible())
await shot(page, '06-inventory-expiry')
await page.getByRole('tab', { name: 'Reorder' }).click().catch(() => {})
await page.waitForTimeout(500)
// The seed has nothing below reorder level, so the per-item "New order"
// button is absent (empty state) — create via the "New purchase order" form.
await page.getByRole('button', { name: 'New purchase order' }).first().click()
await page.waitForTimeout(500)
const poModal = page.locator('div[role="dialog"]')
await poModal.locator('input[type="number"]').nth(0).fill('10')
await poModal.locator('input[type="number"]').nth(1).fill('100')
await page.getByRole('button', { name: 'Create order' }).click()
await page.waitForTimeout(700)
check('PO created (toast)', await page.getByText('Purchase order created.').first().isVisible().catch(() => false))
await page.waitForTimeout(400)
// The seed already holds PO-1001/PO-1002, so the new PO's number is the max on the card.
const poNums = (await page.locator('body').innerText()).match(/PO-\d+/g) || []
const newPo = `PO-${Math.max(...poNums.map((x) => Number(x.slice(3))))}`
console.log('new PO:', newPo)
// Draft -> Mark ordered -> Receive (row buttons appear in that order)
const markBtn = page.getByRole('button', { name: 'Mark ordered' }).first()
if (await markBtn.isVisible().catch(() => false)) {
  await markBtn.click()
  await page.waitForTimeout(600)
  check('PO marked ordered (toast)', await page.getByText('Purchase order marked as ordered.').first().isVisible().catch(() => false))
} else {
  check('PO marked ordered (toast)', false, 'no Mark ordered button')
}
// POs live on the Reorder tab's card (the Purchases tab shows purchase
// records + suppliers, not POs) — receive here, then verify downstream.
const receiveBtn = page.getByRole('button', { name: 'Receive', exact: true }).first()
if (await receiveBtn.isVisible().catch(() => false)) {
  await receiveBtn.click()
  await page.waitForTimeout(500)
  await page.locator('div[role="dialog"]').getByRole('button', { name: 'Receive', exact: true }).click()
  await page.waitForTimeout(800)
  check('PO received (toast)', await page.getByText('Stock received and purchase recorded.').first().isVisible().catch(() => false))
} else {
  check('PO received (toast)', false, 'no Receive button')
}
await page.getByRole('tab', { name: /Purchases/ }).click()
await page.waitForTimeout(600)
check(`purchases tab lists the ${newPo} receipt`, new RegExp(newPo).test(await page.locator('body').innerText()))
await shot(page, '07-inventory-purchases')
await page.getByRole('tab', { name: 'Movements' }).click()
await page.waitForTimeout(500)
check(`movements tab lists the ${newPo} receipt`, new RegExp(`${newPo} received`).test(await page.locator('body').innerText()))

// ---------- 6. Alerts: expiry card ----------
await page.goto(BASE + '#/pos/phx/alerts', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
check('alerts: expiry card present', await page.getByText('Expiry alerts').first().isVisible())
await shot(page, '08-alerts')

// ---------- 7. GST report ----------
await page.goto(BASE + '#/pos/phx/admin-reports', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
await page.getByRole('tab', { name: 'GST', exact: true }).click()
await page.waitForTimeout(500)
check('GST report renders', await page.getByText('GST collected').first().isVisible())
await shot(page, '09-gst-report')

// ---------- 8. Settings: font picker + real Close Day ----------
await page.goto(BASE + '#/pos/settings', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
await page.locator('option', { hasText: 'Manrope (default)' }).first().waitFor({ timeout: 15000 }).catch(() => {})
check('settings: font picker present', (await page.locator('option', { hasText: 'Manrope (default)' }).count()) > 0)
for (const step of ['1. Close open orders', '2. Reconcile tills', '3. Confirm time cards', '4. Day summary']) {
  await page.getByRole('button', { name: step }).click().catch(() => {})
  await page.waitForTimeout(200)
}
await page.getByRole('button', { name: 'Close day', exact: true }).click()
await page.waitForTimeout(900)
check('close day: summary recorded', await page.getByText(/Day closed|Closed by/i).first().isVisible().catch(() => false))
await shot(page, '10-settings-closeday')

// ---------- 9. Admin: demo entry, no hardcoded password, Add New Client modal ----------
await page.goto(BASE + '#/admin', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const adminText = await page.locator('body').innerText()
check('admin login: no hardcoded password shown', !/Zyam@123/.test(adminText))
check('admin login: demo entry button', await page.getByRole('button', { name: 'Continue as demo admin' }).isVisible())
await page.getByRole('button', { name: 'Continue as demo admin' }).click()
await page.waitForTimeout(900)
check('admin opens as demo admin', await page.getByText('ADMIN').first().isVisible())
await page.getByRole('button', { name: 'Clients', exact: true }).click()
await page.waitForTimeout(600)
const addClientBtn = page.getByRole('button', { name: /Add New Client/i }).first()
if (await addClientBtn.isVisible().catch(() => false)) {
  await addClientBtn.click()
  await page.waitForTimeout(600)
  check('add client: opens modal (not #/signup)', page.url().includes('#/admin') && await page.getByText(/New client|Add client/i).first().isVisible().catch(() => false), page.url())
} else {
  check('add client: opens modal (not #/signup)', false, 'no Add New Client button')
}
await shot(page, '11-admin')

// ---------- 10. Console errors ----------
check('zero console/page errors across the run', errs.length === 0, errs.slice(0, 3).join(' | '))

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nE2E-FIXES: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)
