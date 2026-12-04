// ZYAM POS v2 — single Supabase client. Anon key only; service key NEVER in client code.
import { createClient } from '@supabase/supabase-js'

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || ''
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || ''
export const BACKEND_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)

export const supabase = BACKEND_CONFIGURED
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null

/** Race any promise against a timeout. Timeouts -> visible errors, never silent cards. */
export async function withTimeout(promise, ms, label = 'request') {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms)
  })
  try { return await Promise.race([promise, timeout]) }
  finally { clearTimeout(timer) }
}

export const RPC_TIMEOUT_MS = 20000
export const BUSINESS_TIMEOUT_MS = 15000
export const ADMIN_TIMEOUT_MS = 30000
