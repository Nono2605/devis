import { InventoryEditor, InventoryList } from '../components/InventoryEditor'
import { PasteMessage } from '../components/PasteMessage'
import { applyToQuote, foundSummary, type ParsedMessage } from '../lib/clientMessage'
import { filledItems } from '../lib/inventory'
import { GuardedBack } from '../components/LeaveGuard'
import { restoreContent, sameContent } from '../lib/dirty'
import { labourLine } from '../lib/lines'
import { formatAddress, hasAddress } from '../lib/address'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ClientPicker } from '../components/ClientPicker'
import { BackLink, Header } from '../components/Header'
import { RequestOverview } from '../components/RequestOverview'
import { Icon } from '../components/Icons'
import { LinesEditor } from '../components/LinesEditor'
import { NumberInput } from '../components/NumberInput'
import { EditableSection, InfoLine, PlaceFields, placeText, TotalsList } from '../components/QuoteFields'
import { ErrorBox } from '../components/QuoteCard'
import { Button, Card, Field, TextArea, Toggle } from '../components/ui'
import { data } from '../data'
import { blankQuote } from '../data/defaults'
import { useSettings } from '../data/hooks'
import { formatCHF, formatDate } from '../lib/format'
import { formatMinutes } from '../lib/hours'
import { uid } from '../lib/id'
import { DEFAULT_START, endTime, quoteDuration } from '../lib/planning'
import { computeTotals } from '../lib/totals'
import { downloadBlob, generateQuotePdf } from '../pdf/generate'
import { backTarget, navigate } from '../router'
import { completeClient, housingFromForm, matchClient, prefillQuote, requestClientInfo } from '../lib/requests'
import type { Client, Place, Quote, QuoteRequest, Settings } from '../types'

/**
 * Nouveau devis : formulaire par étapes, puis récapitulatif avant de valider.
 * Rien n'est créé en base avant la validation (pas de numéro gaspillé) ; la saisie en cours est gardée
 * sur l'appareil et reprise si on quitte l'écran.
 */

const STEPS = [
  { key: 'client', label: 'Client' },
  { key: 'depart', label: 'Adresse de départ' },
  { key: 'arrivee', label: 'Adresse d’arrivée' },
  { key: 'date', label: 'Date et volume' },
  { key: 'inventaire', label: 'Inventaire (facultatif)' },
  { key: 'prestations', label: 'Prestations' },
  { key: 'conditions', label: 'Prix et conditions' },
  { key: 'resume', label: 'Récapitulatif' },
] as const
const LAST = STEPS.length - 1
type StepKey = (typeof STEPS)[number]['key']
const stepOf = (key: StepKey) => STEPS.findIndex((s) => s.key === key)
/** Étapes d'avant le découpage du déménagement (brouillon gardé sur l'appareil) */
const OLD_STEPS: StepKey[] = ['client', 'depart', 'prestations', 'conditions', 'resume']

const STORAGE_KEY = 'ginier.v2.quoteWizard'

interface Draft {
  quote: Quote
  client: Client | null
  step: number
  /** Nom de l'étape (absent dans un ancien brouillon : step suivait alors OLD_STEPS) */
  stepKey?: StepKey
  /** Demande du site à l'origine du devis */
  requestId?: string
  /** Devis déjà enregistré dans la base (créé depuis une demande) : enregistré au fur et à mesure */
  saved?: boolean
}

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const d = JSON.parse(raw) as Draft
    if (!d || typeof d !== 'object' || !d.quote || !Array.isArray(d.quote.lines)) return null
    const key = d.stepKey ?? OLD_STEPS[d.step] ?? 'client'
    return { ...d, quote: { ...d.quote, inventory: Array.isArray(d.quote.inventory) ? d.quote.inventory : [] }, step: Math.max(0, stepOf(key)), stepKey: key }
  } catch {
    return null
  }
}

const clearDraft = () => localStorage.removeItem(STORAGE_KEY)

