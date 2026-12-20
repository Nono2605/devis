import { createContext, useContext, useMemo } from 'react'
import { dataMode } from './data'
import { useAuth } from './data/auth'
import { useInvoices, useQuotes, useSettings } from './data/hooks'
import { today } from './components/InvoiceBits'
import { unpaidStats } from './lib/invoices'
import { needsReminder } from './lib/reminders'
import ClientDetail from './pages/ClientDetail'
import ClientsList from './pages/ClientsList'
import Dashboard from './pages/Dashboard'
import InvoiceEditor from './pages/InvoiceEditor'
import InvoiceList from './pages/InvoiceList'
import { LoadingPage, LoginPage, MessagePage } from './pages/Login'
import QuoteEditor from './pages/QuoteEditor'
import QuoteList from './pages/QuoteList'
import SettingsPage from './pages/Settings'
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
  const overdue = useMemo(() => unpaidStats(invoices, today()).overdue, [invoices])
  const toRemind = useMemo(
    () => quotes.filter((q) => needsReminder(q, settings.reminderDays)).length,
    [quotes, settings.reminderDays],
  )

  return (
    <div className="min-h-dvh pb-24">
      {dataMode === 'demo' && (
        <div className="pt-safe bg-amber-300 px-3 py-1 text-center text-xs font-semibold text-amber-950">
          Mode démo : données sur cet appareil uniquement (Supabase non configuré)
        </div>
      )}
      {route.name === 'home' && <Dashboard />}
      {route.name === 'list' && <QuoteList />}
      {route.name === 'quote' && <QuoteEditor key={route.id} id={route.id} action={route.action} />}
      {route.name === 'clients' && <ClientsList />}
      {route.name === 'client' && <ClientDetail key={route.id} id={route.id} />}
      {route.name === 'settings' && <SettingsPage />}
      {route.name === 'invoices' && <InvoiceList />}
      {route.name === 'invoice' && <InvoiceEditor key={route.id} id={route.id} />}

      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-vert/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl">
          <NavItem href="#/" active={route.name === 'home'} label="Accueil" icon="🏠" badge={toRemind} />
          <NavItem href="#/devis" active={route.name === 'list' || route.name === 'quote'} label="Devis" icon="📋" />
          <NavItem
            href="#/factures"
            active={route.name === 'invoices' || route.name === 'invoice'}
            label="Factures"
            icon="🧾"
            badge={overdue}
          />
          <NavItem href="#/clients" active={route.name === 'clients' || route.name === 'client'} label="Clients" icon="👥" />
          <NavItem href="#/parametres" active={route.name === 'settings'} label="Paramètres" icon="⚙️" />
        </div>
      </nav>
    </div>
  )
}

function NavItem({
  href,
  active,
  label,
  icon,
  badge,
}: {
  href: string
  active: boolean
  label: string
  icon: string
  badge?: number
}) {
  return (
    <a
      href={href}
      className={`relative flex min-h-14 flex-1 flex-col items-center justify-center text-xs font-semibold ${active ? 'text-vert' : 'text-encre/50'}`}
    >
      <span className="text-xl" aria-hidden>
        {icon}
      </span>
      {label}
      {badge ? (
        <span className="absolute top-1.5 left-1/2 ml-2 rounded-full bg-amber-500 px-1.5 text-[11px] text-white">
          {badge}
        </span>
      ) : null}
    </a>
  )
}
