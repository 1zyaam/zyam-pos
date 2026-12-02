// Admin-only dark / light theme — SEPARATE from the POS client theme
// (src/lib/theme.js). Never import the POS theme store here.
//
// Rules:
// - Own localStorage key ('zyam-admin-theme') and own root class
//   ('admin-dark' on the admin root element). The POS 'zyam-pos-theme'
//   key and 'theme-light' html class are never read or written here, so
//   switching the admin theme can never change (or break) a client's
//   POS theme, and vice versa.
// - Light is the default: the admin panel is the Quixotic light look
//   the user approved. Dark is an opt-in, persisted choice.
// - The switch uses the same Inventory Dashboard circle wipe as the POS
//   switch (View Transitions API, 620ms, cubic-bezier(.45,.05,.3,1),
//   circle expanding from the pressed button). No wipe under
//   prefers-reduced-motion or where startViewTransition is unavailable —
//   the theme just applies instantly.
import { useEffect, useState } from 'react'

export const ADMIN_THEME_KEY = 'zyam-admin-theme'
export const ADMIN_THEMES = ['light', 'dark']

function storedAdminTheme() {
  try {
    const v = localStorage.getItem(ADMIN_THEME_KEY)
    if (v === 'light' || v === 'dark') return v
  } catch { /* ignore */ }
  return 'light'
}

let currentAdminTheme = typeof localStorage !== 'undefined' ? storedAdminTheme() : 'light'
const listeners = new Set()

export function getAdminTheme() {
  return currentAdminTheme
}

export function setAdminTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light'
  if (next === currentAdminTheme) return
  currentAdminTheme = next
  try { localStorage.setItem(ADMIN_THEME_KEY, next) } catch { /* ignore */ }
  for (const fn of listeners) fn(next)
}

export function subscribeAdminTheme(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Theme switch with the circle wipe. `event` is the click event from the
// toggle button (its coords are the wipe origin); the next theme is the
// opposite of the current one. The class flip happens inside the view
// transition so the wipe reveals the new theme.
export function toggleAdminThemeWithWipe(event) {
  const next = currentAdminTheme === 'dark' ? 'light' : 'dark'
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const canWipe =
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !reduced
  if (!canWipe) {
    setAdminTheme(next)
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
  const transition = document.startViewTransition(() => setAdminTheme(next))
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
export function useAdminTheme() {
  const [theme, setThemeState] = useState(getAdminTheme())
  useEffect(() => subscribeAdminTheme(setThemeState), [])
  return { adminTheme: theme, toggleAdminThemeWithWipe }
}
