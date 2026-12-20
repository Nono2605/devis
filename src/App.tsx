import { useMemo } from 'react'
import { useQuotes, useSettings } from './data/hooks'
import { needsReminder } from './lib/reminders'
import QuoteEditor from './pages/QuoteEditor'
import QuoteList from './pages/QuoteList'
import SettingsPage from './pages/Settings'
import { useRoute } from './router'

export default function App() {
  const route = useRoute()
  const { quotes } = useQuotes()
  const { settings } = useSettings()
  const toRemind = useMemo(
    () => quotes.filter((q) => needsReminder(q, settings.reminderDays)).length,
    [quotes, settings.reminderDays],
  )

  return (
    <div className="min-h-dvh pb-24">
      {route.name === 'list' && <QuoteList />}
      {route.name === 'quote' && <QuoteEditor key={route.id} id={route.id} />}
      {route.name === 'settings' && <SettingsPage />}

      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-vert/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl">
          <NavItem href="#/" active={route.name !== 'settings'} label="Devis" icon="📋" badge={toRemind} />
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
