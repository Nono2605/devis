import { useState } from 'react'
import { NewClientForm } from '../components/ClientPicker'
import { BackLink, Header, HeaderAction } from '../components/Header'
import { blankClient } from '../data/defaults'
import { Icon } from '../components/Icons'
import { ErrorBox } from '../components/QuoteCard'
import { SearchField } from '../components/ui'
import { useClients, useDebounced } from '../data/hooks'
import { navigate } from '../router'

export default function ClientsList() {
  const [search, setSearch] = useState('')
  const debounced = useDebounced(search.trim(), 250)
  const { data: clients, loading, error, reload } = useClients(debounced)

  return (
    <>
      <Header
        title="Clients"
        right={
          <HeaderAction onClick={() => navigate('/clients/nouveau')}>
            <Icon name="plus" size={18} /> Nouveau
          </HeaderAction>
        }
      />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {error && <ErrorBox message={error} onRetry={reload} />}
        <SearchField value={search} onChange={setSearch} placeholder="Rechercher (nom, téléphone, e-mail)" />
        {loading && clients.length === 0 ? (
          <p className="p-6 text-center text-encre/50">Chargement…</p>
        ) : clients.length === 0 ? (
          <p className="rounded-2xl bg-white p-8 text-center text-encre/60">
            {debounced ? 'Aucun client ne correspond.' : 'Aucun client pour l’instant. Ils sont créés depuis les devis.'}
          </p>
        ) : (
          <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
            {clients.map((c) => (
              <li key={c.id}>
                <a href={`#/clients/${c.id}`} className="flex min-h-14 items-center justify-between gap-2 px-4 py-2 active:bg-creme">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{c.name || 'Sans nom'}</span>
                    <span className="block truncate text-sm text-encre/60">
                      {[c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                    </span>
                  </span>
                  <span aria-hidden className="text-encre/30">
                    ›
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  )
}

/** Nouveau client : la fiche n'est créée qu'à l'enregistrement. */
export function NewClientPage() {
  return (
    <>
      <Header title="Nouveau client" left={<BackLink href="#/clients" />} />
      <main className="mx-auto max-w-3xl p-3">
        <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-vert/10">
          <NewClientForm
            initial={blankClient()}
            withNotes
            onCancel={() => navigate('/clients')}
            onSaved={(c) => navigate(`/clients/${c.id}`)}
          />
        </div>
      </main>
    </>
  )
}
