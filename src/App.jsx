// ZYAM POS v2 — hash router. All 23 routes, lazy chunks (landing only first).
// BOTH `#admin` and `#/admin` open the admin — v1 bug: `#/admin` fell through to landing.
// No button/link anywhere in the app points to admin (hidden route by design).
import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { t } from './lib/i18n/index.js'
import { BACKEND_CONFIGURED } from './lib/supabase.js'
import { useBusiness, useTheme, useAuth, useOnline } from './hooks/index.js'
import { PosNav } from './components/PosNav.jsx'
import { DemoBanner, OfflineBanner } from './components/chrome.jsx'
import { ToastHost } from './components/feedback.jsx'
import { CommandPalette, useCommandPalette } from './components/Search.jsx'
import { isDemo } from './lib/demo.js'
import { Icon } from './components/icons.jsx'

const Landing = lazy(() => import('./pages/Landing.jsx'))
const Signup = lazy(() => import('./pages/Signup.jsx'))
const Login = lazy(() => import('./pages/Login.jsx'))
const PinLogin = lazy(() => import('./pages/PinLogin.jsx'))
const SchoolSite = lazy(() => import('./pages/SchoolSite.jsx'))
const OrderWeb = lazy(() => import('./pages/OrderWeb.jsx'))
const AdmissionForm = lazy(() => import('./pages/AdmissionForm.jsx'))
const Dashboard = lazy(() => import('./pages/pos/Dashboard.jsx'))
const Billing = lazy(() => import('./pages/pos/Billing.jsx'))
const Tables = lazy(() => import('./pages/pos/Tables.jsx'))
const Kot = lazy(() => import('./pages/pos/Kot.jsx'))
const Orders = lazy(() => import('./pages/pos/Orders.jsx'))
const Inventory = lazy(() => import('./pages/pos/Inventory.jsx'))
const Customers = lazy(() => import('./pages/pos/Customers.jsx'))
const Staff = lazy(() => import('./pages/pos/Staff.jsx'))
const Deals = lazy(() => import('./pages/pos/Deals.jsx'))
const Reports = lazy(() => import('./pages/pos/Reports.jsx'))
const Accounts = lazy(() => import('./pages/pos/Accounts.jsx'))
const Settings = lazy(() => import('./pages/pos/Settings.jsx'))
// COA-MANUAL: manual Chart of Accounts + manual Expenses (2026-12-07).
const Expenses = lazy(() => import('./pages/pos/Expenses.jsx'))
const ChartOfAccounts = lazy(() => import('./pages/pos/ChartOfAccounts.jsx'))
const Students = lazy(() => import('./pages/school/Students.jsx'))
const Fees = lazy(() => import('./pages/school/Fees.jsx'))
const Teachers = lazy(() => import('./pages/school/Teachers.jsx'))
// ZYAM POS v4 — 19-mode business hubs (lazy, one chunk per hub).
const Perfume = lazy(() => import('./pages/modes/Perfume.jsx'))
const QuickSale = lazy(() => import('./pages/modes/QuickSale.jsx'))
const Hotel = lazy(() => import('./pages/modes/Hotel.jsx'))
const Gym = lazy(() => import('./pages/modes/Gym.jsx'))
const Clinic = lazy(() => import('./pages/modes/Clinic.jsx'))
const Laboratory = lazy(() => import('./pages/modes/Laboratory.jsx'))
const Distributor = lazy(() => import('./pages/modes/Distributor.jsx'))
const AutoMoto = lazy(() => import('./pages/modes/AutoMoto.jsx'))
const SmallBusiness = lazy(() => import('./pages/modes/SmallBusiness.jsx'))
const Academy = lazy(() => import('./pages/modes/Academy.jsx'))
const RestaurantTwo = lazy(() => import('./pages/modes/RestaurantTwo.jsx'))
const Admin = lazy(() => import('./pages/admin/Admin.jsx'))
// ZYAM POS v4 — Phoenix-parity pages (lazy; stubs until feature builders land).
const PhxToday = lazy(() => import('./pages/phoenix/Today.jsx'))
const PhxOrdersKanban = lazy(() => import('./pages/phoenix/OrdersKanban.jsx'))
const PhxNewOrder = lazy(() => import('./pages/phoenix/NewOrder.jsx'))
const PhxCounter = lazy(() => import('./pages/phoenix/Counter.jsx'))
const PhxOutlets = lazy(() => import('./pages/phoenix/Outlets.jsx'))
const PhxPartners = lazy(() => import('./pages/phoenix/Partners.jsx'))
const PhxProducts = lazy(() => import('./pages/phoenix/Products.jsx'))
const PhxMaterials = lazy(() => import('./pages/phoenix/Materials.jsx'))
const PhxSuppliers = lazy(() => import('./pages/phoenix/Suppliers.jsx'))
const PhxCustomersKhata = lazy(() => import('./pages/phoenix/CustomersKhata.jsx'))
const PhxReportsStudio = lazy(() => import('./pages/phoenix/ReportsStudio.jsx'))
const PhxStaffStudio = lazy(() => import('./pages/phoenix/StaffStudio.jsx'))
const PhxSettingsStudio = lazy(() => import('./pages/phoenix/SettingsStudio.jsx'))
const PhxAccounts = lazy(() => import('./pages/phoenix/Accounts.jsx'))
const PhxPayroll = lazy(() => import('./pages/phoenix/Payroll.jsx'))
const PhxBackup = lazy(() => import('./pages/phoenix/Backup.jsx'))
const PhxProfile = lazy(() => import('./pages/phoenix/Profile.jsx'))
const PhxAdminReports = lazy(() => import('./pages/phoenix/AdminReports.jsx'))
const PhxProfit = lazy(() => import('./pages/phoenix/Profit.jsx'))
const PhxAlerts = lazy(() => import('./pages/phoenix/Alerts.jsx'))
const PhxRewards = lazy(() => import('./pages/phoenix/Rewards.jsx'))
const PhxDeals = lazy(() => import('./pages/phoenix/DealsPhx.jsx'))
const PhxWebsite = lazy(() => import('./pages/phoenix/Website.jsx'))
const PhxWhatsapp = lazy(() => import('./pages/phoenix/Whatsapp.jsx'))
const PhxMenu = lazy(() => import('./pages/phoenix/Menu.jsx'))
const PhxInventoryAdmin = lazy(() => import('./pages/phoenix/InventoryAdmin.jsx'))
const PhxStaffAdmin = lazy(() => import('./pages/phoenix/StaffAdmin.jsx'))
const PhxAttendance = lazy(() => import('./pages/phoenix/Attendance.jsx'))
const PhxRiders = lazy(() => import('./pages/phoenix/Riders.jsx'))
const PhxUdhaar = lazy(() => import('./pages/phoenix/Udhaar.jsx'))
const PhxAccounting = lazy(() => import('./pages/phoenix/Accounting.jsx'))
const PhxExpenses = lazy(() => import('./pages/phoenix/Expenses.jsx'))
const PhxRadar = lazy(() => import('./pages/phoenix/Radar.jsx'))
const PhxActivity = lazy(() => import('./pages/phoenix/Activity.jsx'))
const PhxCustomize = lazy(() => import('./pages/phoenix/Customize.jsx'))
const PhxBranches = lazy(() => import('./pages/phoenix/Branches.jsx'))
const PhxSettingsAdmin = lazy(() => import('./pages/phoenix/SettingsAdmin.jsx'))

