// ZYAM POS v2 — end-to-end demo-mode test (ARCHITECTURE §8).
// Drives the real UI: demo trial entry -> sell -> pay -> receipt -> void
// (stock restored) -> fees collect -> Urdu switch -> theme wipe -> admin routes.
// Asserts ZERO Supabase requests in demo mode (demo is local-only).
// Run: node scripts/e2e-demo.mjs   (needs vite preview on :4173 + local proxy :8899)
import { chromium } from 'playwright-core'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const results = []
function check(name, ok, extra = '') {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}

const browser = await chromium.launch({
  executablePath: EXE,
  args: ['--no-sandbox', '--proxy-server=http://127.0.0.1:8899', '--proxy-bypass-list=localhost,127.0.0.1', '--ignore-certificate-errors'],
})

// ---------- Context A: restaurant demo, entered through the UI ----------
const ctxA = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await ctxA.newPage()
const sbReqs = []
page.on('request', (r) => { if (r.url().includes('supabase.co')) sbReqs.push(r.url()) })
const errs = []
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })

await page.goto(BASE + '#/', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Try the demo — no sign-up' }).click()
// Demo is one click, no form (2026-12-04 fix): straight to #/pos.
// Banner check polls: the banner mounts during the landing→POS route
// transition and isVisible() can catch a transient hidden frame right
// after waitFor (stage A: seen twice); poll until it settles visible.
await page.getByText('This is only a demo version').waitFor({ state: 'visible', timeout: 10000 })
let bannerVisible = false
for (let i = 0; i < 10 && !bannerVisible; i++) {
  bannerVisible = await page.getByText('This is only a demo version').isVisible()
  if (!bannerVisible) await page.waitForTimeout(500)
}
check('demo entry: dashboard opens', page.url().includes('#/pos'))
check('demo banner visible', bannerVisible)

// Sell -> pay -> receipt
await page.goto(BASE + '#/pos/billing', { waitUntil: 'networkidle' })
await page.getByText('Chicken Biryani', { exact: true }).first().click()
await page.waitForTimeout(400)
const chargeLabel = await page.getByRole('button', { name: /Charge Rs/ }).textContent()
check('cart: charge button shows total', /Charge Rs \d/.test(chargeLabel || ''), chargeLabel)
await page.getByRole('button', { name: /Charge Rs/ }).click()
await page.getByRole('button', { name: 'Exact', exact: true }).click()
await page.getByRole('button', { name: /^Pay Rs/ }).click()
await page.waitForTimeout(1000)
check('receipt shown after payment', await page.getByText('Thank you for visiting!').isVisible())
const receiptText = await page.locator('body').innerText()
const orderNo = (receiptText.match(/INV-(\d+)/) || [])[1]
check('receipt has order number', !!orderNo, orderNo ? `INV-${orderNo}` : 'none found')

// Void restores stock
await page.getByRole('button', { name: 'Void order' }).first().click()
await page.getByRole('button', { name: 'Void order', exact: true }).last().click()
await page.waitForTimeout(800)
check('void toast: stock restored', await page.getByText(/stock restored/i).isVisible())
await page.goto(BASE + '#/pos/inventory', { waitUntil: 'networkidle' })
// Poll: the products table renders async after the void restores stock;
// a fixed wait flaked once in stage A (16/16 on re-run, same code).
await page.waitForFunction(() => {
  const lines = document.body.innerText.split('\n')
  const i = lines.findIndex((l) => l.includes('Chicken Biryani'))
  return i >= 0 && lines.slice(i, i + 6).join(' ').includes('42')
}, { timeout: 10000 }).catch(() => {})
const invText = await page.locator('body').innerText()
const biryaniLine = invText.split('\n').findIndex((l) => l.includes('Chicken Biryani'))
check('void restored Chicken Biryani stock to 42', biryaniLine >= 0 && invText.split('\n').slice(biryaniLine, biryaniLine + 6).join(' ').includes('42'))

// Urdu switch + back
await page.goto(BASE + '#/pos/settings', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Urdu', exact: true }).click()
await page.waitForTimeout(500)
await page.goto(BASE + '#/pos', { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
check('Urdu switch renders Urdu dashboard', await page.getByText('آج کی فروخت').isVisible())
await page.goto(BASE + '#/pos/settings', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'انگریزی', exact: true }).click()
await page.waitForTimeout(500)

// Theme wipe toggle
await page.goto(BASE + '#/pos', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Toggle theme' }).first().click()
await page.waitForTimeout(900)
const lightOn = await page.evaluate(() => document.documentElement.classList.contains('theme-light'))
check('theme toggle switches to light', lightOn)
await page.getByRole('button', { name: 'Toggle theme' }).first().click()
await page.waitForTimeout(900)

// Admin: both hash forms open admin, no live RPC in demo.
// The admin page is a lazy chunk + login form first ('ZYAM POS Admin' /
// 'Continue as demo admin'); wait for the form instead of a fixed 800ms
// (stage A: the 800ms wait flaked on a loaded VM — chunk not rendered yet).
await page.goto(BASE + '#admin', { waitUntil: 'networkidle' })
await page.getByText('Continue as demo admin').waitFor({ state: 'visible', timeout: 15000 })
check('#admin opens admin (not landing)', await page.getByText('ADMIN').first().isVisible())
await page.goto(BASE + '#/admin', { waitUntil: 'networkidle' })
await page.getByText('Continue as demo admin').waitFor({ state: 'visible', timeout: 15000 })
check('#/admin opens admin (not landing)', await page.getByText('ADMIN').first().isVisible())

// ---------- COA-MANUAL: custom head -> expense -> P&L -> reversal ----------
// Settings -> Chart of Accounts -> add "Generator Fuel" -> Expenses head
// dropdown -> add Rs 1,500 paid from Cash -> totals -> P&L -> reverse it.
await page.goto(BASE + '#/pos/settings', { waitUntil: 'networkidle' })
await page.getByRole('link', { name: 'Open chart of accounts' }).waitFor({ state: 'visible', timeout: 15000 })
await page.getByRole('link', { name: 'Open chart of accounts' }).click()
await page.waitForTimeout(800)
check('coa: chart of accounts opens from settings', page.url().includes('#/pos/settings/chart-of-accounts'))
await page.getByText('Chart of Accounts').first().waitFor({ state: 'visible', timeout: 10000 })
check('coa: seeded heads listed', await page.getByText('Cash in Hand').first().isVisible())
const navOrder = await page.evaluate(() => [...document.querySelectorAll('nav a')].map((a) => a.textContent.trim()))
check('nav: Expenses sits right after Accounts', navOrder.indexOf('Expenses') === navOrder.indexOf('Accounts') + 1, navOrder.slice(0, 14).join(' | '))
await page.getByLabel('Type').selectOption('expense')
await page.getByLabel('Name (English)').fill('Generator Fuel')
await page.getByRole('button', { name: 'Save head' }).click()
await page.getByText('Generator Fuel').first().waitFor({ state: 'visible', timeout: 10000 })
check('coa: custom head "Generator Fuel" added', await page.getByText('Generator Fuel').first().isVisible())
const headId = await page.evaluate(() => (JSON.parse(localStorage.getItem('zyam-demo-accounts') || '[]').find((a) => a.name === 'Generator Fuel') || {}).id)
const cashId = await page.evaluate(() => (JSON.parse(localStorage.getItem('zyam-demo-accounts') || '[]').find((a) => a.name === 'Cash in Hand') || {}).id)
check('coa: custom head persisted in demo accounts', Boolean(headId) && Boolean(cashId))
await page.goto(BASE + '#/pos/expenses', { waitUntil: 'networkidle' })
await page.getByText('Day-to-day spending').waitFor({ state: 'visible', timeout: 10000 })
await page.getByLabel('Expense head').selectOption(headId)
await page.getByLabel('Paid from').selectOption(cashId)
await page.getByLabel('Amount').fill('1500')
await page.getByLabel('Note').fill('Generator diesel')
await page.getByRole('button', { name: 'Save expense' }).click()
await page.getByText('Entries: 1 · Rs 1,500').waitFor({ state: 'visible', timeout: 10000 })
check('expenses: Rs 1,500 expense listed with totals', await page.getByText('Entries: 1 · Rs 1,500').isVisible())
await page.goto(BASE + '#/pos', { waitUntil: 'networkidle' })
await page.getByText("Today's expenses").waitFor({ state: 'visible', timeout: 10000 })
await page.waitForTimeout(800)
check('dashboard: expenses card shows Rs 1,500 today', (await page.locator('body').innerText()).includes('Rs 1,500'))
await page.goto(BASE + '#/pos/accounts', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Profit & loss' }).click()
await page.getByText('Generator Fuel').first().waitFor({ state: 'visible', timeout: 10000 })
await page.waitForTimeout(1000)
check('accounts: P&L lists the custom head with Rs 1,500', (await page.locator('body').innerText()).includes('Rs 1,500'))
await page.goto(BASE + '#/pos/expenses', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Delete', exact: true }).first().click()
await page.getByRole('button', { name: 'Reverse expense' }).click()
await page.getByText('Entries: 0 · Rs 0').waitFor({ state: 'visible', timeout: 10000 })
check('expenses: reversal returns totals to zero', await page.getByText('Entries: 0 · Rs 0').isVisible())
check('expenses: reversed entry counted, not deleted', await page.getByText('1 reversed, hidden').isVisible())
await page.goto(BASE + '#/pos/accounts', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Profit & loss' }).click()
await page.waitForTimeout(1200)
check('accounts: P&L back to Rs 0 after reversal', !(await page.locator('body').innerText()).includes('Rs 1,500'))
check('demo mode: zero Supabase requests', sbReqs.length === 0, `${sbReqs.length} requests`)
check('no console/page errors in demo flow', errs.length === 0, errs.slice(0, 3).join(' | '))
await ctxA.close()

// ---------- Context B: school demo -> collect a fee ----------
const SCHOOL_BIZ = {
  id: 'demo-business', name: 'Bright Future School', slug: 'bright-future-school', mode: 'school', status: 'trial',
  trial_ends_at: '2026-12-10', username: 'admin@bfs.edu.pk',
  branding: { tax_rate: 0.05, receipt_footer: 'Thank you!', invoice_prefix: 'INV-', currency: 'Rs' },
  settings: { features: {}, theme: 'dark', language: 'en', printer: { enabled: true, size: '80mm' }, payments: { jazzcash: { enabled: true, account_number: '0300-1234567', account_title: 'Bright Future School' }, easypaisa: { enabled: true, account_number: '0300-1234567', account_title: 'Bright Future School' } } },
  phone: '0300 1234567', whatsapp: '03001234567', address: 'Canal Road, Faisalabad', email: 'admin@bfs.edu.pk',
}
const ctxB = await browser.newContext({ viewport: { width: 1280, height: 900 } })
await ctxB.addInitScript((biz) => {
  sessionStorage.setItem('zyam_demo', '1')
  sessionStorage.setItem('zyam_demo_business', JSON.stringify(biz))
}, SCHOOL_BIZ)
const pageB = await ctxB.newPage()
const errsB = []
pageB.on('pageerror', (e) => errsB.push('pageerror: ' + e.message))
pageB.on('console', (m) => { if (m.type() === 'error') errsB.push('console: ' + m.text()) })
await pageB.goto(BASE + '#/pos/fees', { waitUntil: 'networkidle' })
await pageB.waitForTimeout(800)
const collectBtn = pageB.getByRole('button', { name: 'Collect fee' }).first()
await collectBtn.waitFor({ state: 'visible', timeout: 10000 })
check('fees: unpaid voucher has Collect fee button', true)
await collectBtn.click()
await pageB.waitForTimeout(500)
await pageB.getByRole('button', { name: 'Collect fee', exact: true }).last().click()
await pageB.waitForTimeout(900)
check('fees: collection succeeded', await pageB.getByText(/collected/i).first().isVisible())
check('no console/page errors in school flow', errsB.length === 0, errsB.slice(0, 3).join(' | '))
await ctxB.close()

// ---------- Context C: 19-mode hubs — one working action per new mode ----------
// Each mode gets a fresh context (fresh demo store), opens its hub, and
// exercises one real action. Zero console/page errors across all of them.
const MODE_BIZ = (mode, extra = {}) => ({
  id: 'demo-business', name: `Test ${mode}`, slug: `test-${mode}`, mode, status: 'trial',
  trial_ends_at: '2026-12-10', username: 'test@demo.pk',
  branding: { tax_rate: 0.05, receipt_footer: 'Thank you!', invoice_prefix: 'INV-', currency: 'Rs' },
  settings: { features: {}, theme: 'dark', language: 'en', printer: { enabled: true, size: '80mm' }, payments: {} },
  phone: '0300 1234567', whatsapp: '03001234567', address: 'Test', email: 'test@demo.pk',
  ...extra,
})
const MODE_CASES = [
  { mode: 'perfume', route: '#/pos/mode/perfume', title: 'Perfume POS',
    run: async (p) => {
      await p.getByRole('button', { name: /100ml · Rs 3,200/ }).first().click()
      await p.getByRole('button', { name: /Charge Rs 3,200/ }).click()
      await p.waitForTimeout(700)
      return p.getByText(/Bill PF-/).first().isVisible()
    } },
  { mode: 'quick_sale', route: '#/pos/mode/quick_sale', title: 'Quick Sale POS',
    run: async (p) => {
      await p.getByPlaceholder('Item').first().fill('Test item')
      await p.getByPlaceholder('Price').first().fill('500')
      await p.getByRole('button', { name: /Charge Rs 500/ }).click()
      await p.waitForTimeout(700)
      return p.getByText('Quick receipt').first().isVisible()
    } },
  { mode: 'hotel', route: '#/pos/mode/hotel', title: 'Hotel POS',
    run: async (p) => {
      await p.getByRole('button', { name: 'Check in', exact: true }).first().click()
      await p.getByLabel(/Guest name/).fill('Test Guest')
      await p.getByRole('dialog').getByRole('button', { name: 'Check in', exact: true }).click()
      await p.waitForTimeout(700)
      return p.getByText(/Checked in — Room/).first().isVisible()
    } },
  { mode: 'gym', route: '#/pos/mode/gym', title: 'Gym POS',
    run: async (p) => {
      await p.getByRole('tab', { name: 'Check-in' }).click()
      await p.getByPlaceholder('Card no. or phone…').fill('GYM-1001')
      await p.getByRole('button', { name: 'Check-in', exact: true }).click()
      await p.waitForTimeout(700)
      return p.getByText(/Welcome, Bilal Ahmed!/).first().isVisible()
    } },
  { mode: 'clinic', route: '#/pos/mode/clinic', title: 'Clinic POS',
    run: async (p) => {
      await p.getByRole('button', { name: 'Add patient' }).click()
      await p.getByLabel('Name *').fill('Test Patient')
      await p.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
      await p.waitForTimeout(700)
      return p.getByText('Test Patient').first().isVisible()
    } },
  { mode: 'laboratory', route: '#/pos/mode/laboratory', title: 'Laboratory',
    run: async (p) => {
      await p.getByLabel('Patient').selectOption({ label: 'Ahmed Raza' })
      // Option label carries the price ("CBC … — Rs 1,200"), so select by value.
      await p.getByLabel('Test').selectOption({ value: 'CBC (Complete Blood Count)' })
      await p.getByRole('button', { name: /Book test/ }).click()
      await p.waitForTimeout(700)
      return p.getByText('Test booked').first().isVisible()
    } },
  { mode: 'distributor', route: '#/pos/mode/distributor', title: 'Distributor POS',
    run: async (p) => {
      await p.getByRole('button', { name: 'Collect payment' }).first().click()
      await p.getByLabel('Amount').fill('1000')
      await p.getByRole('dialog').getByRole('button', { name: 'Collect payment' }).click()
      await p.waitForTimeout(700)
      return p.getByText('Saved').first().isVisible()
    } },
  { mode: 'auto_moto', route: '#/pos/mode/auto_moto', title: 'Auto & Moto POS',
    run: async (p) => {
      await p.getByRole('tab', { name: 'Tyres' }).click()
      await p.getByPlaceholder('Size — e.g. 175/65 R14').fill('175/65')
      await p.waitForTimeout(400)
      return p.getByText('175/65 R14').first().isVisible()
    } },
  { mode: 'small_business', route: '#/pos/mode/small_business', title: 'Small Business POS',
    run: async (p) => {
      await p.getByRole('button', { name: 'Mark ready' }).first().click()
      await p.waitForTimeout(700)
      return (await p.getByText('ready', { exact: true }).count()) > 0
    } },
  { mode: 'academy', route: '#/pos/academy', title: 'Academy POS',
    run: async (p) => {
      await p.getByRole('button', { name: 'Add batch' }).click()
      await p.getByLabel('Subject *').fill('Chemistry')
      await p.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
      await p.waitForTimeout(700)
      return p.getByText('Chemistry').first().isVisible()
    } },
  { mode: 'restaurant', route: '#/pos/rest2', title: 'Restaurant — System Two', extra: { restaurant_system: 'two' },
    run: async (p) => {
      await p.getByRole('tab', { name: 'Approvals' }).click()
      await p.getByRole('button', { name: 'Approve', exact: true }).first().click()
      await p.waitForTimeout(700)
      return p.getByText(/Order approved/).first().isVisible()
    } },
]
for (const c of MODE_CASES) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await ctx.addInitScript((biz) => {
    sessionStorage.setItem('zyam_demo', '1')
    sessionStorage.setItem('zyam_demo_business', JSON.stringify(biz))
  }, MODE_BIZ(c.mode, c.extra || {}))
  const mp = await ctx.newPage()
  const mErrs = []
  mp.on('pageerror', (e) => mErrs.push('pageerror: ' + e.message))
  mp.on('console', (m) => { if (m.type() === 'error') mErrs.push('console: ' + m.text()) })
  await mp.goto(BASE + c.route, { waitUntil: 'networkidle' })
  // Lazy hub chunk: wait for the title to render before asserting —
  // isVisible() does not auto-wait and the chunk may still be loading.
  try { await mp.getByRole('heading', { name: c.title }).first().waitFor({ state: 'visible', timeout: 15000 }) } catch { /* check below reports it */ }
  check(`hub ${c.mode}: title visible`, await mp.getByRole('heading', { name: c.title }).first().isVisible())
  // Mode gating: only the selected business's tabs show (perfume has no Tables/KOT).
  if (c.mode === 'perfume') {
    check('hub perfume: no Tables tab (mode gating)', (await mp.getByRole('link', { name: 'Tables', exact: true }).count()) === 0)
    check('hub perfume: own tab visible', await mp.getByRole('link', { name: 'Perfume', exact: true }).first().isVisible())
  }
  let actionOk = false
  try { actionOk = await c.run(mp) } catch (e) { actionOk = false }
  check(`hub ${c.mode}: working action`, actionOk)
  check(`hub ${c.mode}: zero console/page errors`, mErrs.length === 0, mErrs.slice(0, 2).join(' | '))
  await ctx.close()
}

// Signup: restaurant offers System One vs System Two as a choice.
{
  const ctxS = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const sp = await ctxS.newPage()
  await sp.goto(BASE + '#/signup?mode=restaurant&system=two', { waitUntil: 'networkidle' })
  await sp.waitForTimeout(800)
  check('signup: restaurant system picker visible', await sp.getByText('System Two — BizPOS-style').first().isVisible())
  const sysTwo = sp.getByRole('radio', { name: /System Two/ })
  check('signup: system=two preselected', (await sysTwo.getAttribute('aria-checked')) === 'true')
  await ctxS.close()
}

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nE2E: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)
