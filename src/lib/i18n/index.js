// i18n — Urdu / English language system for the Zyam POS client app.
// (2026-12-02, Zyam: language toggle in Settings.)
//
// Rules (Zyam, voice calls 2026-12-02 ~20:07 + ~20:08):
// - English mode: 100% English everywhere — no Urdu/Roman-Urdu word mixed in.
// - Urdu mode: 100% Urdu (Urdu script) everywhere — no English left over,
//   except the "ZYAM POS" brand name, which stays as-is in both modes.
// - Numbers in Urdu mode render in Urdu-Indic digits (۰۱۲۳۴۵۶۷۸۹) with the
//   SAME values; English mode renders Western digits (0123456789).
// - The choice persists per business in business.settings.language, plus
//   localStorage so the landing/auth pages remember it too.
// - Layout stays LTR in both modes (the Tailwind layout is LTR-oriented);
//   Urdu text renders right-to-left inside its own runs via the bidi
//   algorithm. Only the language + digit script change, never the layout.
// - The Admin panel is the agency's own master panel and stays English.
//
// How it works: a tiny module-level store holds the current language.
// useLang() subscribes components to it (so toggling re-renders the page),
// and useBusiness() also subscribes (so every POS page re-renders on
// toggle). fmtRs/fmtNum/fmtDate read the store directly, so every existing
// call site becomes language-aware with no per-site change. All UI strings
// go through t('page.key') — see the dict modules in this folder.
import { useEffect, useState } from 'react'

export const LANG_KEY = 'zyam-pos-lang'
export const LANGS = ['en', 'ur']

const URDU_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
export function toUrduDigits(value) {
  return String(value ?? '').replace(/[0-9]/g, (d) => URDU_DIGITS[Number(d)])
}

function storedLang() {
  try {
    const v = localStorage.getItem(LANG_KEY)
    if (v === 'en' || v === 'ur') return v
  } catch { /* ignore */ }
  return 'en'
}

let currentLang = typeof localStorage !== 'undefined' ? storedLang() : 'en'
const listeners = new Set()

export function getLang() {
  return currentLang
}

export function setLang(lang) {
  const next = lang === 'ur' ? 'ur' : 'en'
  if (next === currentLang) return
  currentLang = next
  try { localStorage.setItem(LANG_KEY, next) } catch { /* ignore */ }
  for (const fn of listeners) fn(next)
}

export function subscribeLang(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// --- Dictionaries (merged from the modules in this folder) --------------
import { dict as commonDict } from './common'
import { dict as authDict } from './auth'
import { dict as posADict } from './posA'
import { dict as posBDict } from './posB'
import { dict as schoolDict } from './school'

const DICT = { en: {}, ur: {} }
for (const mod of [commonDict, authDict, posADict, posBDict, schoolDict]) {
  Object.assign(DICT.en, mod.en || {})
  Object.assign(DICT.ur, mod.ur || {})
}

// --- Number / money / date formatting (language-aware) -------------------
export function formatNumber(value, lang = currentLang, opts = {}) {
  const n = Number(value ?? 0)
  if (!Number.isFinite(n)) return lang === 'ur' ? '۰' : '0'
  const s = n.toLocaleString('en-PK', opts)
  return lang === 'ur' ? toUrduDigits(s) : s
}

// Money: same value, 'Rs ' prefix in English, 'روپے ' in Urdu.
export function formatRs(value, lang = currentLang) {
  const n = Number(value ?? 0)
  const num = Number.isFinite(n)
    ? n.toLocaleString('en-PK', { maximumFractionDigits: 2 })
    : '0'
  return lang === 'ur' ? `روپے ${toUrduDigits(num)}` : `Rs ${num}`
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_UR = ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر']

export function formatDate(value, lang = currentLang) {
  if (!value) return lang === 'ur' ? '—' : '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  const day = d.getDate()
  const month = lang === 'ur' ? MONTHS_UR[d.getMonth()] : MONTHS_EN[d.getMonth()]
  const year = d.getFullYear()
  return lang === 'ur'
    ? `${toUrduDigits(day)} ${month} ${toUrduDigits(year)}`
    : `${day} ${month} ${year}`
}

export function formatDateTime(value, lang = currentLang) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const time = `${hh}:${mm}`
  return `${formatDate(value, lang)} ${lang === 'ur' ? toUrduDigits(time) : time}`
}

// --- Translate (defined AFTER the formatters: {number} vars call
// formatNumber, so no forward reference exists) ------------------------
export function t(key, vars = {}, lang = currentLang) {
  const table = DICT[lang] || {}
  let s = table[key] ?? DICT.en[key] ?? key
  return String(s).replace(/\{(\w+)\}/g, (_, name) => {
    const v = vars[name]
    if (v == null) return ''
    if (typeof v === 'number') return formatNumber(v, lang)
    return String(v)
  })
}

// --- React hook: subscribes the component to language changes ------------
export function useLang() {
  const [lang, setLangState] = useState(getLang())
  useEffect(() => subscribeLang(setLangState), [])
  return {
    lang,
    setLang,
    dir: 'ltr',
    t: (key, vars) => t(key, vars, lang),
    fmtRs: (n) => formatRs(n, lang),
    fmtNum: (n, opts) => formatNumber(n, lang, opts),
    fmtDate: (v) => formatDate(v, lang),
    fmtDateTime: (v) => formatDateTime(v, lang),
  }
}
