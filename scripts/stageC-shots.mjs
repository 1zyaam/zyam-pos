// Stage C — motion / icons / imagery verification shots.
// Screenshots the screens Stage C changed: landing (hero art + per-mode
// icons + feature icons), dashboard (flow stagger + bigger KPI icons),
// billing (empty-ticket art, cart lines, payment-done banner), orders
// (empty state + animated timeline), KOT (pulsing new dot, ticket cards),
// tables (occupied pulse), OrderWeb success check, auth art.
// Run: vite preview on :4173 + local proxy :8899, then node scripts/stageC-shots.mjs
import { chromium } from 'playwright-core'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const OUT = '/home/hatch/workspace/zyam-pos-v4/verification/screenshots-stageC'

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
  args: ['--no-sandbox', '--proxy-server=http://127.0.0.1:8899', '--proxy-bypass-list=localhost,127.0.0.1', '--ignore-certificate-errors'],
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

// --- Landing: hero art + per-mode icons + feature icons ---
await page.goto(BASE + '#/', { waitUntil: 'networkidle' })
await page.getByText('Try the demo').waitFor({ state: 'visible', timeout: 15000 })
await page.waitForTimeout(600)
check('landing: hero art visible', await page.locator('section svg').first().isVisible())
await shot('01-landing-hero')
await page.evaluate(() => window.scrollTo({ top: 1050, behavior: 'instant' }))
await page.waitForTimeout(500)
check('landing: mode cards visible', (await page.locator('button.pressable').count()) >= 10)
await shot('02-landing-modes')
await page.evaluate(() => window.scrollTo({ top: 2200, behavior: 'instant' }))
await page.waitForTimeout(400)
await shot('03-landing-how-features')

// --- Dashboard: flow stagger + bigger KPI icons ---
await page.goto(BASE + '#/pos', { waitUntil: 'networkidle' })
await page.getByText('How an order flows').waitFor({ state: 'visible', timeout: 15000 })
await page.waitForTimeout(600)
await shot('04-dashboard')

// --- Billing: empty ticket art, then cart lines, then pay -> success banner ---
await page.goto(BASE + '#/pos/billing', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
check('billing: empty-ticket art visible', await page.getByText('Nothing here yet').isVisible())
await shot('05-billing-empty-ticket')
await page.getByText('Chicken Biryani', { exact: true }).first().click()
await page.getByRole('button', { name: 'Beef Karahi' }).first().click()
await page.waitForTimeout(500)
await shot('06-billing-cart')
await page.getByRole('button', { name: /Charge Rs/ }).click()
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'Exact', exact: true }).click()
await page.waitForTimeout(300)
await page.getByRole('button', { name: /Pay Rs/ }).click()
await page.waitForTimeout(1200)
check('billing: payment-done banner visible', await page.getByText('Payment received').isVisible())
await shot('07-billing-success')

// --- Orders: empty state via no-match search, then timeline modal ---
await page.goto(BASE + '#/pos/orders', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await page.locator('input').first().fill('zzz-no-such-order')
await page.waitForTimeout(500)
check('orders: empty state visible', await page.getByText('No data', { exact: false }).first().isVisible())
await shot('08-orders-empty')
await page.locator('input').first().fill('')
await page.waitForTimeout(500)
await page.locator('tbody tr').first().click()
await page.waitForTimeout(800)
check('orders: timeline visible', await page.getByText('Order status').isVisible())
await shot('09-orders-timeline')
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// --- KOT + Tables ---
await page.goto(BASE + '#/pos/kot', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await shot('10-kot')
await page.goto(BASE + '#/pos/tables', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await shot('11-tables')

// --- OrderWeb: place an order -> animated success check ---
await page.goto(BASE + '#/order/alis-cafe', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
await page.getByRole('button', { name: 'Add', exact: true }).first().click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: /Checkout/ }).click()
await page.waitForTimeout(400)
await page.locator('input').nth(0).fill('Test Customer')
await page.locator('input').nth(1).fill('03001234567')
await page.locator('input').nth(2).fill('House 12-B, Street 5, Gulberg III')
await page.getByRole('button', { name: /Place order/ }).click()
await page.waitForTimeout(1200)
check('orderweb: confirmation visible', await page.getByText('Order confirmed').isVisible())
await shot('12-orderweb-done')

// --- Auth: art pop ---
await page.goto(BASE + '#/login', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await shot('13-auth')

check('no console/page errors in stage C flow', errs.length === 0, errs.slice(0, 3).join(' | '))
const failed = results.filter((r) => !r.ok).length
console.log(`\nSTAGE-C-SHOTS: ${results.length - failed}/${results.length} passed`)
await browser.close()
process.exit(failed ? 1 : 0)
