// ZYAM POS v2 — hooks: business resolution, access, auth, theme, language.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, BACKEND_CONFIGURED } from '../lib/supabase.js'
import { rpc } from '../lib/rpc.js'
import { getMyBusinesses, getStoredBusinessId, storeBusinessId, getPinSession, isDemo, getDemoBusiness } from '../lib/data.js'
import { getPosTheme, applyPosTheme, getAdminTheme, applyAdminTheme } from '../theme/theme.js'
import { getLang, setLang as setLangLib, onLangChange } from '../lib/i18n/index.js'

// --- Auth: email session + PIN session -----------------------------------------
export function useAuth() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (!BACKEND_CONFIGURED) { setLoading(false); return undefined }
    let alive = true
    supabase.auth.getSession().then(({ data }) => { if (alive) { setUser(data?.session?.user ?? null); setLoading(false) } })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null))
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [])
  const pinSession = getPinSession()
  return { user, pinSession, loading, isAuthed: Boolean(user) || Boolean(pinSession) || isDemo() }
}

// --- Business resolution: oldest = default, stored choice wins -----------------
export function useBusiness() {
  const [businesses, setBusinesses] = useState([])
  const [business, setBusiness] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const list = await getMyBusinesses()
      setBusinesses(list)
      const stored = getStoredBusinessId()
      const chosen = list.find((b) => b.id === stored) || list[0] || null
      if (chosen) storeBusinessId(chosen.id)
      setBusiness(chosen)
    } catch (e) { setError(e) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])
  const switchBusiness = useCallback((id) => {
    const b = businesses.find((x) => x.id === id)
    if (b) { storeBusinessId(id); setBusiness(b) }
  }, [businesses])
  // Presence heartbeat every 60s (failures swallowed — never breaks POS).
  useEffect(() => {
    if (!business || isDemo()) return undefined
    const beat = () => rpc.businessHeartbeat({ p_business_id: business.id }).catch(() => {})
    beat()
    const iv = setInterval(beat, 60000)
    return () => clearInterval(iv)
  }, [business])
  // Accent colour from Settings (branding.accent_color) — lime by default.
  useEffect(() => {
    const accent = business?.branding?.accent_color || '#c6f135'
    document.documentElement.style.setProperty('--lime', accent)
    document.documentElement.style.setProperty('--lime-hover', accent)
  }, [business?.branding?.accent_color])
  return { businesses, business, setBusiness: switchBusiness, loading, error, reload: load }
}

// --- Access control --------------------------------------------------------------
export function useAccess(businessId) {
  const [access, setAccess] = useState(null)
  useEffect(() => {
    if (!businessId || isDemo()) { setAccess({ status: 'trial', allowed: true }); return undefined }
    let alive = true
    rpc.fnCheckAccess({ p_business_id: businessId }).then((d) => { if (alive) setAccess(d) }).catch(() => { if (alive) setAccess({ status: 'unknown', allowed: true }) })
    return () => { alive = false }
  }, [businessId])
  return access
}

// --- POS theme (localStorage + per-business settings.theme wins on load) -----------
export function useTheme(business) {
  const [theme, setThemeState] = useState(getPosTheme())
  useEffect(() => {
    const t = business?.settings?.theme || getPosTheme()
    applyPosTheme(t); setThemeState(t)
  }, [business])
  const setTheme = useCallback((t) => { applyPosTheme(t); setThemeState(t) }, [])
  return { theme, setTheme }
}

// --- Admin theme: separate store, never touches the POS theme ----------------------
export function useAdminTheme() {
  const [theme, setThemeState] = useState(getAdminTheme())
  useEffect(() => { applyAdminTheme(getAdminTheme()) }, [])
  const setTheme = useCallback((t) => { applyAdminTheme(t); setThemeState(t) }, [])
  return { theme, setTheme }
}

// --- Language -----------------------------------------------------------------------
export function useLanguage() {
  const [, force] = useState(0)
  useEffect(() => onLangChange(() => force((n) => n + 1)), [])
  const lang = getLang()
  const setLanguage = useCallback((l) => setLangLib(l), [])
  return { lang, setLanguage }
}

// --- Online/offline indicator ---------------------------------------------------------
export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}

// --- Debounced value --------------------------------------------------------------------
export function useDebounced(value, ms = 250) {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}

// --- Mounted ref guard for stale-data protection -----------------------------------------
export function useAlive() {
  const ref = useRef(true)
  useEffect(() => { ref.current = true; return () => { ref.current = false } }, [])
  return ref
}
