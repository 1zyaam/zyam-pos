// STAGE B — Master Admin panel deep verification (demo mode, local build).
// Drives the real admin UI: login screen (no token / bad token), demo entry,
// dashboard, clients list + search, add-client (creates a real local client),
// client detail (access controls, password/PIN/reset, subscription, features,
// login-as-client, per-client activity), reports, activity, settings, theme,
// refresh, logout. Asserts ZERO Supabase requests in demo mode.
// Run: node scripts/verify-admin-demo.mjs  (needs vite preview :4173 + proxy :8899)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const SHOTS = 'verification/screenshots-v4'
mkdirSync(SHOTS, { recursive: true })
const results = []
function check(name, ok, extra = '') {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}

const browser = await chromium.launch({
  executablePath: EXE,
  args: ['--no-sandbox', '--proxy-server=http://127.0.0.1:8899', '--ignore-certificate-errors'],
})

// ---------- Context A: no demo session, no token ----------
const ctxA = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const pageA = await ctxA.newPage()
const errsA = []
pageA.on('pageerror', (e) => errsA.push('pageerror: ' + e.message))
pageA.on('console', (m) => { if (m.type() === 'error') errsA.push('console: ' + m.text()) })
await pageA.goto(BASE + '#admin', { waitUntil: 'networkidle' })
await pageA.getByText('ZYAM POS Admin').waitFor({ state: 'visible', timeout: 20000 })
check('A1 login screen shown with no token', true)
check('A2 login has username + password fields', (await pageA.getByPlaceholder('admin').count()) === 1 && (await pageA.getByPlaceholder('••••••••').count()) === 1)
check('A3 no hardcoded/demo password hint on login', !(await pageA.locator('body').innerText()).match(/password is|default password|admin123/i))
await pageA.getByRole('button', { name: 'Log in', exact: true }).click()
await pageA.waitForTimeout(400)
check('A4 empty login shows required error', await pageA.getByText('Required', { exact: true }).isVisible().catch(() => false))
await pageA.screenshot({ path: `${SHOTS}/admin-01-login.png` })
// Bad token: panel must NOT show client data; it must fail visibly.
await pageA.evaluate(() => sessionStorage.setItem('zyam_admin_token', 'bad-token-probe-0000'))
await pageA.goto(BASE + '#/admin', { waitUntil: 'networkidle' })
await pageA.getByText('Admin RPCs unavailable').waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
const bodyA = await pageA.locator('body').innerText()
check('A5 bad token: no client rows leak', !bodyA.includes("Ali's Cafe"))
check('A6 bad token: RPC-unavailable error shown', /Admin RPCs unavailable/.test(bodyA))
await pageA.screenshot({ path: `${SHOTS}/admin-02-bad-token.png` })
// The three live RPCs reject the bad token with HTTP 400 ("Admin session
// expired") — Chromium logs each failed fetch as a console error. That is
// the server correctly rejecting, and the app handles it (A6); only other
// console/page errors count here.
const realErrsA = errsA.filter((e) => !/status of 400/.test(e))
check('A7 no console/page errors on login screens (besides expected 400 rejections)', realErrsA.length === 0, realErrsA.slice(0, 3).join(' | '))
await ctxA.close()

// ---------- Context B: demo session, full admin drive ----------
const ctxB = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await ctxB.newPage()
const sbReqs = []
page.on('request', (r) => { if (r.url().includes('supabase.co')) sbReqs.push(r.url()) })
const errs = []
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })

