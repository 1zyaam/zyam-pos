// useBusiness — resolves the current POS business from either an Authed
// (email/password) session or a Quick-PIN session (sessionStorage).
// Auth users: the businesses row is read directly (RLS owner policy).
// PIN sessions: anon RLS denies the businesses row, so the business identity
// comes from the session payload itself and KPIs come from the
// pin_dashboard RPC (called with the stored PIN token).
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { pinDashboard } from '../lib/api'

export function useBusiness() {
  const [business, setBusiness] = useState(null)
  const [pinSession, setPinSession] = useState(false)
  const [pinKpis, setPinKpis] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const { data } = await supabase.auth.getUser()
        const user = data?.user
        if (user) {
          const { data: rows, error: err } = await supabase
            .from('businesses')
            .select('id, slug, name, mode, restaurant_system, phone, whatsapp, email, address, ntn_strn, branding, settings, status, trial_ends_at, subscription_ends_at')
            .eq('owner_id', user.id)
            .limit(1)
          if (err) throw err
          if (!cancelled) {
            setBusiness(rows?.[0] ?? null)
            setPinSession(false)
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
        if (!cancelled) setBusiness(null)
      } catch (e) {
        if (!cancelled) setError(e.message || 'Business load nahi ho saka.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  return { business, pinSession, pinKpis, loading, error }
}

export const fmtRs = (n) =>
  'Rs ' + Number(n ?? 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })

export const startOfTodayISO = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}