/** Lignes remplies (une ligne vide n'est pas gardée) */
const filledLines = (q: Quote) => q.lines.filter((l) => l.description.trim() || l.unitPrice)

/** Client de la demande : celui qui a le même téléphone ou e-mail, sinon une nouvelle fiche. */
async function requestClient(r: QuoteRequest): Promise<Client> {
  const candidates = [
    ...(r.phone.replace(/\D/g, '').length >= 6 ? await data.listClients(r.phone) : []),
    ...(r.email ? await data.listClients(r.email) : []),
  ]
  const fromRequest = requestClientInfo(r)
  const found = matchClient(candidates, r)
  if (!found) return data.createClient(fromRequest)
  // client déjà connu : on complète ce qui manque sur sa fiche, sans rien écraser
  const completed = completeClient(found, fromRequest)
  if (completed !== found) await data.updateClient(completed)
  return completed
}

/** Contenu saisi dans l'assistant, appliqué au devis enregistré */
function withContent(target: Quote, q: Quote, clientId: string | null, fromRequest: boolean): Quote {
  return {
    ...target,
    clientId,
    origin: q.origin,
    destination: q.destination,
    moveDate: q.moveDate,
    moveTime: q.moveTime,
    volume: q.volume,
    notes: q.notes,
    lines: filledLines(q),
    inventory: filledItems(q.inventory),
    discount: q.discount,
    vatRate: q.vatRate,
    validUntil: q.validUntil,
    source: fromRequest ? 'site' : target.source,
  }
}

/**
 * Devis depuis une demande : enregistré tout de suite en brouillon et lié à la demande
 * (supprimé seulement par « Abandonner »). Rouvert ensuite depuis la demande pour continuer.
 */
// une seule création à la fois par demande (l'écran peut se charger plusieurs fois de suite)
const pendingDrafts = new Map<string, Promise<Draft | 'opened'>>()

function requestDraft(requestId: string, settings: Settings, local: Draft | null): Promise<Draft | 'opened'> {
  const running = pendingDrafts.get(requestId)
  if (running) return running
  const p = loadRequestDraft(requestId, settings, local).finally(() => pendingDrafts.delete(requestId))
  pendingDrafts.set(requestId, p)
  return p
}

async function loadRequestDraft(requestId: string, settings: Settings, local: Draft | null): Promise<Draft | 'opened'> {
  const request = await data.getRequest(requestId)
  if (!request) throw new Error('Demande introuvable')
  if (request.quoteId) {
    const existing = await data.getQuote(request.quoteId)
    // devis annulé : on en refait un nouveau (l'ancien reste dans la liste des devis)
    if (existing && existing.status !== 'brouillon' && existing.status !== 'annule') {
      navigate(`/devis/${existing.id}`)
      return 'opened'
    }
    if (existing && existing.status === 'brouillon') {
      const client = existing.clientId ? await data.getClient(existing.clientId) : null
      const step = local?.requestId === requestId && local.quote.id === existing.id ? local.step : 1
      return { quote: existing, client, step, requestId, saved: true }
    }
  }
  const client = await requestClient(request)
  const filled = prefillQuote(newQuote(settings), request, settings.cartons)
  const created = await data.createQuote({ clientId: client.id })
  const quote = withContent(created, filled, client.id, true)
  await data.saveQuote(quote)
  await data.setRequestStatus(requestId, 'devis', created.id)
  return { quote, client, step: 1, requestId, saved: true }
}

/** Nouveau devis : commence par une ligne « Main d’œuvre » (en heures) */
function newQuote(settings: Settings): Quote {
  return { ...blankQuote(uid(), '', settings), lines: [labourLine(settings.catalog)] }
}

