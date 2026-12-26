import { isPending } from './lib/requests'
import { createContext, useContext, useMemo } from 'react'
import { dataMode } from './data'
import { useAuth } from './data/auth'
import { useInvoices, useQuotes, useRequests, useSettings } from './data/hooks'
import { today } from './components/InvoiceBits'
import { unpaidStats } from './lib/invoices'
import { needsReminder } from './lib/reminders'
import ClientDetail from './pages/ClientDetail'
import ClientsList from './pages/ClientsList'
import NewClient from './pages/NewClient'
import Dashboard from './pages/Dashboard'
import InvoiceEditor from './pages/InvoiceEditor'
import InvoiceList from './pages/InvoiceList'
import { LoadingPage, LoginPage, MessagePage } from './pages/Login'
import QuoteEditor from './pages/QuoteEditor'
import NewQuote from './pages/NewQuote'
import NewInvoice from './pages/NewInvoice'
import QuoteList from './pages/QuoteList'
import SettingsPage from './pages/Settings'
import MorePage from './pages/More'
import ExportPage from './pages/Export'
import RevenuePage from './pages/Revenue'
import ExpenseList from './pages/ExpenseList'
import ExpenseEditor from './pages/ExpenseEditor'
import Planning from './pages/Planning'
import HoursList from './pages/HoursList'
import EmployeesList, { EmployeeDetail } from './pages/Employees'
import HoursEditor from './pages/HoursEditor'
import RequestList from './pages/RequestList'
import RequestDetail from './pages/RequestDetail'
import PublicRequestForm from './pages/PublicRequestForm'
import { SideNavLayout } from './components/SideNav'
import { useRoute } from './router'
import type { Member } from './types'

export interface Session {
  member: Member
  email: string
  userId: string | null
}

const SessionContext = createContext<Session | null>(null)

export function useSession(): Session {
  const s = useContext(SessionContext)
  if (!s) throw new Error('Session absente')
  return s
}

export default function App() {
  const route = useRoute()
  // formulaire envoyé à un client : public, sans connexion ni menu
  if (route.name === 'publicForm') return <PublicRequestForm token={route.token} />
  return <Private />
}

function Private() {
  const auth = useAuth()

  if (dataMode === 'unconfigured')
    return (
      <MessagePage
        title="Configuration manquante"
        message="Les variables VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY ne sont pas définies pour ce déploiement."
      />
    )
  if (auth.status === 'loading') return <LoadingPage />
  if (auth.status === 'signedOut') return <LoginPage />
  if (auth.status === 'error') return <MessagePage title="Connexion impossible" message={auth.message} />
  if (auth.status === 'notMember')
    return (
      <MessagePage
        title="Accès non autorisé"
        message={`Le compte ${auth.email} n’est pas encore membre de l’équipe. Demandez au patron de vous ajouter.`}
      />
    )

  return (
    <SessionContext.Provider value={{ member: auth.member, email: auth.email, userId: auth.userId }}>
      <Main />
    </SessionContext.Provider>
  )
}

function Main() {
  const route = useRoute()
  const { data: quotes } = useQuotes()
  const { settings } = useSettings()
  const { data: invoices } = useInvoices()
  const { data: requests } = useRequests()
  const newRequests = useMemo(() => requests.filter(isPending).length, [requests])
  const overdue = useMemo(() => unpaidStats(invoices, today()).overdue, [invoices])
  const toRemind = useMemo(
    () => quotes.filter((q) => needsReminder(q, settings.reminderDays)).length,
    [quotes, settings.reminderDays],
  )

  return (
    <SideNavLayout route={route} badges={{ toRemind, overdue, newRequests }}>
    <div className="min-h-dvh pb-safe">
      {dataMode === 'demo' && (
        <div className="pt-safe bg-amber-300 px-3 py-1 text-center text-xs font-semibold text-amber-950">
          Mode démo : données sur cet appareil uniquement (Supabase non configuré)
        </div>
      )}
      {route.name === 'home' && <Dashboard />}
      {route.name === 'list' && <QuoteList />}
      {route.name === 'quote' && <QuoteEditor key={route.id} id={route.id} action={route.action} />}
      {route.name === 'newQuote' && (
        <NewQuote key={`${route.clientId ?? ''}|${route.requestId ?? ''}`} clientId={route.clientId} requestId={route.requestId} />
      )}
      {route.name === 'clients' && <ClientsList />}
      {route.name === 'client' && <ClientDetail key={route.id} id={route.id} />}
      {route.name === 'newClient' && <NewClient />}
      {route.name === 'settings' && <SettingsPage key={route.section} section={route.section} />}
      {route.name === 'more' && <MorePage />}
      {route.name === 'export' && <ExportPage />}
      {route.name === 'revenue' && <RevenuePage />}
      {route.name === 'invoices' && <InvoiceList />}
      {route.name === 'invoice' && <InvoiceEditor key={route.id} id={route.id} />}
      {route.name === 'newInvoice' && <NewInvoice key={route.clientId ?? ''} clientId={route.clientId} />}
      {route.name === 'expenses' && <ExpenseList />}
      {route.name === 'expense' && <ExpenseEditor key={route.id} id={route.id} />}
      {route.name === 'planning' && <Planning />}
      {route.name === 'employees' && <EmployeesList />}
      {route.name === 'employee' && <EmployeeDetail key={route.id} id={route.id} />}
      {route.name === 'hours' && <HoursList />}
      {route.name === 'hoursEntry' && <HoursEditor key={route.id} id={route.id} />}
      {route.name === 'requests' && <RequestList />}
      {route.name === 'request' && <RequestDetail key={route.id} id={route.id} />}
    </div>
    </SideNavLayout>
  )
}
