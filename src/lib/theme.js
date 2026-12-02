// Theme — dark / light for the Zyam POS client app (2026-12-02).
//
// Rules (this task):
// - Dark is the default. The choice persists in localStorage
//   ('zyam-pos-theme') and per business in business.settings.theme
//   (Settings saves it; the business value wins on load, mirroring
//   settings.language — see Settings.jsx).
// - PIN sessions never touch it: they keep the localStorage choice.
// - applyTheme() only flips the 'theme-light' class on <html>; the
//   actual light values are CSS-only overrides in index.css (.theme-light).
// - The switch uses the Inventory Dashboard circle wipe (@code_and_chic):
//   the whole page changes theme as a circle expanding from the pressed
//   button — View Transitions API, 620ms, cubic-bezier(.45,.05,.3,1),
//   radius = Math.hypot(innerWidth, innerHeight)/2. No animation at all
//   under prefers-reduced-motion, and no wipe where startViewTransition
//   is unavailable — the theme just applies instantly.
import { useEffect, useState } from 'react'

export const THEME_KEY = 'zyam-pos-theme'
export const THEMES = ['dark', 'light']

function storedTheme() {
  try {
    const v = localStorage.getItem(THEME_KEY)
    if (v === 'light' || v === 'dark') return v
  } catch { /* ignore */ }
  return 'dark'
}

let currentTheme = typeof localStorage !== 'undefined' ? storedTheme() : 'dark'
const listeners = new Set()

export function getTheme() {
  return currentTheme
}

// Flip the class only — no persistence, no notifications. App.jsx calls
// this on mount with the stored theme so first paint already matches.
export function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark'
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('theme-light', next === 'light')
  }
  return next
}

export function setTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark'
  if (next === currentTheme) {
    // Still re-sync the class (e.g. App mounted before the store did).
    applyTheme(next)
    return
  }
  currentTheme = next
  try { localStorage.setItem(THEME_KEY, next) } catch { /* ignore */ }
  applyTheme(next)
  for (const fn of listeners) fn(next)
}

export function subscribeTheme(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Theme switch with the circle wipe. `event` is the click event from the
// toggle button (its coords are the wipe origin); `next` is 'dark' | 'light'.
export function toggleThemeWithWipe(event, next) {
  const theme = next === 'light' ? 'light' : 'dark'
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const canWipe =
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !reduced
  if (!canWipe) {
    setTheme(theme)
    return
  }
  // Wipe origin: the click point, else the clicked button's centre, else
  // the viewport centre.
  let x = window.innerWidth / 2
  let y = window.innerHeight / 2
  if (event) {
    if (typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      x = event.clientX
      y = event.clientY
    } else if (event.currentTarget && typeof event.currentTarget.getBoundingClientRect === 'function') {
      const r = event.currentTarget.getBoundingClientRect()
      x = r.left + r.width / 2
      y = r.top + r.height / 2
    }
  }
  const r = Math.hypot(window.innerWidth, window.innerHeight) / 2
  const transition = document.startViewTransition(() => setTheme(theme))
  transition.ready.then(() => {
    document.documentElement.animate(
      {
        clipPath: [
          `circle(0px at ${x}px ${y}px)`,
          `circle(${r}px at ${x}px ${y}px)`,
        ],
      },
      {
        duration: 620,
        easing: 'cubic-bezier(.45,.05,.3,1)',
        pseudoElement: '::view-transition-new(root)',
      },
    )
  }).catch(() => { /* transition aborted — the theme is already applied */ })
}

// React hook: subscribes the component so a toggle re-renders it.
export function useTheme() {
  const [theme, setThemeState] = useState(getTheme())
  useEffect(() => subscribeTheme(setThemeState), [])
  return { theme, setTheme, toggleThemeWithWipe }
}