export default function NewQuote({ clientId, requestId = null }: { clientId: string | null; requestId?: string | null }) {
  const { settings, loading } = useSettings()
  const [start, setStart] = useState<{ draft: Draft; resumed: boolean } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (loading || start) return
    let active = true
    ;(async () => {
      try {
        const saved = readDraft()
        if (requestId) {
          // devis depuis une demande : enregistré d'office (ou repris s'il existe déjà en brouillon)
          const draft = await requestDraft(requestId, settings, saved)
          if (draft !== 'opened' && active) setStart({ draft, resumed: draft.quote.id === saved?.quote.id })
          return
        }
        // une saisie en cours est reprise, sauf si on part d'une autre fiche client
        // (le brouillon d'une demande, déjà enregistré, se reprend depuis la demande)
        if (saved && !saved.saved && (!clientId || saved.client?.id === clientId)) {
          if (active) setStart({ draft: saved, resumed: saved.step > 0 || !!saved.client })
          return
        }
        const client = clientId ? await data.getClient(clientId) : null
        if (active) setStart({ draft: { quote: newQuote(settings), client, step: client ? 1 : 0 }, resumed: false })
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Chargement impossible')
      }
    })()
    return () => {
      active = false
    }
  }, [loading, settings, clientId, requestId, start])

  if (error)
    return (
      <>
        <Header title="Nouveau devis" left={<BackLink href={backTarget()} />} />
        <main className="mx-auto max-w-3xl p-3">
          <ErrorBox message={error} />
        </main>
      </>
    )
  if (!start) return <Header title="Nouveau devis" left={<BackLink href={backTarget()} />} />
  return (
    <Wizard
      initial={start.draft}
      resumed={start.resumed}
      settings={settings}
      onRestart={() => {
        clearDraft()
        setStart(null)
      }}
    />
  )
}

