import { useState } from 'react'
import { data } from '../data'
import { useClients, useDebounced } from '../data/hooks'
import type { Client } from '../types'
import { Button, Field, TextArea } from './ui'

/** Champs modifiables d'un client (enregistrés par le parent). */
export function ClientFields({ client, onChange, withNotes = false }: { client: Client; onChange: (c: Client) => void; withNotes?: boolean }) {
  const set = (k: keyof Client, v: string) => onChange({ ...client, [k]: v })
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Nom" value={client.name} onChange={(e) => set('name', e.target.value)} autoComplete="off" />
      <Field label="Téléphone" type="tel" value={client.phone} onChange={(e) => set('phone', e.target.value)} />
      <Field label="E-mail" type="email" value={client.email} onChange={(e) => set('email', e.target.value)} />
      <Field label="Adresse de facturation" value={client.address} onChange={(e) => set('address', e.target.value)} />
      {withNotes && (
        <TextArea
          label="Notes internes"
          className="sm:col-span-2"
          value={client.notes}
          onChange={(e) => set('notes', e.target.value)}
          placeholder="Non visibles par le client"
        />
      )}
    </div>
  )
}

/**
 * Choix du client d'un devis : recherche par nom, téléphone ou e-mail,
 * reprise d'un client existant ou création d'un nouveau.
 */
export function ClientPicker({
  client,
  onSelect,
  onEdit,
}: {
  client: Client | null
  onSelect: (c: Client | null) => void
  onEdit: (c: Client) => void
}) {
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const debounced = useDebounced(search.trim(), 250)
  const { data: results, loading } = useClients(debounced)

  if (client) {
    return (
      <div>
        <ClientFields client={client} onChange={onEdit} />
        <div className="mt-3 flex flex-wrap gap-2">
          <a
            href={`#/clients/${client.id}`}
            className="inline-flex min-h-11 items-center rounded-xl px-3 font-semibold text-vert hover:bg-creme"
          >
            Fiche client ›
          </a>
          <Button variant="ghost" onClick={() => onSelect(null)}>
            Changer de client
          </Button>
        </div>
        <p className="mt-1 text-xs text-encre/50">Les modifications s’appliquent à la fiche du client (tous ses devis).</p>
      </div>
    )
  }

  async function create() {
    setCreating(true)
    setError('')
    try {
      const q = search.trim()
      const isPhone = /^[+\d][\d\s.\-/()]{5,}$/.test(q)
      const isEmail = q.includes('@')
      const c = await data.createClient(isPhone ? { phone: q } : isEmail ? { email: q } : { name: q })
      setSearch('')
      onSelect(c)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création impossible')
    } finally {
      setCreating(false)
    }
  }

  const show = debounced.length > 0
  return (
    <div>
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Nom, téléphone ou e-mail du client"
        aria-label="Rechercher un client"
        autoComplete="off"
        className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px] outline-none focus:border-vert"
      />
      {show && (
        <ul className="mt-2 divide-y divide-vert/10 overflow-hidden rounded-xl ring-1 ring-vert/15">
          {results.slice(0, 8).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSelect(c)}
                className="flex min-h-12 w-full flex-col items-start justify-center bg-white px-3 py-2 text-left hover:bg-creme"
              >
                <span className="font-semibold">{c.name || 'Sans nom'}</span>
                <span className="text-sm text-encre/60">{[c.phone, c.email].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
          {!loading && results.length === 0 && <li className="bg-white px-3 py-2 text-sm text-encre/60">Aucun client trouvé.</li>}
          <li>
            <button
              type="button"
              disabled={creating}
              onClick={create}
              className="flex min-h-12 w-full items-center bg-creme px-3 text-left font-semibold text-vert disabled:opacity-50"
            >
              + Nouveau client « {search.trim()} »
            </button>
          </li>
        </ul>
      )}
      {!show && (
        <Button variant="secondary" className="mt-2" onClick={create} disabled={creating}>
          + Nouveau client
        </Button>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  )
}