await page.goto(BASE + '#/', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Try the demo — no sign-up' }).click()
await page.waitForTimeout(800)
await page.goto(BASE + '#admin', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
check('B1 demo admin entry button shown', await page.getByRole('button', { name: 'Continue as demo admin' }).isVisible())
await page.screenshot({ path: `${SHOTS}/admin-03-login-demo.png` })
await page.getByRole('button', { name: 'Continue as demo admin' }).click()
await page.waitForTimeout(1200)
check('B2 demo entry opens dashboard', await page.getByText('Welcome back, Zyam!').isVisible())
const dashText = await page.locator('body').innerText()
check('B3 dashboard shows 1 client / 1 trial', /Total clients[\s\S]{0,40}1/.test(dashText) && /Trial[\s\S]{0,40}1/.test(dashText))
check('B4 dashboard revenue is real demo revenue (not 0)', /Rs 6,6\d\d/.test(dashText), dashText.match(/Rs [\d,]+/g)?.slice(0, 4).join(', '))
await page.screenshot({ path: `${SHOTS}/admin-04-dashboard.png` })

// Clients list + search
await page.getByRole('button', { name: 'Clients', exact: true }).click()
await page.waitForTimeout(600)
check('B5 clients list shows Ali\'s Cafe', await page.getByText("Ali's Cafe").first().isVisible())
const listText = await page.locator('body').innerText()
check('B6 owner email visible in list', listText.includes('ali@cafe.pk'))
check('B7 orders count shown (8)', /8/.test(listText))
await page.screenshot({ path: `${SHOTS}/admin-05-clients.png` })
await page.getByPlaceholder('Search clients…').fill('zzz-no-match')
await page.waitForTimeout(400)
check('B8 search with no match shows empty state', await page.getByText('No clients found').isVisible())
await page.getByPlaceholder('Search clients…').fill('ali')
await page.waitForTimeout(400)
check('B9 search "ali" finds the client again', await page.getByText("Ali's Cafe").first().isVisible())
await page.getByPlaceholder('Search clients…').fill('')
await page.waitForTimeout(400)

// Add client — must create a REAL local client, not open signup
await page.getByRole('button', { name: 'Add New Client' }).click()
await page.waitForTimeout(400)
await page.getByPlaceholder("Ali's Cafe").fill('Test Dukaan')
await page.getByPlaceholder('Ali Raza').fill('Test Owner')
await page.getByPlaceholder('you@example.com').fill('owner@testdukaan.pk')
await page.getByPlaceholder('0300 1234567').fill('0300 9998887')
await page.screenshot({ path: `${SHOTS}/admin-06-add-client.png` })
await page.getByRole('button', { name: 'Create client' }).click()
await page.waitForTimeout(800)
check('B10 add-client creates the client in the list', await page.getByText('Test Dukaan').first().isVisible())
check('B11 add-client toast shown', await page.getByText('Client created (demo).').isVisible())
await page.screenshot({ path: `${SHOTS}/admin-07-clients-after-add.png` })

// Client detail — Ali's Cafe
await page.getByText("Ali's Cafe").first().click()
await page.waitForTimeout(800)
const detailText = await page.locator('body').innerText()
check('B12 detail shows counts grid (8 orders)', /8/.test(detailText) && detailText.includes('Orders'))
check('B13 detail shows owner email + phone', detailText.includes('ali@cafe.pk') && detailText.includes('0300 1234567'))
await page.screenshot({ path: `${SHOTS}/admin-08-client-detail.png` })

// Access control: freeze -> confirm -> frozen; then activate
await page.getByRole('button', { name: 'Freeze', exact: true }).click()
await page.waitForTimeout(400)
check('B14 freeze asks for confirmation', await page.getByText('Freeze this business?').isVisible())
await page.getByRole('button', { name: 'Freeze', exact: true }).last().click()
await page.waitForTimeout(600)
check('B15 status becomes frozen', await page.getByText('frozen', { exact: true }).first().isVisible())
await page.getByRole('button', { name: 'Activate / Unfreeze' }).click()
await page.waitForTimeout(600)
check('B16 activate sets status active', await page.getByText('active', { exact: true }).first().isVisible())

// Credentials: password validation + show-once; PIN validation + show-once; reset
await page.getByPlaceholder('New password (min 8 chars)').fill('short')
await page.getByRole('button', { name: 'Set client password' }).click()
await page.waitForTimeout(400)
check('B17 short password rejected with toast', await page.getByText('Password must be at least 8 characters.').isVisible())
await page.getByPlaceholder('New password (min 8 chars)').fill('TempPass123')
await page.getByRole('button', { name: 'Set client password' }).click()
await page.waitForTimeout(500)
check('B18 new password shown once', await page.getByText('New password (shown once):').isVisible())
await page.getByPlaceholder('New 6-digit PIN').fill('123')
await page.getByRole('button', { name: 'Set client PIN' }).click()
await page.waitForTimeout(400)
check('B19 short PIN rejected with toast', await page.getByText('PIN must be exactly 6 digits.').isVisible())
await page.getByPlaceholder('New 6-digit PIN').fill('123456')
await page.getByRole('button', { name: 'Set client PIN' }).click()
await page.waitForTimeout(500)
check('B20 new PIN shown once', await page.getByText('New PIN (shown once):').isVisible())
await page.getByRole('button', { name: 'Reset password' }).click()
await page.waitForTimeout(800)
// Demo mode toasts resetDemoDone; live mode toasts resetDone — either proves the reset ran.
check('B21 reset shows temp password once', (await page.getByText('Password reset — temporary password shown once below.').count()) > 0 || (await page.getByText('No email service in demo mode — temporary password set and shown once below.').count()) > 0)
await page.screenshot({ path: `${SHOTS}/admin-09-client-credentials.png` })

// Subscription + features (toggle billing off, save, re-open detail, still off)
await page.locator('input[type="date"]').fill('2027-01-15')
await page.getByRole('button', { name: 'Save', exact: true }).first().click()
await page.waitForTimeout(500)
check('B22 subscription save toasts Saved', await page.getByText('Saved', { exact: true }).first().isVisible())
const billingToggle = page.getByRole('switch', { name: 'billing' })
check('B23 billing feature toggle starts ON (real demo settings)', (await billingToggle.getAttribute('aria-checked')) === 'true')
await billingToggle.click()
await page.waitForTimeout(300)
check('B24 billing toggle turns OFF', (await billingToggle.getAttribute('aria-checked')) === 'false')
await page.getByRole('button', { name: 'Save', exact: true }).last().click()
await page.waitForTimeout(500)
await page.getByRole('button', { name: '← Back' }).click()
await page.waitForTimeout(500)
await page.getByText("Ali's Cafe").first().click()
await page.waitForTimeout(700)
check('B25 billing toggle persists OFF after re-open', (await page.getByRole('switch', { name: 'billing' }).getAttribute('aria-checked')) === 'false')
await page.getByRole('switch', { name: 'billing' }).click() // restore ON
await page.getByRole('button', { name: 'Save', exact: true }).last().click()
await page.waitForTimeout(400)

// Per-client activity shows this session's actions
const detailText2 = await page.locator('body').innerText()
check('B26 detail activity lists session actions', /Updated|Created/.test(detailText2))
await page.getByRole('button', { name: 'Login as this client' }).click()
await page.waitForTimeout(500)
check('B27 login-as-client in demo explains service-key need', await page.getByText('Login-as-client needs the service-role key in Supabase Vault.').isVisible())
await page.getByRole('button', { name: '← Back' }).click()
await page.waitForTimeout(500)

// Reports
await page.getByRole('button', { name: 'Reports', exact: true }).click()
await page.waitForTimeout(600)
const reportsText = await page.locator('body').innerText()
check('B28 reports show real revenue + order totals', /Rs 6,6\d\d/.test(reportsText) && reportsText.includes("Ali's Cafe"))
await page.screenshot({ path: `${SHOTS}/admin-10-reports.png` })

// Activity tab
await page.getByRole('button', { name: 'Activity', exact: true }).click()
await page.waitForTimeout(600)
const actText = await page.locator('body').innerText()
check('B29 activity tab lists session actions', /Created|Updated/.test(actText) && actText.includes('Test Dukaan'))
await page.screenshot({ path: `${SHOTS}/admin-11-activity.png` })

// Settings tab
await page.getByRole('button', { name: 'Settings', exact: true }).click()
await page.waitForTimeout(600)
const settingsText = await page.locator('body').innerText()
check('B30 settings show admin account + service-key status', settingsText.includes('Master Admin') && /Service-role key is not set|Service-key status could not/.test(settingsText))
await page.screenshot({ path: `${SHOTS}/admin-12-settings.png` })

// Theme toggle + refresh + #/admin route + logout
await page.getByRole('button', { name: 'Toggle admin theme' }).click()
await page.waitForTimeout(900)
check('B31 admin theme toggle switches to light', await page.evaluate(() => document.documentElement.classList.contains('admin-light')))
await page.getByRole('button', { name: 'Toggle admin theme' }).click()
await page.waitForTimeout(900)
await page.getByRole('button', { name: 'Refresh' }).click()
await page.waitForTimeout(1000)
check('B32 refresh keeps dashboard data', await page.getByRole('button', { name: 'Dashboard', exact: true }).isVisible())
await page.goto(BASE + '#/admin', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
check('B33 #/admin keeps admin open (not landing)', await page.getByText('ADMIN').first().isVisible())
await page.getByRole('button', { name: 'Log out' }).first().click()
await page.waitForTimeout(600)
check('B34 logout returns to login screen', await page.getByText('ZYAM POS Admin').isVisible())
check('B35 demo mode: zero Supabase requests', sbReqs.length === 0, `${sbReqs.length} requests`)
check('B36 no console/page errors in admin demo flow', errs.length === 0, errs.slice(0, 3).join(' | '))
await ctxB.close()

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nADMIN DEMO: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)