function Wizard({ initial, resumed, settings, onRestart }: { initial: Draft; resumed: boolean; settings: Settings; onRestart: () => void }) {
  const [quote, setQuote] = useState<Quote>(initial.quote)
  const [client, setClient] = useState<Client | null>(initial.client)
  const [step, setStep] = useState(initial.step)
  const [showResumed, setShowResumed] = useState(resumed)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState('')
  const requestId = initial.requestId
  const stored = !!initial.saved
  const saveTimer = useRef<number | undefined>(undefined)
  const [request, setRequest] = useState<QuoteRequest | null>(null)
  const clientTimer = useRef<number | undefined>(undefined)
  const top = useRef<HTMLDivElement>(null)

  // garde la saisie sur l'appareil (reprise si on quitte l'écran)
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ quote, client, step, stepKey: STEPS[step]?.key, requestId, saved: stored } satisfies Draft))
  }, [quote, client, step, requestId, stored])

  // devis déjà dans la base (créé depuis une demande) : enregistré au fur et à mesure
  const firstSave = useRef(true)
  useEffect(() => {
    if (!stored) return
    if (firstSave.current) {
      firstSave.current = false
      return
    }
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      data.saveQuote(withContent(quote, quote, client?.id ?? null, !!requestId)).catch((e: unknown) => {
        setProblem(e instanceof Error ? e.message : 'Enregistrement du brouillon impossible')
      })
    }, 800)
  }, [stored, quote, client, requestId])
  useEffect(() => () => window.clearTimeout(saveTimer.current), [])

  useEffect(() => {
    if (!requestId) return
    let active = true
    data
      .getRequest(requestId)
      .then((r) => active && setRequest(r))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [requestId])

  useEffect(() => () => window.clearTimeout(clientTimer.current), [])

  const totals = computeTotals(quote.lines, quote.discount, quote.vatRate)
  const duration = quoteDuration(quote.lines)
  const set = <K extends keyof Quote>(key: K, value: Quote[K]) => setQuote((q) => ({ ...q, [key]: value }))
  const setPlace = (key: 'origin' | 'destination', patch: Partial<Place>) => setQuote((q) => ({ ...q, [key]: { ...q[key], ...patch } }))

  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasted, setPasted] = useState<string[]>([])

  /** Message du client lu : client retrouvé (même téléphone ou e-mail) ou créé, puis devis complété */
  async function applyMessage(p: ParsedMessage) {
    setProblem('')
    let filled = foundSummary(p).map((r) => r.label.replace(/ \(\d+\)$/, '').toLowerCase())
    if (!client && (p.name || p.phone || p.email)) {
      filled = filled.filter((f) => !['nom', 'téléphone', 'e-mail'].includes(f))
      try {
        const candidates = [
          ...(p.phone.replace(/\D/g, '').length >= 6 ? await data.listClients(p.phone) : []),
          ...(p.email ? await data.listClients(p.email) : []),
        ]
        const info = {
          name: p.name || p.phone || p.email,
          phone: p.phone,
          email: p.email,
          address: p.origin?.address ?? '',
          zip: p.origin?.zip ?? '',
          city: p.origin?.city ?? '',
          country: 'CH',
        }
        const found = matchClient(candidates, p)
        if (found) {
          const completed = completeClient(found, info)
          if (completed !== found) await data.updateClient(completed)
          setClient(completed)
          filled.unshift(`client déjà connu (${completed.name})`)
        } else {
          setClient(await data.createClient(info))
          filled.unshift('nouveau client')
        }
      } catch (e) {
        setProblem(e instanceof Error ? e.message : 'Client non créé : choisissez-le à la main.')
      }
    }
    setQuote((q) => applyToQuote(q, p))
    setPasted(filled)
  }

  function editClient(c: Client) {
    setClient(c)
    window.clearTimeout(clientTimer.current)
    clientTimer.current = window.setTimeout(() => void data.updateClient(c).catch(() => undefined), 700)
  }

  /** Ce qui empêche de passer à l'étape suivante */
  function blocker(i: number): string {
    if (STEPS[i]?.key === 'client' && !client) return 'Choisissez ou créez le client.'
    if (STEPS[i]?.key === 'prestations' && (filledLines(quote).length === 0 || totals.total <= 0))
      return 'Ajoutez au moins une prestation avec un prix.'
    return ''
  }

  function go(next: number) {
    if (next > step) {
      for (let i = step; i < next; i++) {
        const b = blocker(i)
        if (b) {
          setStep(i)
          setProblem(b)
          return
        }
      }
    }
    setProblem('')
    setStep(Math.max(0, Math.min(LAST, next)))
    top.current?.scrollIntoView({ block: 'start' })
    window.scrollTo({ top: 0 })
  }

  async function onPreview() {
    setBusy('Aperçu…')
    try {
      const blob = await generateQuotePdf({ ...quote, number: 'Aperçu', lines: filledLines(quote) }, client, settings)
      downloadBlob(blob, 'Devis-apercu.pdf')
    } catch {
      setProblem('Impossible de générer l’aperçu PDF.')
    } finally {
      setBusy('')
    }
  }

  /** Crée le devis (numéro attribué maintenant), puis l'ouvre ou ouvre l'envoi */
  async function finish(send: boolean) {
    if (busy) return
    for (let i = 0; i < LAST; i++) {
      const b = blocker(i)
      if (b) return go(i)
    }
    setBusy(send ? 'Validation…' : 'Enregistrement…')
    setProblem('')
    try {
      window.clearTimeout(clientTimer.current)
      if (client) await data.updateClient(client)
      window.clearTimeout(saveTimer.current)
      const created = stored ? quote : await data.createQuote({ clientId: client?.id ?? null })
      await data.saveQuote(withContent(created, quote, client?.id ?? null, !!requestId))
      // la demande passe à « devis créé » ; un échec ici ne doit pas bloquer le devis, déjà créé
      if (requestId) await data.setRequestStatus(requestId, 'devis', created.id).catch(() => undefined)
      clearDraft()
      navigate(send ? `/devis/${created.id}/envoyer` : `/devis/${created.id}`)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Création du devis impossible')
      setBusy('')
    }
  }

  async function abandon() {
    if (stored) {
      if (!confirm('Abandonner ce devis ? Le brouillon sera supprimé et la demande redeviendra « Nouvelle ».')) return
      window.clearTimeout(saveTimer.current)
      setBusy('Suppression…')
      try {
        await data.deleteQuote(quote.id)
        if (requestId) await data.setRequestStatus(requestId, 'nouvelle', null).catch(() => undefined)
      } catch (e) {
        setProblem(e instanceof Error ? e.message : 'Suppression impossible')
        setBusy('')
        return
      }
    } else if (!confirm('Abandonner ce devis ? La saisie sera perdue.')) return
    clearDraft()
    navigate(requestId ? `/demandes/${requestId}` : backTarget().replace(/^#/, '') || '/devis')
  }

  const current = STEPS[step] ?? STEPS[0]
  // la flèche quitte l'assistant et propose d'enregistrer le brouillon ; « Retour » en bas revient à l'étape précédente
  const from = backTarget()
  const exitHref = requestId ? `#/demandes/${requestId}` : from && !from.startsWith('#/devis/nouveau') ? from : '#/devis'
  // saisie à garder ? brouillon déjà enregistré : modifié depuis l'ouverture ; sinon : quelque chose a été saisi
  const startContent = useRef(stored ? initial.quote : newQuote(settings))
  const dirty = stored
    ? !sameContent(quote, startContent.current)
    : (client?.id ?? null) !== (initial.client?.id ?? null) || !sameContent(quote, startContent.current)

  /** « Enregistrer » : le brouillon est créé (ou mis à jour) dans la base, sans passer par les autres étapes */
  async function saveDraftNow() {
    window.clearTimeout(saveTimer.current)
    window.clearTimeout(clientTimer.current)
    if (client) await data.updateClient(client)
    const target = stored ? quote : await data.createQuote({ clientId: client?.id ?? null })
    await data.saveQuote(withContent(target, quote, client?.id ?? null, !!requestId))
    clearDraft()
  }

  /** « Ne pas enregistrer » : brouillon d'une demande remis comme à l'ouverture ; sinon la saisie est oubliée */
  async function discardChanges() {
    window.clearTimeout(saveTimer.current)
    if (stored) await data.saveQuote(restoreContent(quote, startContent.current))
    clearDraft()
  }

  const back = (
    <GuardedBack
      href={exitHref}
      dirty={dirty}
      title="Enregistrer le brouillon ?"
      message={
        stored
          ? `Le brouillon ${quote.number} a été modifié.`
          : 'Le devis sera enregistré en brouillon dans la liste des devis : vous le compléterez plus tard.'
      }
      saveLabel="Enregistrer le brouillon"
      onSave={saveDraftNow}
      onDiscard={discardChanges}
    />
  )

  return (
    <>
      <Header
        title="Nouveau devis"
        subtitle={`Étape ${step + 1} sur ${STEPS.length} · ${current.label}`}
        left={back}
        right={
          <button type="button" onClick={() => void abandon()} className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-creme/80 hover:bg-vert-2">
            Abandonner
          </button>
        }
      />

      {/* Progression : chaque étape déjà vue se rouvre d'un toucher */}
      <nav aria-label="Étapes" className="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-20 border-b border-vert/10 bg-creme-2/95 backdrop-blur">
        <ol className="mx-auto flex max-w-3xl gap-1 px-3 py-2">
          {STEPS.map((s, i) => (
            <li key={s.key} className="flex-1">
              <button
                type="button"
                onClick={() => go(i)}
                aria-current={i === step ? 'step' : undefined}
                aria-label={`${i + 1}. ${s.label}`}
                className="flex w-full flex-col items-center gap-1 py-1"
              >
                <span className={`h-1.5 w-full rounded-full ${i < step ? 'bg-vert' : i === step ? 'bg-terre' : 'bg-vert/15'}`} />
                <span className={`hidden text-[11px] sm:block ${i === step ? 'font-bold text-vert' : 'text-encre/50'}`}>{s.label}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <main ref={top} className="mx-auto max-w-3xl space-y-3 p-3 pb-36">
        {showResumed && (
          <div className="flex items-center gap-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
            <span className="flex-1">Saisie en cours reprise là où vous l’aviez laissée.</span>
            <button type="button" className="min-h-11 shrink-0 rounded-xl px-3 font-semibold text-vert hover:bg-white" onClick={onRestart}>
              Recommencer
            </button>
            <button type="button" aria-label="Fermer" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-white" onClick={() => setShowResumed(false)}>
              <Icon name="close" size={18} />
            </button>
          </div>
        )}

        {stored && (
          <p className="rounded-2xl bg-vert/5 px-3 py-2 text-sm text-encre/70 ring-1 ring-vert/15">
            Brouillon {quote.number} enregistré au fur et à mesure et lié à la demande : vous pouvez le reprendre depuis la demande ou
            la liste des devis. « Abandonner » le supprime.
          </p>
        )}

        <h2 className="px-1 pt-1 font-titre text-2xl text-vert">{current.label}</h2>

        {request && (
          <details className="group rounded-2xl bg-terre/5 ring-1 ring-terre/20">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-2 font-semibold text-terre">
              <Icon name="inbox" size={20} />
              <span className="flex-1">Demande du client</span>
              <Icon name="chevron" size={18} className="transition group-open:rotate-90" />
            </summary>
            <div className="border-t border-terre/15 px-4 pb-4 pt-3">
              <RequestOverview request={request} />
              <p className="mt-3 text-xs text-encre/50">Pour vous seulement : rien de ceci n’apparaît sur le devis du client.</p>
            </div>
          </details>
        )}

        {current.key === 'client' && (
          <button
            type="button"
            onClick={() => setPasteOpen(true)}
            className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-vert/15 hover:bg-creme"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-vert/10 text-vert">
              <Icon name="message" size={22} />
            </span>
            <span className="flex-1">
              <span className="block font-semibold text-vert">Coller un message du client</span>
              <span className="block text-sm text-encre/60">WhatsApp, SMS, e-mail ou capture d’écran : remplit le devis</span>
            </span>
            <Icon name="chevron" size={18} className="text-encre/40" />
          </button>
        )}

        {pasted.length > 0 && (
          <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-950 ring-1 ring-emerald-200" role="status">
            <Icon name="check" size={20} className="mt-0.5 shrink-0" />
            <span className="flex-1">
              Rempli depuis le message : {pasted.join(', ')}. Vérifiez chaque étape avec « Continuer ».
            </span>
            <button type="button" aria-label="Fermer" className="-m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-white" onClick={() => setPasted([])}>
              <Icon name="close" size={18} />
            </button>
          </div>
        )}

        {current.key === 'client' && (
          <Card>
            <p className="mb-3 text-sm text-encre/60">Recherchez un client existant (nom, téléphone, e-mail) ou créez-le.</p>
            <ClientPicker client={client} onSelect={setClient} onEdit={editClient} />
          </Card>
        )}

        {current.key === 'depart' && (
          <Card>
            <PlaceFields place={quote.origin} onChange={(p) => setPlace('origin', p)} />
          </Card>
        )}

        {current.key === 'arrivee' && (
          <Card>
            <PlaceFields place={quote.destination} onChange={(p) => setPlace('destination', p)} />
          </Card>
        )}

        {current.key === 'date' && (
          <>
            <Card>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Date du déménagement" type="date" value={quote.moveDate} onChange={(e) => set('moveDate', e.target.value)} />
                <div>
                  <Field label="Heure de début" type="time" value={quote.moveTime} onChange={(e) => set('moveTime', e.target.value)} />
                  <p className="mt-1 text-xs text-encre/50">Facultatif : sans heure, le planning compte {DEFAULT_START}. La durée viendra des prestations.</p>
                </div>
                <div>
                  <Field label="Volume estimé (m³)" value={quote.volume} placeholder="ex. 25 m³" onChange={(e) => set('volume', e.target.value)} />
                  {request && housingFromForm(request.data) && (
                    <p className="mt-1 text-xs text-encre/60">Le client indique : {housingFromForm(request.data)}</p>
                  )}
                </div>
              </div>
            </Card>
          </>
        )}

        {current.key === 'inventaire' && (
          <Card>
            <InventoryEditor items={quote.inventory} onChange={(items) => set('inventory', items)} />
          </Card>
        )}

        {current.key === 'prestations' && (
          <>
            <Card>
            <LinesEditor lines={quote.lines} catalog={settings.catalog} cartons={settings.cartons} onChange={(lines) => set('lines', lines)} />
            <div className="mt-3 flex justify-between border-t border-vert/10 pt-2 font-bold text-vert">
              <span>Sous-total</span>
              <span className="tabular-nums">{formatCHF(totals.subtotal)}</span>
            </div>
            {duration && (
              <p className="mt-1 text-sm text-encre/60">
                Durée prévue : {formatMinutes(duration)}
                {quote.moveTime ? ` (de ${quote.moveTime} à ${endTime(quote.moveTime, duration)})` : ''}
              </p>
            )}
            <p className="mt-2 text-xs text-encre/50">L’unité « h » sert à calculer la durée du déménagement dans le planning.</p>
            </Card>
          </>
        )}

        {current.key === 'conditions' && (
          <Card>
            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">Rabais (CHF)</span>
                <NumberInput money value={quote.discount} onChange={(n) => set('discount', n)} className="max-w-36" />
              </label>
              <Toggle
                label={`TVA ${quote.vatRate ?? settings.vat.rate} %`}
                checked={quote.vatRate !== null}
                onChange={(v) => set('vatRate', v ? settings.vat.rate : null)}
              />
              <TotalsList quote={quote} />
              <Field label="Valable jusqu’au" type="date" value={quote.validUntil} onChange={(e) => set('validUntil', e.target.value)} />
              <TextArea
                label="Remarques (visibles sur le PDF)"
                value={quote.notes}
                onChange={(e) => set('notes', e.target.value)}
                placeholder="Accès, objets fragiles, démontage…"
                rows={4}
              />
            </div>
          </Card>
        )}

        {current.key === 'resume' && <Summary quote={quote} client={client} goTo={go} onPreview={() => void onPreview()} busy={!!busy} />}
        <PasteMessage open={pasteOpen} onClose={() => setPasteOpen(false)} onApply={(p) => void applyMessage(p)} />
      </main>

      {/* Barre d'actions, toujours visible */}
      <div className="bottom-safe fixed inset-x-0 z-30 px-3">
        <div className="mx-auto max-w-3xl space-y-2">
          {problem && (
            <p role="alert" className="rounded-2xl bg-red-100 p-3 text-sm text-red-800 shadow-lg">
              {problem}
            </p>
          )}
          {step < LAST ? (
            <div className="flex gap-2">
              {step > 0 && (
                <Button variant="secondary" className="shadow-lg" onClick={() => go(step - 1)}>
                  Retour
                </Button>
              )}
              <Button className="flex-1 shadow-lg" onClick={() => go(step + 1)}>
                {step === LAST - 1 ? 'Voir le récapitulatif' : 'Continuer'} <Icon name="chevron" size={18} />
              </Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button variant="secondary" className="shadow-lg" disabled={!!busy} onClick={() => void finish(false)}>
                Brouillon
              </Button>
              <Button className="flex-1 shadow-lg" disabled={!!busy} onClick={() => void finish(true)}>
                <Icon name="check" size={20} /> {busy || 'Valider et envoyer'}
              </Button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function Summary({
  quote,
  client,
  goTo,
  onPreview,
  busy,
}: {
  quote: Quote
  client: Client | null
  goTo: (step: number) => void
  onPreview: () => void
  busy: boolean
}) {
  const lines = filledLines(quote)
  const duration = quoteDuration(lines)
  const start = quote.moveTime || DEFAULT_START
  const warnings = [
    !quote.moveDate && 'Date du déménagement non indiquée.',
    !hasAddress(quote.origin) && 'Adresse de départ non indiquée.',
    !hasAddress(quote.destination) && 'Adresse d’arrivée non indiquée.',
    client && !client.phone.trim() && !client.email.trim() && 'Le client n’a ni téléphone ni e-mail : envoi par partage du PDF seulement.',
  ].filter((w): w is string => !!w)

  return (
    <>
      {warnings.length > 0 && (
        <ul className="space-y-1 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
          {warnings.map((w) => (
            <li key={w} className="flex gap-2">
              <span aria-hidden>⚠️</span> {w}
            </li>
          ))}
          <li className="pt-1 text-xs text-amber-900/80">Vous pouvez valider quand même et compléter plus tard.</li>
        </ul>
      )}

      <Section title="Client" onEdit={() => goTo(stepOf('client'))}>
        {client ? (
          <div className="space-y-0.5 text-sm">
            <p className="font-semibold">{client.name || 'Sans nom'}</p>
            {client.phone && <p>{client.phone}</p>}
            {client.email && <p>{client.email}</p>}
            {hasAddress(client) && <p className="text-encre/60">{formatAddress(client)}</p>}
          </div>
        ) : (
          <p className="text-sm text-encre/60">Aucun client.</p>
        )}
      </Section>

      <Section title="Adresse de départ" onEdit={() => goTo(stepOf('depart'))}>
        <p className="text-sm">{placeText(quote.origin) || '—'}</p>
      </Section>

      <Section title="Adresse d’arrivée" onEdit={() => goTo(stepOf('arrivee'))}>
        <p className="text-sm">{placeText(quote.destination) || '—'}</p>
      </Section>

      <Section title="Date et volume" onEdit={() => goTo(stepOf('date'))}>
        <dl className="space-y-1 text-sm">
          <InfoLine
            label="Date"
            value={quote.moveDate ? `${formatDate(quote.moveDate)} · ${duration ? `${start} – ${endTime(start, duration)}` : start}` : '—'}
          />
          <InfoLine label="Volume" value={quote.volume || '—'} />
        </dl>
      </Section>

      <Section title="Inventaire" onEdit={() => goTo(stepOf('inventaire'))}>
        <InventoryList items={quote.inventory} empty={<p className="text-sm text-encre/50">Aucun objet (facultatif).</p>} />
      </Section>

      <Section title="Prestations" onEdit={() => goTo(stepOf('prestations'))}>
        <ul className="divide-y divide-vert/10 text-sm">
          {lines.map((l) => (
            <li key={l.id} className="flex justify-between gap-3 py-1.5">
              <span className="min-w-0">
                <span className="block">{l.description || 'Sans description'}</span>
                <span className="text-xs text-encre/60">
                  {l.quantity} {l.unit} × {formatCHF(l.unitPrice)}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{formatCHF(l.quantity * l.unitPrice)}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Prix et conditions" onEdit={() => goTo(stepOf('conditions'))}>
        <TotalsList quote={{ ...quote, lines }} />
        <p className="mt-2 text-sm text-encre/70">Valable jusqu’au {formatDate(quote.validUntil) || '—'}</p>
        {quote.notes.trim() && <p className="mt-2 whitespace-pre-line rounded-xl bg-creme p-2 text-sm">{quote.notes.trim()}</p>}
      </Section>

      <Button variant="secondary" className="w-full" onClick={onPreview} disabled={busy}>
        📄 Aperçu du PDF
      </Button>
      <p className="px-1 text-xs text-encre/50">
        « Valider et envoyer » crée le devis (avec son numéro) et ouvre l’envoi au client : WhatsApp, e-mail ou partage du PDF. «
        Brouillon » le crée sans l’envoyer.
      </p>
    </>
  )
}

function Section({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) {
  return (
    <EditableSection title={title} editing={false} onEdit={onEdit}>
      {children}
    </EditableSection>
  )
}
