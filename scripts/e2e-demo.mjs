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
  args: ['--no-sandbox', '--proxy-server=http://127.0.0.1:8899', '--ignore-certificate-errors'],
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
await page.getByPlaceholder("Ali's Cafe").fill('Test Cafe')
await page.getByPlaceholder('ali@cafe.pk').fill('test@cafe.pk')
await page.getByPlaceholder('••••••••').fill('demo1234')
await page.getByRole('button', { name: 'Open demo dashboard' }).click()
await page.getByRole('button', { name: 'Got it — open dashboard' }).click()
await page.waitForTimeout(800)
check('demo entry: dashboard opens', page.url().includes('#/pos'))
check('demo banner visible', await page.getByText('This is only a demo version').isVisible())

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
await page.waitForTimeout(600)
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

// Admin: both hash forms open admin, no live RPC in demo
await page.goto(BASE + '#admin', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
check('#admin opens admin (not landing)', await page.getByText('ADMIN').first().isVisible())
await page.goto(BASE + '#/admin', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
check('#/admin opens admin (not landing)', await page.getByText('ADMIN').first().isVisible())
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

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nE2E: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)
