import { useEffect, useState } from 'react'
import Landing from './pages/Landing.jsx'
import Signup from './pages/Signup.jsx'
import Login from './pages/Login.jsx'
import PinLogin from './pages/PinLogin.jsx'
import SchoolSite from './pages/SchoolSite.jsx'
import AdmissionForm from './pages/AdmissionForm.jsx'
import Dashboard from './pages/pos/Dashboard.jsx'
import Billing from './pages/pos/Billing.jsx'
import Tables from './pages/pos/Tables.jsx'
import Kot from './pages/pos/Kot.jsx'
import Inventory from './pages/pos/Inventory.jsx'
import Customers from './pages/pos/Customers.jsx'
import Staff from './pages/pos/Staff.jsx'
import Deals from './pages/pos/Deals.jsx'
import Reports from './pages/pos/Reports.jsx'
import Accounts from './pages/pos/Accounts.jsx'
import Settings from './pages/pos/Settings.jsx'
import Students from './pages/school/Students.jsx'
import Fees from './pages/school/Fees.jsx'
import Teachers from './pages/school/Teachers.jsx'
import Admin from './pages/Admin.jsx'
import { isBackendConfigured } from './lib/supabase'

// Zyam POS — hash routing: / = landing, #/signup, #/login, #/pin/<slug>,
// #/s/<slug> (public school website), #/apply/<slug> (public admission),
// #/pos (+ /billing /tables /kot /inventory /customers /staff /deals
// /reports /accounts /settings /students /fees /teachers), #admin.
// Admin opens ONLY via #admin (no button anywhere — Zyam's rule).
function route() {
  const hash = window.location.hash || '#/'
  if (hash.startsWith('#admin')) return 'admin'
  if (hash.startsWith('#/signup')) return 'signup'
  if (hash.startsWith('#/login')) return 'login'
  if (hash.startsWith('#/pin/')) return 'pin'
  if (hash.startsWith('#/s/')) return 'school-site'
  if (hash.startsWith('#/apply/')) return 'apply'
  if (hash.startsWith('#/pos/billing')) return 'billing'
  if (hash.startsWith('#/pos/tables')) return 'tables'
  if (hash.startsWith('#/pos/kot')) return 'kot'
  if (hash.startsWith('#/pos/inventory')) return 'inventory'
  if (hash.startsWith('#/pos/customers')) return 'customers'
  if (hash.startsWith('#/pos/staff')) return 'staff'
  if (hash.startsWith('#/pos/deals')) return 'deals'
  if (hash.startsWith('#/pos/reports')) return 'reports'
  if (hash.startsWith('#/pos/accounts')) return 'accounts'
  if (hash.startsWith('#/pos/settings')) return 'settings'
  if (hash.startsWith('#/pos/students')) return 'students'
  if (hash.startsWith('#/pos/fees')) return 'fees'
  if (hash.startsWith('#/pos/teachers')) return 'teachers'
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
      {page === 'school-site' && <SchoolSite />}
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
      {page === 'accounts' && <Accounts />}
      {page === 'settings' && <Settings />}
      {page === 'students' && <Students />}
      {page === 'fees' && <Fees />}
      {page === 'teachers' && <Teachers />}
      {page === 'admin' && <Admin />}
    </div>
  )
}