function useHashRoute() {
  const [hash, setHash] = useState(window.location.hash || '#/')
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/')
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return hash
}

export function parseRoute(hash) {
  const raw = (hash || '#/').replace(/^#/, '')
  const [pathPart, queryPart] = raw.split('?')
  const path = pathPart || '/'
  const query = new URLSearchParams(queryPart || '')
  return { path, query }
}

function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lime text-3xl font-bold text-limeink">Z</span>
      <div className="text-lg font-bold tracking-wide text-ink">ZYAM POS</div>
      <div className="text-[14px] text-ink2">{t('common.loading')}</div>
    </div>
  )
}

function ChunkError({ onRetry }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas px-4 text-center">
      <Icon.alert size={40} className="text-warn" />
      <div className="text-lg font-semibold text-ink">{t('errors.pageLoadFailed')}</div>
      <button type="button" onClick={onRetry} className="h-11 cursor-pointer rounded-lg bg-lime px-5 font-semibold text-limeink">{t('errors.reload')}</button>
    </div>
  )
}

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  render() {
    if (this.state.error) return <ChunkError onRetry={() => window.location.reload()} />
    return this.props.children
  }
}

function BackendBanner() {
  if (BACKEND_CONFIGURED) return null
  return (
    <div className="flex items-center justify-center gap-2 bg-warn px-3 py-2 text-center text-[13px] font-semibold text-[#101613]">
      <Icon.alert size={15} /> {t('errors.backendMissing')}
    </div>
  )
}

