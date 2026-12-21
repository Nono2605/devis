import { AddressFields } from './AddressFields'
import { useEffect, useState } from 'react'
import { data } from '../data'
import { useClients, useDebounced } from '../data/hooks'
import { blankClient } from '../data/defaults'
import { matchClient } from '../lib/requests'
import type { Client } from '../types'
import { Button, Field, TextArea } from './ui'

/** Pré-remplit la fiche d'après ce qui a été tapé dans la recherche (nom, téléphone ou e-mail). */
export function clientFromSearch(q: string): Client {
  const s = q.trim()
  if (s.includes('@')) return blankClient({ email: s })
  if (/^[+\d][\d\s.\-/()]{5,}$/.test(s)) return blankClient({ phone: s })
  return blankClient({ name: s })
}

/**
 * Nouveau client : rien n'est créé tant qu'on n'a pas touché « Enregistrer le client » (nom obligatoire),
 * pour ne pas laisser de fiches vides. Signale un client existant avec le même téléphone ou e-mail.
 */
export function NewClientForm({
  initial,
  onSaved,
  onCancel,
  withNotes = false,
  saveLabel = 'Enregistrer le client',
}: {
  initial: Client
  onSaved: (c: Client) => void
  onCancel: () => void
  withNotes?: boolean
  saveLabel?: string
}) {
  const [draft, setDraft] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [twin, setTwin] = useState<Client | null>(null)
  const phone = useDebounced(draft.phone.trim(), 400)
  const email = useDebounced(draft.email.trim(), 400)

  // même téléphone ou même e-mail qu'un client déjà enregistré ?
  useEffect(() => {
    let active = true
    const queries = [phone.replace(/\D/g, '').length >= 6 ? phone : '', email.includes('@') ? email : ''].filter(Boolean)
    if (!queries.length) {
      setTwin(null)
      return
    }
    Promise.all(queries.map((q) => data.listClients(q)))
      .then((lists) => active && setTwin(matchClient(lists.flat(), { phone, email })))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [phone, email])

  async function save() {
    const c = {
      ...draft,
      name: draft.name.trim(),
      phone: draft.phone.trim(),
      email: draft.email.trim(),
      address: draft.address.trim(),
      zip: draft.zip.trim(),
      city: draft.city.trim(),
    }
    if (!c.name) return setError('Indiquez le nom du client.')
    if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return setError('E-mail invalide.')
    setBusy(true)
    setError('')
    try {
      const created = await data.createClient({
        name: c.name,
        phone: c.phone,
        email: c.email,
        address: c.address,
        zip: c.zip,
        city: c.city,
        country: c.country,
        notes: c.notes,
      })
      onSaved(created)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création impossible')
      setBusy(false)
    }
  }

  return (
    <form
      className="rounded-xl bg-creme-2/60 p-3 ring-1 ring-vert/15"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <p className="mb-3 font-semibold text-vert">Nouveau client</p>
      <ClientFields client={draft} onChange={setDraft} withNotes={withNotes} />
      {twin && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
          <span className="min-w-0 flex-1">
            Déjà enregistré : <strong>{twin.name || 'Sans nom'}</strong> ({[twin.phone, twin.email].filter(Boolean).join(' · ')})
          </span>
          <Button variant="secondary" onClick={() => onSaved(twin)}>
            Utiliser ce client
          </Button>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Annuler
        </Button>
        <Button type="submit" className="flex-1" disabled={busy || !draft.name.trim()}>
          {busy ? 'Enregistrement…' : saveLabel}
        </Button>
      </div>
      {!draft.name.trim() && <p className="mt-1 text-xs text-encre/50">Le nom est obligatoire.</p>}
    </form>
  )
}

/** Champs modifiables d'un client (enregistrés par le parent). */
export function ClientFields({ client, onChange, withNotes = false }: { client: Client; onChange: (c: Client) => void; withNotes?: boolean }) {
  const set = (k: keyof Client, v: string) => onChange({ ...client, [k]: v })
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Nom" value={client.name} onChange={(e) => set('name', e.target.value)} autoComplete="off" />
      <Field label="Téléphone" type="tel" value={client.phone} onChange={(e) => set('phone', e.target.value)} />
      <Field label="E-mail" type="email" value={client.email} onChange={(e) => set('email', e.target.value)} />
      <fieldset className="space-y-2 rounded-xl bg-creme-2 p-3 sm:col-span-2">
        <legend className="px-1 text-sm font-semibold text-vert">Adresse de facturation</legend>
        <AddressFields value={client} onChange={(a) => onChange({ ...client, ...a })} />
      </fieldset>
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
  const [creating, setCreating] = useState<Client | null>(null)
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

  const create = () => setCreating(clientFromSearch(search))

  if (creating)
    return (
      <NewClientForm
        initial={creating}
        onCancel={() => setCreating(null)}
        onSaved={(c) => {
          setCreating(null)
          setSearch('')
          onSelect(c)
        }}
      />
    )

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
              onClick={create}
              className="flex min-h-12 w-full items-center bg-creme px-3 text-left font-semibold text-vert disabled:opacity-50"
            >
              + Nouveau client « {search.trim()} »
            </button>
          </li>
        </ul>
      )}
      {!show && (
        <Button variant="secondary" className="mt-2" onClick={create}>
          + Nouveau client
        </Button>
      )}
    </div>
  )
}
