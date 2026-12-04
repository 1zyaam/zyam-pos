// ZYAM POS v2/v4 — i18n 0-gap audit.
// 1. Base check: every key in en.js must exist in ur.js and vice versa.
// 2. Phoenix check: every src/lib/i18n/phx-*-en.js file must have a matching
//    phx-*-ur.js file exporting the same keys (and vice versa), and the
//    deep-merged `phx` dicts must match too.
// Run: npm run verify:i18n (exit 1 on any gap).
import { readdir } from 'node:fs/promises'
import { en } from '../src/lib/i18n/en.js'
import { ur } from '../src/lib/i18n/ur.js'

function keys(obj, prefix = '') {
  const out = []
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') out.push(...keys(v, p))
    else out.push(p)
  }
  return out
}

function deepMerge(target, source) {
  for (const [k, v] of Object.entries(source)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') deepMerge(target[k], v)
    else target[k] = v
  }
  return target
}

let failed = false
function report(label, missingInUr, missingInEn) {
  if (missingInUr.length) console.log(`MISSING IN UR [${label}]:`, missingInUr)
  if (missingInEn.length) console.log(`MISSING IN EN [${label}]:`, missingInEn)
  if (missingInUr.length || missingInEn.length) failed = true
}

// --- 1. Base en/ur check (unchanged) ---
const enKeys = new Set(keys(en))
const urKeys = new Set(keys(ur))
console.log(`en keys: ${enKeys.size}, ur keys: ${urKeys.size}`)
report('base', [...enKeys].filter((k) => !urKeys.has(k)), [...urKeys].filter((k) => !enKeys.has(k)))

// --- 2. Phoenix phx-*.js files ---
const dir = new URL('../src/lib/i18n/', import.meta.url)
const files = (await readdir(dir)).filter((f) => /^phx-.+-(en|ur)\.js$/.test(f))
const stems = new Set(files.map((f) => f.replace(/-(en|ur)\.js$/, '')))
let phxEnTotal = 0
let phxUrTotal = 0
const mergedEn = {}
const mergedUr = {}
for (const stem of [...stems].sort()) {
  const enFile = `${stem}-en.js`
  const urFile = `${stem}-ur.js`
  if (!files.includes(enFile)) { console.log(`MISSING FILE: ${enFile} (have ${urFile})`); failed = true; continue }
  if (!files.includes(urFile)) { console.log(`MISSING FILE: ${urFile} (have ${enFile})`); failed = true; continue }
  const enMod = await import(new URL(enFile, dir).href)
  const urMod = await import(new URL(urFile, dir).href)
  if (!enMod.phx || !urMod.phx) { console.log(`MISSING EXPORT: ${enFile} / ${urFile} must export \`const phx\``); failed = true; continue }
  const ek = new Set(keys(enMod.phx, 'phx'))
  const uk = new Set(keys(urMod.phx, 'phx'))
  phxEnTotal += ek.size
  phxUrTotal += uk.size
  console.log(`${stem}: en ${ek.size} keys, ur ${uk.size} keys`)
  report(stem, [...ek].filter((k) => !uk.has(k)), [...uk].filter((k) => !ek.has(k)))
  deepMerge(mergedEn, { phx: enMod.phx })
  deepMerge(mergedUr, { phx: urMod.phx })
}
// Merged-dict check: catches key collisions / gaps across phx files.
const mergedEnKeys = new Set(keys(mergedEn))
const mergedUrKeys = new Set(keys(mergedUr))
console.log(`phx merged: en ${mergedEnKeys.size} keys, ur ${mergedUrKeys.size} keys`)
report('phx-merged', [...mergedEnKeys].filter((k) => !mergedUrKeys.has(k)), [...mergedUrKeys].filter((k) => !mergedEnKeys.has(k)))

if (failed) process.exit(1)
console.log('i18n 0 gaps — OK')
