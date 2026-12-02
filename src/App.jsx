import { Component, Suspense, lazy, useEffect, useState } from 'react'
import Landing from './pages/Landing.jsx'
// Auth pages are lazy too: a first-time visitor only ever sees the landing
// page, so Login/Signup/PIN code must not ride in the first-load chunk.
const Signup = lazy(() => import('./pages/Signup.jsx'))
const Login = lazy(() => import('./pages/Login.jsx'))
const PinLogin = lazy(() => import('./pages/PinLogin.jsx'))
import { isBackendConfigured } from './lib/supabase'
import { applyTheme, getTheme } from './lib/theme'

// LOAD PERFORMANCE (2026-12-02): the whole app used to ship as ONE 676 KB
// JS bundle, so first paint waited for every POS/school/admin page to
// download — on a slow connection that felt like endless buffering. Only the
// landing page stays in the initial chunk; signup/login/PIN are lazy too
// (a first-time visitor only sees the landing page). Everything heavy is
// lazy-loaded on demand (React.lazy) so it downloads only when that route
// opens. Vendor code (React, Supabase) ships in separate parallel chunks
// (see vite.config.js manualChunks) — no single large bundle remains.
// Zyam POS — hash routing: / = landing, #/signup, #/login, #/pin/<slug>,
// #/s/<slug> (public school website), #/order/<slug> (public customer
// ordering web), #/apply/<slug> (public admission),
// #/pos (+ /billing /tables /kot /inventory /customers /staff /deals
// /reports /orders /accounts /settings /students /fees /teachers), #admin.
// Admin opens ONLY via #admin (no button anywhere — Zyam's rule).
const SchoolSite = lazy(() => import('./pages/SchoolSite.jsx'))
const OrderWeb = lazy(() => import('./pages/OrderWeb.jsx'))
const AdmissionForm = lazy(() => import('./pages/AdmissionForm.jsx'))
const Dashboard = lazy(() => import('./pages/pos/Dashboard.jsx'))
const Billing = lazy(() => import('./pages/pos/Billing.jsx'))
const Tables = lazy(() => import('./pages/pos/Tables.jsx'))
const Kot = lazy(() => import('./pages/pos/Kot.jsx'))
const Inventory = lazy(() => import('./pages/pos/Inventory.jsx'))
const Customers = lazy(() => import('./pages/pos/Customers.jsx'))
const Staff = lazy(() => import('./pages/pos/Staff.jsx'))
const Deals = lazy(() => import('./pages/pos/Deals.jsx'))
const Reports = lazy(() => import('./pages/pos/Reports.jsx'))
const Orders = lazy(() => import('./pages/pos/Orders.jsx'))
const Accounts = lazy(() => import('./pages/pos/Accounts.jsx'))
const Settings = lazy(() => import('./pages/pos/Settings.jsx'))
const Students = lazy(() => import('./pages/school/Students.jsx'))
const Fees = lazy(() => import('./pages/school/Fees.jsx'))
const Teachers = lazy(() => import('./pages/school/Teachers.jsx'))
const Admin = lazy(() => import('./pages/Admin.jsx'))

function route() {
  const hash = window.location.hash || '#/'
  if (hash === '#admin' || hash.startsWith('#/admin')) return 'admin'
  if (hash.startsWith('#/signup')) return 'signup'
  if (hash.startsWith('#/login')) return 'login'
  if (hash.startsWith('#/pin/')) return 'pin'
  if (hash.startsWith('#/s/')) return 'school-site'
  if (hash.startsWith('#/order/')) return 'order-web'
  if (hash.startsWith('#/apply/')) return 'apply'
  if (hash.startsWith('#/pos/billing')) return 'billing'
  if (hash.startsWith('#/pos/tables')) return 'tables'
  if (hash.startsWith('#/pos/kot')) return 'kot'
  if (hash.startsWith('#/pos/inventory')) return 'inventory'
  if (hash.startsWith('#/pos/customers')) return 'customers'
  if (hash.startsWith('#/pos/staff')) return 'staff'
  if (hash.startsWith('#/pos/deals')) return 'deals'
  if (hash.startsWith('#/pos/reports')) return 'reports'
  if (hash.startsWith('#/pos/orders')) return 'orders'
  if (hash.startsWith('#/pos/accounts')) return 'accounts'
  if (hash.startsWith('#/pos/settings')) return 'settings'
  if (hash.startsWith('#/pos/students')) return 'students'
  if (hash.startsWith('#/pos/fees')) return 'fees'
  if (hash.startsWith('#/pos/teachers')) return 'teachers'
  if (hash.startsWith('#/pos')) return 'pos'
  return 'landing'
}

// Shown while a lazy route chunk downloads — the ZYAM POS wordmark plus
// "Loading…" on the same midnight background, never a blank black screen.
function Loading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-midnight text-white">
      <div className="font-display text-2xl font-extrabold tracking-tight">
        ZYAM <span className="text-lime">POS</span>
      </div>
      <p className="mt-3 text-sm text-white/60">Loading…</p>
    </div>
  )
}

// A lazy chunk that fails to download (flaky/slow connection) used to leave
// the app stuck on Loading… forever — Suspense never catches it. The
// boundary turns that into a visible error + Reload instead.
class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-midnight px-4 text-center text-white">
          <div className="font-display text-2xl font-extrabold tracking-tight">
            ZYAM <span className="text-lime">POS</span>
          </div>
          <p className="mt-3 text-sm text-white/70">
            Page load nahi ho saka — connection slow ho sakti hai. Dobara try karein.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 rounded-full bg-lime px-5 py-3 font-bold text-ink"
          >
            Reload karein
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

export default function App() {
  const [page, setPage] = useState(route())

  useEffect(() => {
    // Theme (2026-12-02): apply the stored choice (localStorage, default
    // dark) on mount so first paint already matches. The business's saved
    // settings.theme wins over this when Settings loads (see Settings.jsx).
    applyTheme(getTheme())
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
      <ErrorBoundary>
        <Suspense fallback={<Loading />}>
          {/* key remounts the wrapper on every route change so the page-enter
              animation replays consistently on every navigation. */}
          <div key={page} className="anim-page">
          {page === 'signup' && <Signup />}
          {page === 'login' && <Login />}
          {page === 'pin' && <PinLogin />}
          {page === 'school-site' && <SchoolSite />}
          {page === 'order-web' && <OrderWeb />}
          {page === 'apply' && <AdmissionForm />}
          {page === 'pos' && <Dashboard />}
          {page === 'billing' && <Billing />}
          {page === 'tables' && <Tables />}
          {page === 'kot' && <Kot />}
          {page === 'inventory' && <Inventory />}
          {page === 'customers' && <Customers />}
          {page === 'staff' && <Staff />}
          {page === 'deals' && <Deals />}
          {page === 'reports' && <Reports />}
          {page === 'orders' && <Orders />}
          {page === 'accounts' && <Accounts />}
          {page === 'settings' && <Settings />}
          {page === 'students' && <Students />}
          {page === 'fees' && <Fees />}
          {page === 'teachers' && <Teachers />}
          {page === 'admin' && <Admin />}
          </div>
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}
