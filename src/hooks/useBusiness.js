// useBusiness — resolves the current POS business from either an Authed
// (email/password) session or a Quick-PIN session (sessionStorage).
// Auth users: ALL of the owner's businesses are read (ordered by
// created_at with a name tiebreak — deterministic, never a bare
// .limit(1) that flips between businesses; the two demo businesses
// share a created_at, so the name tiebreak makes Ali's Cafe the
// reliable default), and the owner picks one with the switcher in
// PosNav. The choice persists in localStorage; the default is the
// oldest business (Ali's Cafe first).
// PIN sessions: anon RLS denies the businesses row, so the business identity
// comes from the session payload itself and KPIs come from the
// pin_dashboard RPC (called with the stored PIN token).
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { pinDashboard, businessHeartbeat } from '../lib/api'
import { getLang, setLang, subscribeLang, formatRs, formatNumber, formatDate, formatDateTime, t } from '../lib/i18n'
import { setTheme } from '../lib/theme'

const SELECTED_KEY = 'zyam_pos_business_id'

// LIVE PRESENCE — while a business session is open, the POS app tells the
// server it is alive every 60s (business_heartbeat RPC: one tiny UPDATE).
// The master admin panel shows the client Online when last_seen is within
// ~2 minutes, otherwise Offline + "last seen X ago". Only runs when a
// business is resolved; never blocks the page (failures are swallowed).
function useHeartbeat(businessId, pinSession) {
  useEffect(() => {
    if (!businessId) return undefined
    let stopped = false
    async function beat() {
      try {
        const pinToken = pinSession ? sessionStorage.getItem('zyam_pin_token') : null
        await businessHeartbeat(businessId, pinToken)
      } catch { /* presence is best-effort — never break the POS */ }
    }
    beat()
    const id = setInterval(() => { if (!stopped) beat() }, 60000)
    return () => { stopped = true; clearInterval(id) }
  }, [businessId, pinSession])
}

export function useBusiness() {
  const [business, setBusiness] = useState(null)
  const [businesses, setBusinesses] = useState([])
  const [pinSession, setPinSession] = useState(false)
  const [pinKpis, setPinKpis] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // True when an Auth (email/password) user is logged in — even if they
  // have no business yet (e.g. an account created before migration 009).
  // The Dashboard uses this to show "Complete your setup" instead of the
  // generic "Login karein" card.
  const [authed, setAuthed] = useState(false)
  // Re-run the load (e.g. after Settings saves, so PosNav sees the new
  // feature toggles immediately instead of after a reload).
  const [reloadTick, setReloadTick] = useState(0)
  function refetch() {
    setReloadTick((t) => t + 1)
  }

  // Language (i18n, 2026-12-02): this hook subscribes to the language
  // store, so every POS page using useBusiness re-renders when the
  // language toggles. The business's saved settings.language wins on
  // load / business switch; PIN sessions have no saved language, so the
  // localStorage choice stays.
  const [lang, setLangState] = useState(getLang())
  useEffect(() => subscribeLang(setLangState), [])
  useEffect(() => {
    const l = business?.settings?.language
    if (l === 'en' || l === 'ur') setLang(l)
    // Theme (2026-12-02): same rule as language — the business's saved
    // settings.theme wins on load / business switch; PIN sessions have no
    // saved theme, so the localStorage choice stays.
    const th = business?.settings?.theme
    if (th === 'light' || th === 'dark') setTheme(th)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id])

  function switchBusiness(id) {
    if (!id) return
    setBusinesses((list) => {
      const next = list.find((b) => b.id === id)
      if (next) {
        try { localStorage.setItem(SELECTED_KEY, id) } catch { /* ignore */ }
        setBusiness(next)
      }
      return list
    })
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const { data } = await supabase.auth.getUser()
        const user = data?.user
        if (user) {
          if (!cancelled) setAuthed(true)
          const { data: rows, error: err } = await supabase
            .from('businesses')
            .select('id, slug, name, mode, restaurant_system, phone, whatsapp, email, address, ntn_strn, branding, settings, status, trial_ends_at, subscription_ends_at')
            .eq('owner_id', user.id)
            .order('created_at', { ascending: true })
            // Tiebreak: the demo businesses share a created_at, so
            // without this the default flipped between runs. 'Ali's
            // Cafe' sorts before 'Bright Future School', so Ali's Cafe
            // is reliably the default when no stored choice exists.
            .order('name', { ascending: true })
          if (err) throw err
          if (!cancelled) {
            const list = rows || []
            setBusinesses(list)
            let stored = null
            try { stored = localStorage.getItem(SELECTED_KEY) } catch { /* ignore */ }
            // Deterministic default: the stored choice if it is still one
            // of the owner's businesses, else the oldest business
            // (created_at, then name — Ali's Cafe before Bright Future
            // School when the timestamps tie).
            setBusiness(list.find((b) => b.id === stored) || list[0] || null)
            setPinSession(false)
            setError('')
          }
          return
        }
        // No Auth user — try the Quick-PIN session stored by PinLogin.
        const raw = sessionStorage.getItem('zyam_pin_session')
        if (raw) {
          let sess = null
          try { sess = JSON.parse(raw) } catch { sess = null }
          if (sess?.business_id) {
            if (!cancelled) {
              setBusiness({
                id: sess.business_id,
                name: sess.name || 'Business',
                mode: sess.mode || 'small_business',
                slug: sess.slug || '',
                branding: {},
                settings: {},
              })
              setPinSession(true)
              setError('')
            }
            // PIN dashboard KPIs (migration 003). If the call fails the
            // Dashboard shows a "login with email" note instead.
            const token = sessionStorage.getItem('zyam_pin_token')
            if (token) {
              try {
                const kpi = await pinDashboard(token)
                if (kpi && !cancelled) setPinKpis(kpi)
              } catch { /* PIN KPIs unavailable — Dashboard degrades gracefully */ }
            }
            return
          }
        }
        if (!cancelled) {
          setBusiness(null)
          setError('')
        }
      } catch (e) {
        if (!cancelled) setError(t('common.load_failed_msg'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    // Slow connections used to leave this load pending forever — the POS
    // then sat on "Loading…" with no error and no retry. Race the whole
    // load against 15s so a stall becomes a visible error + Retry.
    let timer = null
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('LOAD_TIMEOUT')), 15000)
    })
    Promise.race([load(), timeout]).catch((e) => {
      if (cancelled) return
      if (e?.message === 'LOAD_TIMEOUT') {
        setError(t('common.load_timeout_msg'))
        setLoading(false)
      }
    }).finally(() => clearTimeout(timer))
    return () => { cancelled = true; clearTimeout(timer) }
  }, [reloadTick])

  // Live presence heartbeat (60s) once the business is known.
  useHeartbeat(business?.id, pinSession)

  return { business, businesses, switchBusiness, refetch, pinSession, pinKpis, loading, error, authed, lang }
}

// Money / number / date formatters — language-aware via the i18n store, so
// every existing call site renders Urdu digits in Urdu mode and Western
// digits in English mode, with the SAME values. See src/lib/i18n/.
export const fmtRs = (n) => formatRs(n)
export const fmtNum = (n, opts) => formatNumber(n, getLang(), opts)
export const fmtDate = (v) => formatDate(v, getLang())
export const fmtDateTime = (v) => formatDateTime(v, getLang())

export const startOfTodayISO = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}