export default function App() {
  const hash = useHashRoute()
  const { path, query } = parseRoute(hash)
  const { user, pinSession, loading: authLoading } = useAuth()
  const { businesses, business, setBusiness, loading: bizLoading } = useBusiness()
  const { theme, setTheme } = useTheme(business)
  const online = useOnline()
  const palette = useCommandPalette()
  const demo = isDemo()

  const isPos = path === '/pos' || path.startsWith('/pos/')
  const isAdmin = path === '/admin' || path === 'admin' // both #admin and #/admin
  const isPublic = !isPos && !isAdmin

  const page = useMemo(() => {
    if (isAdmin) return <Admin />
    switch (path) {
      case '/': case '': return <Landing />
      case '/signup': return <Signup />
      case '/login': return <Login />
      case '/order': return <OrderWeb slug={query.get('slug')} />
      case '/apply': return <AdmissionForm slug={query.get('slug')} />
      case '/s': return <SchoolSite slug={query.get('slug')} />
      default: break
    }
    if (path.startsWith('/pin/')) return <PinLogin slug={path.replace('/pin/', '')} />
    if (path.startsWith('/order/')) return <OrderWeb slug={path.replace('/order/', '')} />
    if (path.startsWith('/s/')) return <SchoolSite slug={path.replace('/s/', '')} />
    if (path.startsWith('/apply/')) return <AdmissionForm slug={path.replace('/apply/', '')} />
    if (path === '/pos') return <Dashboard business={business} businesses={businesses} loading={bizLoading} />
    if (path === '/pos/billing') return <Billing business={business} tableId={query.get('table')} />
    if (path === '/pos/tables') return <Tables business={business} />
    if (path === '/pos/kot') return <Kot business={business} />
    if (path === '/pos/orders') return <Orders business={business} initialTab={query.get('tab')} />
    if (path === '/pos/inventory') return <Inventory business={business} />
    if (path === '/pos/customers') return <Customers business={business} />
    if (path === '/pos/staff') return <Staff business={business} />
    if (path === '/pos/deals') return <Deals business={business} />
    if (path === '/pos/reports') return <Reports business={business} />
    if (path === '/pos/accounts') return <Accounts business={business} />
    if (path === '/pos/settings') return <Settings business={business} />
    // COA-MANUAL: manual expenses + chart of accounts.
    if (path === '/pos/expenses') return <Expenses business={business} />
    if (path === '/pos/settings/chart-of-accounts') return <ChartOfAccounts business={business} />
    if (path === '/pos/students') return <Students business={business} />
    if (path === '/pos/fees') return <Fees business={business} />
    if (path === '/pos/teachers') return <Teachers business={business} />
    // ZYAM POS v4 — 19-mode business hubs.
    if (path === '/pos/mode/perfume') return <Perfume />
    if (path === '/pos/mode/quick_sale') return <QuickSale />
    if (path === '/pos/mode/hotel') return <Hotel />
    if (path === '/pos/mode/gym') return <Gym />
    if (path === '/pos/mode/clinic') return <Clinic business={business} />
    if (path === '/pos/mode/laboratory') return <Laboratory />
    if (path === '/pos/mode/distributor') return <Distributor />
    if (path === '/pos/mode/auto_moto') return <AutoMoto />
    if (path === '/pos/mode/small_business') return <SmallBusiness />
    if (path === '/pos/academy') return <Academy />
    if (path === '/pos/rest2') return <RestaurantTwo />
    // ZYAM POS v4 — Phoenix-parity routes (Studio shell).
    if (path === '/pos/phx/today') return <PhxToday />
    if (path === '/pos/phx/orders') return <PhxOrdersKanban />
    if (path === '/pos/phx/orders/new') return <PhxNewOrder />
    if (path === '/pos/phx/counter') return <PhxCounter />
    if (path === '/pos/phx/outlets') return <PhxOutlets />
    if (path === '/pos/phx/partners') return <PhxPartners />
    if (path === '/pos/phx/products') return <PhxProducts />
    if (path === '/pos/phx/materials') return <PhxMaterials />
    if (path === '/pos/phx/suppliers') return <PhxSuppliers />
    if (path === '/pos/phx/customers') return <PhxCustomersKhata />
    if (path === '/pos/phx/reports') return <PhxReportsStudio />
    if (path === '/pos/phx/staff') return <PhxStaffStudio />
    if (path === '/pos/phx/settings') return <PhxSettingsStudio />
    if (path === '/pos/phx/accounts') return <PhxAccounts />
    if (path === '/pos/phx/payroll') return <PhxPayroll />
    if (path === '/pos/phx/backup') return <PhxBackup />
    if (path === '/pos/phx/profile') return <PhxProfile />
    // ZYAM POS v4 — Phoenix-parity routes (Admin shell).
    if (path === '/pos/phx/admin-reports') return <PhxAdminReports />
    if (path === '/pos/phx/profit') return <PhxProfit />
    if (path === '/pos/phx/alerts') return <PhxAlerts />
    if (path === '/pos/phx/rewards') return <PhxRewards />
    if (path === '/pos/phx/deals') return <PhxDeals />
    if (path === '/pos/phx/website') return <PhxWebsite />
    if (path === '/pos/phx/whatsapp') return <PhxWhatsapp />
    if (path === '/pos/phx/menu') return <PhxMenu />
    if (path === '/pos/phx/inventory') return <PhxInventoryAdmin />
    if (path === '/pos/phx/admin-staff') return <PhxStaffAdmin />
    if (path === '/pos/phx/attendance') return <PhxAttendance />
    if (path === '/pos/phx/riders') return <PhxRiders />
    if (path === '/pos/phx/udhaar') return <PhxUdhaar />
    if (path === '/pos/phx/accounting') return <PhxAccounting />
    if (path === '/pos/phx/expenses') return <PhxExpenses />
    if (path === '/pos/phx/radar') return <PhxRadar />
    if (path === '/pos/phx/activity') return <PhxActivity />
    if (path === '/pos/phx/customize') return <PhxCustomize />
    if (path === '/pos/phx/branches') return <PhxBranches />
    if (path === '/pos/phx/admin-settings') return <PhxSettingsAdmin />
    return <Landing />
  }, [path, query, isAdmin, business, businesses, bizLoading])

  return (
    <ErrorBoundary>
      <Suspense fallback={<LoadingScreen />}>
        {isPos ? (
          <div className="min-h-screen bg-canvas text-ink">
            <div className="lg:pl-[248px]">
              {demo && <DemoBanner />}
              {!online && <OfflineBanner />}
              <BackendBanner />
            </div>
            <PosNav business={business} businesses={businesses} onSwitchBusiness={setBusiness}
              theme={theme} onThemeChange={setTheme} route={hash} />
            <main className="px-4 pt-4 pb-24 lg:pl-[264px] lg:pr-6 lg:pt-6 lg:pb-10">
              <div className="mx-auto max-w-[1600px]">
                {authLoading || bizLoading ? (
                  <LoadingScreen />
                ) : !business && !demo ? (
                  <NoBusinessCard authed={Boolean(user || pinSession)} />
                ) : (
                  <div key={path} className="page-enter">{page}</div>
                )}
              </div>
            </main>
            <CommandPalette business={business} open={palette.open} onClose={() => palette.setOpen(false)}
              onNavigate={(r) => { window.location.hash = r }} />
            <ToastHost />
          </div>
        ) : isAdmin ? (
          <div className="min-h-screen bg-canvas text-ink">
            <Suspense fallback={<LoadingScreen />}><div key={path} className="page-enter">{page}</div></Suspense>
            <ToastHost />
          </div>
        ) : (
          <div className="min-h-screen bg-canvas text-ink">
            {demo && <DemoBanner />}
            <BackendBanner />
            <Suspense fallback={<LoadingScreen />}><div key={path} className="page-enter">{page}</div></Suspense>
            <ToastHost />
          </div>
        )}
      </Suspense>
    </ErrorBoundary>
  )
}

function NoBusinessCard({ authed }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-card px-6 py-16 text-center">
      <Icon.alert size={40} className="text-warn" />
      <h2 className="mt-4 text-lg font-semibold">{t('dashboard.completeSetup')}</h2>
      <p className="mt-1 max-w-md text-[14px] text-ink2">{t('dashboard.completeSetupSub')}</p>
      <a href={authed ? '#/pos' : '#/login'} className="mt-5 inline-flex h-11 items-center rounded-lg bg-lime px-5 font-semibold text-limeink">
        {authed ? t('common.dashboard') : t('common.loginFirst')}
      </a>
    </div>
  )
}
