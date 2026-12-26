import { useEffect, useState } from 'react'
import { AddressFields } from '../components/AddressFields'
import { Header } from '../components/Header'
import { Icon } from '../components/Icons'
import { GuardedBack } from '../components/LeaveGuard'
import { ClientCard } from '../components/Overview'
import { Missing } from '../components/QuoteFields'
import { StepPart, StepProgress } from '../components/Steps'
import { Button, Card, Field, TextArea } from '../components/ui'
import { data } from '../data'
import { blankClient } from '../data/defaults'
import { useDebounced } from '../data/hooks'
import { addressLines } from '../lib/address'
import { matchClient } from '../lib/requests'
import { navigate } from '../router'
import type { Client } from '../types'

/** Nouveau client : formulaire par étapes, puis récapitulatif. Rien n'est créé avant « Enregistrer le client ». */

const STEPS = [
  { key: 'nom', label: 'Nom' },
  { key: 'contact', label: 'Contact' },
  { key: 'adresse', label: 'Adresse' },
  { key: 'notes', label: 'Notes' },
  { key: 'resume', label: 'Récapitulatif' },
] as const
const LAST = STEPS.length - 1
const stepOf = (key: (typeof STEPS)[number]['key']) => STEPS.findIndex((s) => s.key === key)

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function NewClient() {
  const [c, setC] = useState<Client>(blankClient)
  const [step, setStep] = useState(0)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [twin, setTwin] = useState<Client | null>(null)
  const phone = useDebounced(c.phone.trim(), 400)
  const email = useDebounced(c.email.trim(), 400)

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

  const set = (patch: Partial<Client>) => {
    setC((x) => ({ ...x, ...patch }))
    setErr('')
  }

  function blocker(i: number): string {
    const key = STEPS[i]?.key
    if (key === 'nom' && !c.name.trim()) return 'Indiquez le nom du client.'
    if (key === 'contact' && c.email.trim() && !EMAIL.test(c.email.trim())) return 'E-mail invalide.'
    return ''
  }

  function go(next: number) {
    if (next > step)
      for (let i = step; i < next; i++) {
        const b = blocker(i)
        if (b) {
          setStep(i)
          setErr(b)
          return
        }
      }
    setErr('')
    setStep(Math.max(0, Math.min(LAST, next)))
    window.scrollTo({ top: 0 })
  }

  async function create(): Promise<Client> {
    for (let i = 0; i < LAST; i++) {
      const b = blocker(i)
      if (b) throw new Error(b)
    }
    return data.createClient({
      name: c.name.trim(),
      phone: c.phone.trim(),
      email: c.email.trim(),
      address: c.address.trim(),
      zip: c.zip.trim(),
      city: c.city.trim(),
      country: c.country,
      notes: c.notes,
    })
  }

  async function save() {
    if (busy) return
    for (let i = 0; i < LAST; i++) {
      const b = blocker(i)
      if (b) {
        setStep(i)
        return setErr(b)
      }
    }
    setBusy(true)
    setErr('')
    try {
      const created = await create()
      navigate(`/clients/${created.id}`)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Création impossible')
      setBusy(false)
    }
  }

  const current = STEPS[step] ?? STEPS[0]
  const dirty = !!(c.name.trim() || c.phone.trim() || c.email.trim() || c.address.trim() || c.zip.trim() || c.city.trim() || c.notes.trim())

  return (
    <>
      <Header
        title="Nouveau client"
        subtitle={`Étape ${step + 1} sur ${STEPS.length} · ${current.label}`}
        left={
          <GuardedBack
            href="#/clients"
            dirty={dirty}
            title="Enregistrer le client ?"
            message="Le client n’est pas encore enregistré."
            saveLabel="Enregistrer le client"
            onSave={async () => void (await create())}
            onDiscard={async () => undefined}
          />
        }
      />
      <StepProgress steps={STEPS} step={step} onGo={go} />

      <main className="mx-auto max-w-3xl space-y-3 p-3 pb-36">
        <h2 className="px-1 pt-1 font-titre text-2xl text-vert">{current.label}</h2>

        {current.key === 'nom' && (
          <Card>
            <Field
              label="Nom du client"
              value={c.name}
              placeholder="ex. Mme Laura Martin, Entreprise SA…"
              autoComplete="off"
              autoFocus
              onChange={(e) => set({ name: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && go(step + 1)}
            />
          </Card>
        )}

        {current.key === 'contact' && (
          <>
            <Card>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Téléphone" type="tel" value={c.phone} placeholder="079 123 45 67" onChange={(e) => set({ phone: e.target.value })} />
                <Field label="E-mail" type="email" value={c.email} placeholder="nom@exemple.ch" onChange={(e) => set({ email: e.target.value })} />
              </div>
              <p className="mt-2 text-xs text-encre/50">Facultatif : sert à envoyer devis et factures.</p>
            </Card>
            {twin && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
                <span className="min-w-0 flex-1">
                  Déjà enregistré : <strong>{twin.name || 'Sans nom'}</strong> ({[twin.phone, twin.email].filter(Boolean).join(' · ')})
                </span>
                <Button variant="secondary" onClick={() => navigate(`/clients/${twin.id}`)}>
                  Ouvrir sa fiche
                </Button>
              </div>
            )}
          </>
        )}

        {current.key === 'adresse' && (
          <Card>
            <AddressFields value={c} onChange={(a) => set(a)} />
            <p className="mt-2 text-xs text-encre/50">Adresse de facturation (facultative) : elle remplit la case « Payable par » du bulletin QR.</p>
          </Card>
        )}

        {current.key === 'notes' && (
          <Card>
            <TextArea label="Notes internes" rows={4} value={c.notes} placeholder="Non visibles par le client" onChange={(e) => set({ notes: e.target.value })} />
          </Card>
        )}

        {current.key === 'resume' && (
          <>
            <StepPart title="Client" onEdit={() => go(stepOf('nom'))}>
              <ClientCard name={c.name.trim() || 'Sans nom'} lines={[]} phone={c.phone.trim()} email={c.email.trim()} />
              {!c.phone.trim() && !c.email.trim() && (
                <p className="mt-2 text-sm">
                  <Missing>Ni téléphone ni e-mail</Missing>{' '}
                  <button type="button" className="font-semibold text-vert underline" onClick={() => go(stepOf('contact'))}>
                    Ajouter
                  </button>
                </p>
              )}
            </StepPart>
            <StepPart title="Adresse" onEdit={() => go(stepOf('adresse'))}>
              {addressLines(c).length ? <p>{addressLines(c).join(', ')}</p> : <Missing>Aucune adresse</Missing>}
            </StepPart>
            <StepPart title="Notes" onEdit={() => go(stepOf('notes'))}>
              {c.notes.trim() ? <p className="whitespace-pre-line">{c.notes.trim()}</p> : <Missing>Aucune note</Missing>}
            </StepPart>
          </>
        )}
      </main>

      <div className="bottom-safe fixed inset-x-0 z-30 px-3">
        <div className="mx-auto max-w-3xl space-y-2">
          {err && (
            <p role="alert" className="rounded-2xl bg-red-100 p-3 text-sm text-red-800 shadow-lg">
              {err}
            </p>
          )}
          <div className="flex gap-2">
            {step > 0 && (
              <Button variant="secondary" className="shadow-lg" onClick={() => go(step - 1)}>
                Retour
              </Button>
            )}
            {step < LAST ? (
              <Button className="flex-1 shadow-lg" onClick={() => go(step + 1)}>
                {step === LAST - 1 ? 'Voir le récapitulatif' : 'Continuer'} <Icon name="chevron" size={18} />
              </Button>
            ) : (
              <Button className="flex-1 shadow-lg" disabled={busy} onClick={() => void save()}>
                <Icon name="check" size={20} /> {busy ? 'Enregistrement…' : 'Enregistrer le client'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
