// ZYAM POS v2 — theme apply + circle-wipe switch.
// Spec (DESIGN-BRIEF §8.2, §1.8 C4): View Transitions API, 620 ms,
// cubic-bezier(.65,0,.35,1), origin = clicked button centre.
// Instant fallback under prefers-reduced-motion or without the API.
const WIPE_MS = 620

export function getPosTheme() {
  try { return localStorage.getItem('zyam-pos-theme') || 'dark' } catch { return 'dark' }
}
export function getAdminTheme() {
  try { return localStorage.getItem('zyam-admin-theme') || 'dark' } catch { return 'dark' }
}

export function applyPosTheme(theme) {
  document.documentElement.classList.toggle('theme-light', theme === 'light')
  try { localStorage.setItem('zyam-pos-theme', theme) } catch { /* ignore */ }
}

export function applyAdminTheme(theme) {
  document.documentElement.classList.toggle('admin-light', theme === 'light')
  try { localStorage.setItem('zyam-admin-theme', theme) } catch { /* ignore */ }
}

/** Circle-wipe theme switch. `event` = the click event (origin = button centre). */
export function wipeTheme(nextTheme, event, apply) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const vt = document.startViewTransition
  const doSwitch = () => apply(nextTheme)
  if (reduced || typeof vt !== 'function' || !event) { doSwitch(); return }
  const x = event.clientX ?? window.innerWidth / 2
  const y = event.clientY ?? window.innerHeight / 2
  const end = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  const transition = vt.call(document, doSwitch)
  transition.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
      { duration: WIPE_MS, easing: 'cubic-bezier(.65,0,.35,1)', pseudoElement: '::view-transition-new(root)' },
    )
  }).catch(() => { /* transition aborted — theme already switched */ })
}
