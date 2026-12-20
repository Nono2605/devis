import { useState } from 'react'
import { Header } from '../components/Header'
import { ErrorBox } from '../components/QuoteCard'
import { Button } from '../components/ui'
import { data } from '../data'
import { useClients, useDebounced } from '../data/hooks'
import { navigate } from '../router'

export default function ClientsList() {
  const [search, setSearch] = useState('')
  const debounced = useDebounced(search.trim(), 250)
  const { data: clients, loading, error, reload } = useClients(debounced)
  const [createError, setCreateError] = useState('')

  async function onNew() {
    try {
      const c = await data.createClient({})
      navigate(`/clients/${c.id}`)
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Création impossible')
    }
  }

  return (
    <>
      <Header
        title="Clients"
        right={
          <Button onClick={onNew} className="bg-creme text-vert hover:bg-white">
            + Nouveau
          </Button>
        }
      />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {createError && <ErrorBox message={createError} />}
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher (nom, téléphone, e-mail)"
          className="min-h-11 w-full rounded-xl border border-vert/20 bg-white px-3 text-[16px] outline-none focus:border-vert"
        />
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
