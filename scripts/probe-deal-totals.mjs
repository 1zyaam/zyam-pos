// ZYAM POS — receipt-total bug probe (2026-12-07).
// Demo mode: the till's charged total must EQUAL the receipt total when a
// deal applies. Case 1 replays INV-1044 (1x Doodh Patti Rs 120, 10% deal):
// till must charge Rs 113, receipt must show Rs 113. Case 2 checks best-of:
// Biryani + Doodh Patti -> combo Rs 70 beats 10% (Rs 47), total Rs 420.
// Run: node scripts/probe-deal-totals.mjs (needs vite preview on :4173)
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const EXE = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'
const BASE = process.env.PREVIEW_URL || 'http://localhost:4173/'
const OUT = new URL('../verification/screenshots-deal/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })
const results = []
function check(name, ok, extra = '') {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`)
}
const rs = (text, re) => (text.match(re) || [])[1] || null

const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox', '--ignore-certificate-errors'] })

async function newDemoPage() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
  await page.goto(BASE + '#/', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Try the demo — no sign-up' }).click()
  await page.getByText('This is only a demo version').waitFor({ state: 'visible', timeout: 10000 })
  await page.goto(BASE + '#/pos/billing', { waitUntil: 'networkidle' })
  return { ctx, page, errs }
}

async function sellAndReadReceipt(page, items, shotPrefix) {
  for (const name of items) {
    await page.getByText(name, { exact: true }).first().click()
    await page.waitForTimeout(300)
  }
  const ticketText = await page.locator('body').innerText()
  const chargeLabel = await page.getByRole('button', { name: /Charge Rs/ }).textContent()
  await page.screenshot({ path: `${OUT}${shotPrefix}-till.png` })
  await page.getByRole('button', { name: /Charge Rs/ }).click()
  await page.getByRole('button', { name: 'Exact', exact: true }).click()
  await page.getByRole('button', { name: /^Pay Rs/ }).click()
  await page.waitForTimeout(1000)
  await page.getByText('Thank you for visiting!').waitFor({ state: 'visible', timeout: 10000 })
  const receiptText = await page.locator('body').innerText()
  await page.screenshot({ path: `${OUT}${shotPrefix}-receipt.png` })
  return { ticketText, chargeLabel, receiptText }
}

// ---------- Case 1: INV-1044 replay ----------
{
  const { ctx, page, errs } = await newDemoPage()
  const { ticketText, chargeLabel, receiptText } = await sellAndReadReceipt(page, ['Doodh Patti'], '01-doodh-patti')
  check('case1: ticket shows discount line', /Discount — Family Feast/.test(ticketText), ticketText.match(/Discount[^\n]*/)?.[0] || '')
  check('case1: till charges Rs 113 (120 - 12 + 5.4)', /Charge Rs 113/.test(chargeLabel || ''), chargeLabel)
  check('case1: receipt subtotal Rs 120', /Subtotal\s*Rs 120/.test(receiptText))
  check('case1: receipt discount Rs 12', /Discount\s*−Rs 12/.test(receiptText))
  check('case1: receipt GST Rs 5', /GST\s*Rs 5/.test(receiptText))
  check('case1: receipt total Rs 113', /Total\s*Rs 113/.test(receiptText))
  check('case1: receipt paid Rs 113', /Paid\s*Rs 113/.test(receiptText))
  check('case1: till total == receipt total', rs(chargeLabel, /Charge Rs (\d+)/) === rs(receiptText, /Total\s*Rs (\d+)/), `till ${rs(chargeLabel, /Charge Rs (\d+)/)} vs receipt ${rs(receiptText, /Total\s*Rs (\d+)/)}`)
  check('case1: zero console/page errors', errs.length === 0, errs.join(' | '))
  await ctx.close()
}

// ---------- Case 2: combo beats percent ----------
{
  const { ctx, page, errs } = await newDemoPage()
  const { ticketText, chargeLabel, receiptText } = await sellAndReadReceipt(page, ['Chicken Biryani', 'Doodh Patti'], '02-combo')
  check('case2: ticket shows combo deal', /Discount — Biryani \+ Drink Combo/.test(ticketText), ticketText.match(/Discount[^\n]*/)?.[0] || '')
  check('case2: till charges Rs 420 (470 - 70 + 20)', /Charge Rs 420/.test(chargeLabel || ''), chargeLabel)
  check('case2: receipt total Rs 420', /Total\s*Rs 420/.test(receiptText))
  check('case2: receipt discount Rs 70', /Discount\s*−Rs 70/.test(receiptText))
  check('case2: till total == receipt total', rs(chargeLabel, /Charge Rs (\d+)/) === rs(receiptText, /Total\s*Rs (\d+)/), `till ${rs(chargeLabel, /Charge Rs (\d+)/)} vs receipt ${rs(receiptText, /Total\s*Rs (\d+)/)}`)
  check('case2: zero console/page errors', errs.length === 0, errs.join(' | '))
  await ctx.close()
}

await browser.close()
const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
