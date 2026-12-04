// ZYAM POS v2 — i18n: t('page.key') with English fallback (never show a raw key).
// Urdu-Indic digits via formatNumber. Layout stays LTR in both languages.
import { en } from './en.js'
import { ur } from './ur.js'

// ZYAM POS v4 — Phoenix-parity strings: every src/lib/i18n/phx-*-en.js /
// phx-*-ur.js file exports `export const phx = {...}` and is deep-merged
// into the en / ur dicts under key `phx`, so t('phx.nav.today') works in
// both languages with the existing English fallback. Feature builders add
// their own phx-*.js files (see PHOENIX-BUILD.md) — no index.js edit needed.
const phxEnModules = import.meta.glob('./phx-*-en.js', { eager: true })
const phxUrModules = import.meta.glob('./phx-*-ur.js', { eager: true })

function deepMerge(target, source) {
  for (const [k, v] of Object.entries(source)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') deepMerge(target[k], v)
    else target[k] = v
  }
  return target
}
for (const mod of Object.values(phxEnModules)) if (mod.phx) deepMerge(en, { phx: mod.phx })
for (const mod of Object.values(phxUrModules)) if (mod.phx) deepMerge(ur, { phx: mod.phx })

const DICTS = { en, ur }
let lang = 'en'
try { lang = localStorage.getItem('zyam-pos-lang') || 'en' } catch { /* ignore */ }
if (!DICTS[lang]) lang = 'en'

const listeners = new Set()
export function getLang() { return lang }
export function setLang(next) {
  if (!DICTS[next]) return
  lang = next
  try { localStorage.setItem('zyam-pos-lang', next) } catch { /* ignore */ }
  document.documentElement.setAttribute('lang', next)
  listeners.forEach((fn) => fn(next))
}
export function onLangChange(fn) { listeners.add(fn); return () => listeners.delete(fn) }

function lookup(dict, path) {
  return path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), dict)
}

/** t('dashboard.todaySales') or t('dashboard.greeting', { name: 'Ali' }). English fallback. */
export function t(path, vars) {
  let s = lookup(DICTS[lang], path)
  if (s === undefined) s = lookup(en, path)
  if (s === undefined) return path // last resort — never crash; audit flags it
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v))
  }
  return s
}

const URDU_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
export function formatNumber(n) {
  const s = Number(n ?? 0).toLocaleString('en-US')
  if (lang !== 'ur') return s
  return s.replace(/[0-9]/g, (d) => URDU_DIGITS[Number(d)])
}

/** Money: Rs in English, روپے in Urdu. Numbers stay LTR within Urdu text. */
export function formatMoney(n) {
  const num = formatNumber(Math.round(Number(n ?? 0)))
  return lang === 'ur' ? `روپے ${num}` : `Rs ${num}`
}

const URDU_MONTHS = ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر']
export function formatDate(d) {
  const date = d instanceof Date ? d : new Date(d)
  if (lang === 'ur') {
    return `${formatNumber(date.getDate())} ${URDU_MONTHS[date.getMonth()]} ${formatNumber(date.getFullYear())}`
  }
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatTime(d) {
  const date = d instanceof Date ? d : new Date(d)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return lang === 'ur' ? `${formatNumber(hh)}:${formatNumber(mm)}` : `${hh}:${mm}`
}
