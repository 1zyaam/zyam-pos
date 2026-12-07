// Restaurant rework verification shots (2026-12-07).
// Demo restaurant (Ali's Cafe): dashboard flow strip + KPIs, billing
// (send-to-kitchen + delivery order placed live), orders delivery detail
// (timeline + delivery panel with plain-text address + Call/WhatsApp —
// NO map/Navigate option), KOT, tables,
// Phoenix counter. Desktop + mobile widths. Zero console/page errors.
// Run: vite preview on :4173 + local proxy :8899, then node scripts/restro-shots.mjs
import { chromium } from 'playwright-core'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const OUT = '/home/hatch/workspace/zyam-pos-v4/verification/screenshots-restro'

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

// --- Dashboard (flow strip + KPIs + top dishes) ---
// Poll: the POS chunk + dashboard mount take >1200ms on a loaded VM
// (stage A: both checks failed at 1200ms, present at 4200ms — app fine).
await page.goto(BASE + '#/pos', { waitUntil: 'networkidle' })
await page.getByText('How an order flows').waitFor({ state: 'visible', timeout: 15000 })
check('dashboard: flow strip visible', await page.getByText('How an order flows').isVisible())
check('dashboard: top dishes visible', await page.getByText('Top dishes today').isVisible())
await shot('01-dashboard-desktop')

// --- Billing: place a delivery order live ---
await page.goto(BASE + '#/pos/billing', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
await page.getByRole('button', { name: 'Chicken Biryani' }).first().click()
await page.getByRole('button', { name: 'Beef Karahi' }).first().click()
await page.getByLabel('Order type').selectOption('delivery')
await page.getByPlaceholder('Delivery boy').fill('Shera')
await page.getByPlaceholder('Delivery address').fill('House 12-B, Street 5, Gulberg III, Near Liberty Market')
await page.getByLabel('Customer').selectOption('cu1')
await shot('02-billing-delivery-ticket')
await page.getByRole('button', { name: 'Send to kitchen' }).click()
await page.waitForTimeout(600)
check('billing: send-to-kitchen confirms', await page.getByText(/sent to kitchen|Order opened/i).first().isVisible().catch(() => false))
await page.getByRole('button', { name: /Charge/ }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Exact', exact: true }).click()
await page.getByRole('button', { name: /^Pay / }).click()
await page.waitForTimeout(1000)
check('billing: receipt shown after pay', await page.getByText('INV-1043').first().isVisible())
await shot('03-billing-receipt-delivery')

// --- Orders: delivery tab -> detail (timeline + delivery panel) ---
await page.goto(BASE + '#/pos/orders?tab=delivery', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
await shot('04-orders-delivery-tab')
await page.getByText('#1043').first().click()
await page.waitForTimeout(800)
const dlg = page.getByRole('dialog')
check('orders: timeline visible', await dlg.getByText('Order status').first().isVisible())
check('orders: collect-in-cash hero visible', await dlg.getByText('Collect in cash').first().isVisible())
check('orders: address is plain text (no map link)', await dlg.getByText('House 12-B, Street 5, Gulberg III, Near Liberty Market').first().isVisible())
check('orders: NO navigate/map link anywhere', (await dlg.locator('a[href*="maps.google.com"], a[href*="google.com/maps"]').count()) === 0)
check('orders: no Navigate text anywhere', (await dlg.getByText('Navigate', { exact: true }).count()) === 0)
check('orders: call button visible', await dlg.getByRole('link', { name: 'Call' }).isVisible())
check('orders: whatsapp button visible', await dlg.locator('a[href^="https://wa.me/"][href*="Order%20%231043"]').first().isVisible())
await shot('05-orders-delivery-detail')

// --- KOT + Tables + Phoenix Counter ---
await page.goto(BASE + '#/pos/kot', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
await shot('06-kot-desktop')
await page.goto(BASE + '#/pos/tables', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
await shot('07-tables-desktop')
await page.goto(BASE + '#/pos/phx/counter', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
check('counter: new bill panel visible', await page.getByText('New bill').first().isVisible())
await shot('08-counter-desktop')

// --- Mobile widths ---
await page.setViewportSize({ width: 390, height: 844 })
await page.goto(BASE + '#/pos', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
await shot('09-dashboard-mobile')
await page.goto(BASE + '#/pos/billing', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
await shot('10-billing-mobile')
await page.goto(BASE + '#/pos/orders?tab=delivery', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await shot('11-orders-mobile')

check('no console/page errors in restaurant flow', errs.length === 0, errs.slice(0, 3).join(' | '))
await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nRESTRO-SHOTS: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)
