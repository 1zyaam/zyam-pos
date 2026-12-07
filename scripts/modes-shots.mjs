// 19-mode hub screenshots (2026-12-07).
// One shot per new mode hub (+ Academy, Restaurant System Two, signup
// system picker), desktop 1280. Zero console/page errors.
// Run: vite preview on :4173 + local proxy :8899, then node scripts/modes-shots.mjs
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const OUT = '/home/hatch/workspace/zyam-pos-v4/verification/screenshots-modes'
mkdirSync(OUT, { recursive: true })

const BIZ = (mode, extra = {}) => ({
  id: 'demo-business', name: `Test ${mode}`, slug: `test-${mode}`, mode, status: 'trial',
  trial_ends_at: '2026-12-10', username: 'test@demo.pk',
  branding: { tax_rate: 0.05, receipt_footer: 'Thank you!', invoice_prefix: 'INV-', currency: 'Rs' },
  settings: { features: {}, theme: 'dark', language: 'en', printer: { enabled: true, size: '80mm' }, payments: {} },
  phone: '0300 1234567', whatsapp: '03001234567', address: 'Test', email: 'test@demo.pk',
  ...extra,
})

const SHOTS = [
  { mode: 'perfume', route: '#/pos/mode/perfume', file: '01-perfume-sell' },
  { mode: 'perfume', route: '#/pos/mode/perfume', file: '02-perfume-bills', tab: 'Bills' },
  { mode: 'quick_sale', route: '#/pos/mode/quick_sale', file: '03-quicksale-new' },
  { mode: 'hotel', route: '#/pos/mode/hotel', file: '04-hotel-rooms' },
  { mode: 'hotel', route: '#/pos/mode/hotel', file: '05-hotel-folios', tab: 'Folios' },
  { mode: 'gym', route: '#/pos/mode/gym', file: '06-gym-members' },
  { mode: 'gym', route: '#/pos/mode/gym', file: '07-gym-checkin', tab: 'Check-in' },
  { mode: 'clinic', route: '#/pos/mode/clinic', file: '08-clinic-patients' },
  { mode: 'clinic', route: '#/pos/mode/clinic', file: '09-clinic-appointments', tab: 'Appointments' },
  { mode: 'laboratory', route: '#/pos/mode/laboratory', file: '10-lab-bookings' },
  { mode: 'laboratory', route: '#/pos/mode/laboratory', file: '11-lab-reports', tab: 'Reports' },
  { mode: 'distributor', route: '#/pos/mode/distributor', file: '12-distributor-invoices' },
  { mode: 'distributor', route: '#/pos/mode/distributor', file: '13-distributor-ageing', tab: 'Ageing' },
  { mode: 'auto_moto', route: '#/pos/mode/auto_moto', file: '14-auto-vehicles' },
  { mode: 'auto_moto', route: '#/pos/mode/auto_moto', file: '15-auto-tyres', tab: 'Tyres' },
  { mode: 'small_business', route: '#/pos/mode/small_business', file: '16-small-orders' },
  { mode: 'academy', route: '#/pos/academy', file: '17-academy-batches' },
  { mode: 'academy', route: '#/pos/academy', file: '18-academy-tests', tab: 'Test series' },
  { mode: 'restaurant', route: '#/pos/rest2', file: '19-rest2-order-types', extra: { restaurant_system: 'two' } },
  { mode: 'restaurant', route: '#/pos/rest2', file: '20-rest2-forecast', extra: { restaurant_system: 'two' }, tab: 'Stock forecast' },
  { mode: 'restaurant', route: '#/pos/tables', file: '21-tables-shift', extra: { restaurant_system: 'one' } },
]

const results = []
function check(name, ok, extra = '') {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}

const browser = await chromium.launch({
  executablePath: EXE,
  args: ['--no-sandbox', '--proxy-server=http://127.0.0.1:8899', '--ignore-certificate-errors'],
})

for (const s of SHOTS) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await ctx.addInitScript((biz) => {
    sessionStorage.setItem('zyam_demo', '1')
    sessionStorage.setItem('zyam_demo_business', JSON.stringify(biz))
  }, BIZ(s.mode, s.extra || {}))
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
  await page.goto(BASE + s.route, { waitUntil: 'networkidle' })
  // Lazy hub chunk: wait for the title to render before clicking tabs —
  // a fixed 900ms wait races the chunk load and the tab click times out.
  try { await page.getByRole('heading').first().waitFor({ state: 'visible', timeout: 15000 }) } catch { /* error check below reports it */ }
  // Let the 500ms CountUp on stat cards settle before the screenshot.
  await page.waitForTimeout(800)
  if (s.tab) {
    await page.getByRole('tab', { name: s.tab }).click()
    await page.waitForTimeout(800)
  }
  await page.screenshot({ path: `${OUT}/${s.file}.png` })
  check(`shot ${s.file}: no console/page errors`, errs.length === 0, errs.slice(0, 2).join(' | '))
  await ctx.close()
}

// Signup system picker (no demo session — plain page).
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
  await page.goto(BASE + '#/signup?mode=restaurant', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/22-signup-system-picker.png` })
  check('shot signup picker: no console/page errors', errs.length === 0, errs.slice(0, 2).join(' | '))
  await ctx.close()
}

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nMODES-SHOTS: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)
