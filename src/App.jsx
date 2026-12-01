import { useEffect, useState } from 'react'
import Landing from './pages/Landing.jsx'
import Signup from './pages/Signup.jsx'
import Login from './pages/Login.jsx'
import PinLogin from './pages/PinLogin.jsx'
import Dashboard from './pages/pos/Dashboard.jsx'
import Billing from './pages/pos/Billing.jsx'
import Admin from './pages/Admin.jsx'
import { isBackendConfigured } from './lib/supabase'

// Zyam POS — Phase 1 scaffold.
// Hash routing: / = landing, #/signup, #/login, #/pin/<slug> (quick PIN login),
// #/pos, #/pos/billing, #admin.
// Admin opens ONLY via #admin (no button anywhere — Zyam's rule).
function route() {
  const hash = window.location.hash || '#/'
  if (hash.startsWith('#admin')) return 'admin'
  if (hash.startsWith('#/signup')) return 'signup'
  if (hash.startsWith('#/login')) return 'login'
  if (hash.startsWith('#/pin/')) return 'pin'
  if (hash.startsWith('#/pos/billing')) return 'billing'
  if (hash.startsWith('#/pos')) return 'pos'
  return 'landing'
}

export default function App() {
  const [page, setPage] = useState(route())

  useEffect(() => {
    const onHash = () => setPage(route())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <div className="min-h-screen bg-midnight text-white">
      {!isBackendConfigured && page !== 'landing' && (
        <div className="bg-warn/20 px-4 py-2 text-center text-sm text-warn">
          Backend not configured — set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
          See README.md § Deploy.
        </div>
      )}
      {page === 'landing' && <Landing />}
      {page === 'signup' && <Signup />}
      {page === 'login' && <Login />}
      {page === 'pin' && <PinLogin />}
      {page === 'pos' && <Dashboard />}
      {page === 'billing' && <Billing />}
      {page === 'admin' && <Admin />}
    </div>
  )
}
