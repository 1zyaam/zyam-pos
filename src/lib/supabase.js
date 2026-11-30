// Zyam POS — Supabase client wiring.
// Only the ANON key lives here (public-safe behind Row Level Security).
// The service_role key must NEVER appear in this repo or in frontend code.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  // Phase 1 scaffold: the app renders the landing page without a backend,
  // but signup/login/POS need these env vars (see README + PLAN.md §8.3).
  console.warn(
    '[Zyam POS] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY not set — backend features are disabled.'
  )
}

export const supabase = createClient(url ?? 'https://placeholder.supabase.co', anonKey ?? 'placeholder')

export const isBackendConfigured = Boolean(url && anonKey && !url.includes('placeholder'))
