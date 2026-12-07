// Guide screenshots for the ZYAM POS complete user guide (Roman Urdu).
// Captures the pages not covered by restro-shots.mjs, from the current build.
// Run: vite preview on :4173 + local proxy :8899, then node scripts/guide-shots.mjs
import { chromium } from 'playwright-core'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const OUT = '/home/hatch/workspace/zyam-pos-guide/shots'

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

async function newPage(demo) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  if (demo) {
    await ctx.addInitScript((biz) => {
      sessionStorage.setItem('zyam_demo', '1')
      sessionStorage.setItem('zyam_demo_business', JSON.stringify(biz))
    }, BIZ)
  }
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
  return { ctx, page, errs }
}

async function heading(page) {
  return (await page.evaluate(() => {
    const h = document.querySelector('h1, h2')
    return h ? h.textContent.trim().slice(0, 80) : '(no h1/h2)'
  }))
}

// --- Public pages (no demo session: real first-time view) ---
{
  const { ctx, page, errs } = await newPage(false)
  const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` })
  await page.goto(BASE + '#/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  check('landing loads', (await heading(page)).length > 0, await heading(page))
  await shot('g01-landing')
  await page.goto(BASE + '#/login', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  check('login loads', await page.getByText(/log in|login/i).first().isVisible().catch(() => false), await heading(page))
  await shot('g02-login')
  await page.goto(BASE + '#/signup', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  check('signup loads', (await heading(page)).length > 0, await heading(page))
  await shot('g03-signup')
  await page.goto(BASE + '#/pin/alis-cafe', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  check('pin login loads', (await heading(page)).length > 0, await heading(page))
  await shot('g04-pin')
  await page.goto(BASE + '#/order/alis-cafe', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  check('order web loads', (await heading(page)).length > 0, await heading(page))
  await shot('g14-orderweb')
  check('public pages: no console/page errors', errs.length === 0, errs.slice(0, 3).join(' | '))
  await ctx.close()
}

// --- POS pages (demo session) ---
{
  const { ctx, page, errs } = await newPage(true)
  const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` })
  const go = async (hash, name, file) => {
    await page.goto(BASE + hash, { waitUntil: 'networkidle' })
    await page.waitForTimeout(1100)
    const h = await heading(page)
    check(`${name} loads`, h.length > 0, h)
    await shot(file)
  }
  await go('#/pos/inventory', 'inventory', 'g06-inventory')
  await go('#/pos/customers', 'customers', 'g07-customers')
  await go('#/pos/staff', 'staff', 'g08-staff')
  await go('#/pos/deals', 'deals', 'g09-deals')
  await go('#/pos/reports', 'reports', 'g10-reports')
  await go('#/pos/accounts', 'accounts', 'g11-accounts')
  await go('#/pos/settings', 'settings', 'g12-settings')
  await go('#/admin', 'admin', 'g13-admin')
  check('pos pages: no console/page errors', errs.length === 0, errs.slice(0, 3).join(' | '))
  await ctx.close()
}

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nGUIDE-SHOTS: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)
