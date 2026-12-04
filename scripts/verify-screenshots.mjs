// ZYAM POS v2 — screenshot verification (ARCHITECTURE §8).
// Serves `dist/` via vite preview, screenshots every route at 360/768/1280,
// captures console/page errors. Run: node scripts/verify-screenshots.mjs
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const OUT = new URL('../verification/screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const DEMO_BUSINESS = {
  id: 'demo-business', name: "Ali's Cafe", slug: 'alis-cafe', mode: 'restaurant', status: 'trial',
  trial_ends_at: '2026-12-10', username: 'ali@cafe.pk',
  branding: { tax_rate: 0.05, receipt_footer: 'Thank you for visiting!', invoice_prefix: 'INV-', currency: 'Rs' },
  settings: { features: {}, theme: 'dark', language: 'en', printer: { enabled: true, size: '80mm' }, payments: { jazzcash: { enabled: true, account_number: '0300-1234567', account_title: "Ali's Cafe" }, easypaisa: { enabled: true, account_number: '0300-1234567', account_title: "Ali's Cafe" } } },
  phone: '0300 1234567', whatsapp: '03001234567', address: 'Main Bazaar, Faisalabad', email: 'ali@cafe.pk',
}

const PUBLIC_ROUTES = [
  ['landing', '#/'],
  ['signup', '#/signup'],
  ['login', '#/login'],
  ['pin', '#/pin/alis-cafe'],
  ['school-site', '#/s/bright-future-school'],
  ['order-web', '#/order/alis-cafe'],
  ['admission', '#/apply/bright-future-school'],
  ['admin-login', '#/admin'],
]
const POS_ROUTES = [
  ['dashboard', '#/pos'],
  ['billing', '#/pos/billing'],
  ['tables', '#/pos/tables'],
  ['kot', '#/pos/kot'],
  ['orders', '#/pos/orders'],
  ['inventory', '#/pos/inventory'],
  ['customers', '#/pos/customers'],
  ['staff', '#/pos/staff'],
  ['deals', '#/pos/deals'],
  ['reports', '#/pos/reports'],
  ['accounts', '#/pos/accounts'],
  ['settings', '#/pos/settings'],
  ['students', '#/pos/students'],
  ['fees', '#/pos/fees'],
  ['teachers', '#/pos/teachers'],
]

const VIEWPORTS = [
  { name: '360', width: 360, height: 800 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 900 },
]

const errors = []
let currentShot = 'startup'
// chrome-headless-shell cannot use the authenticated egress proxy directly;
// use the local unauthenticated forward proxy (scripts/local-proxy.mjs, :8899).
const proxy = process.env.LOCAL_PROXY || 'http://127.0.0.1:8899'
const browser = await chromium.launch({
  executablePath: EXE,
  args: ['--no-sandbox', `--proxy-server=${proxy}`, '--ignore-certificate-errors'],
})

async function shoot(page, name, hash, viewport, demo = false) {
  currentShot = `${name}@${viewport.name}`
  await page.setViewportSize({ width: viewport.width, height: viewport.height })
  await page.goto(BASE + hash, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => errors.push(`${name}@${viewport.name}: nav failed — ${e.message}`))
  await page.waitForTimeout(1200)
  const file = path.join(OUT, `${name}-${viewport.name}.png`)
  await page.screenshot({ path: file, fullPage: false })
  return file
}

const ctx = await browser.newContext()
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror [${currentShot}]: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console [${currentShot}]: ${m.text()}`) })

for (const vp of VIEWPORTS) {
  for (const [name, hash] of PUBLIC_ROUTES) {
    await shoot(page, name, hash, vp)
  }
}

// Demo session for POS routes (local-only, zero server writes).
// NOTE: hash-only navigation does not reload the document, so the demo session
// must be set via addInitScript on a FRESH context before the first load.
const ctx2 = await browser.newContext()
await ctx2.addInitScript((biz) => {
  sessionStorage.setItem('zyam_demo', '1')
  sessionStorage.setItem('zyam_demo_business', JSON.stringify(biz))
  sessionStorage.setItem('zyam_admin_token', 'demo-admin-token')
}, DEMO_BUSINESS)
const page2 = await ctx2.newPage()
page2.on('pageerror', (e) => errors.push(`pageerror(demo) [${currentShot}]: ${e.message}`))
page2.on('console', (m) => { if (m.type() === 'error') errors.push(`console(demo) [${currentShot}]: ${m.text()}`) })
page2.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()} [${currentShot}]: ${r.url()}`) })
async function shoot2(name, hash, viewport) {
  currentShot = `${name}@${viewport.name}`
  await page2.setViewportSize({ width: viewport.width, height: viewport.height })
  await page2.goto(BASE + hash, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => errors.push(`${name}@${viewport.name}: nav failed — ${e.message}`))
  await page2.waitForTimeout(1200)
  await page2.screenshot({ path: path.join(OUT, `${name}-${viewport.name}.png`), fullPage: false })
}
for (const vp of VIEWPORTS) {
  for (const [name, hash] of POS_ROUTES) {
    await shoot2(`pos-${name}`, hash, vp)
  }
  await shoot2('admin-dashboard', '#/admin', vp)
  await shoot2('admin-clients', '#/admin', vp)
}

// Light theme check: landing + dashboard at 1280.
await page2.evaluate(() => { localStorage.setItem('zyam-pos-theme', 'light'); document.documentElement.classList.add('theme-light') })
await shoot2('landing-light', '#/', { name: '1280', width: 1280, height: 900 })
await shoot2('pos-dashboard-light', '#/pos', { name: '1280', width: 1280, height: 900 })
// Demo-mode public pages (local-only data layer).
await shoot2('demo-order-web', '#/order/alis-cafe', { name: '1280', width: 1280, height: 900 })
await shoot2('demo-school-site', '#/s/bright-future-school', { name: '1280', width: 1280, height: 900 })
// Admin #admin (no slash) vs #/admin — both must open admin, not landing.
await shoot2('admin-noslash', '#admin', { name: '1280', width: 1280, height: 900 })

await browser.close()
const files = fs.readdirSync(OUT).filter((f) => f.endsWith('.png'))
console.log(`Screenshots: ${files.length} files in ${OUT}`)
console.log('Console/page errors:', errors.length ? errors : 'NONE')
fs.writeFileSync(new URL('../verification/screenshot-errors.json', import.meta.url).pathname, JSON.stringify(errors, null, 2))
