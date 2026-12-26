import { GuardedBack } from '../components/LeaveGuard'
import { restoreContent, sameContent } from '../lib/dirty'
import { formatAddress, hasAddress } from '../lib/address'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ClientPicker } from '../components/ClientPicker'
import { BackLink, Header } from '../components/Header'
import { LinesEditor } from '../components/LinesEditor'
import { NumberInput } from '../components/NumberInput'
import { InvoiceRow } from '../components/InvoiceBits'
import { ErrorBox } from '../components/QuoteCard'
import { SendSheet, type SendMode } from '../components/SendSheet'
import { Button, Card, Field, Sheet, StatusBadge, TextArea, Toggle } from '../components/ui'
import { data } from '../data'
import { emptyLine } from '../data/defaults'
import { useMemberNames, useQuoteExpenses, useQuoteInvoices, useQuoteRequest, useQuoteWorkEntries, useSettings } from '../data/hooks'
import { Icon } from '../components/Icons'
import { formatCHF, formatDate, formatDateTime, toISODate, shortDayLabel } from '../lib/format'
import { countReminders, lastContactFromEvents, needsReminder } from '../lib/reminders'
import { creditNoteDraft, draftFromQuote, finalizeSnapshot, invoicesBlockingReopen, quoteLockInvoice } from '../lib/invoices'
import { computeTotals } from '../lib/totals'
import { formatMinutes, sumMinutes, totalsByEmployee } from '../lib/hours'
import { DEFAULT_START, endTime, movesToIcs, quoteDuration, timeLabel } from '../lib/planning'
import { downloadBlob, generateQuotePdf, pdfFileName } from '../pdf/generate'
import { backTarget, navigate, type QuoteAction } from '../router'
import { CHANNEL_LABELS, type Channel, type Client, type NewQuoteEvent, type Place, type Quote, type QuoteEvent, type QuoteLine } from '../types'
import { EVENT_LABELS } from './eventLabels'
import { floorLabel, housingFromForm } from '../lib/requests'
import { CompactSection, EditToggle, Missing, PlaceFields, TotalsList } from '../components/QuoteFields'
import { box, Fact, Route, RouteCard, type RouteTag } from '../components/Overview'
import { TeamWhatsApp } from '../components/TeamWhatsApp'

type SaveState = 'saved' | 'pending' | 'saving' | 'error'

interface Loaded {
  quote: Quote
  client: Client | null
  events: QuoteEvent[]
}

const contactChip = 'flex min-h-11 items-center gap-2 rounded-xl border border-vert/25 px-3 text-sm font-semibold text-vert'
type EditPart = 'client' | 'move' | 'origin' | 'destination' | 'lines' | 'price' | 'notes'
const tile =
  'flex min-h-20 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-2 text-center ring-1 ring-vert/20 hover:bg-creme active:bg-creme'

const dayLabel = shortDayLabel
/** « 6 h », « × 20 », « forfait » */
function lineQty(l: QuoteLine): string {
  const unit = l.unit.trim()
  if (unit === 'forfait') return l.quantity === 1 ? 'forfait' : `${l.quantity} forfaits`
  if (!unit || unit === 'carton' || unit === 'pièce') return `× ${l.quantity}`
  return `${l.quantity} ${unit}`
}
/** Montant sans « CHF » (le total le porte) : « 1'080.00 » */
const formatAmount = (n: number) => formatCHF(n).replace(/^CHF\s*/, '')
const errorMessage = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

export default function QuoteEditor({ id, action }: { id: string; action?: QuoteAction }) {
  const [state, setState] = useState<Loaded | null | undefined>(undefined)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const quote = await data.getQuote(id)
        if (!quote) return active && setState(null)
        const [client, events] = await Promise.all([
          quote.clientId ? data.getClient(quote.clientId) : Promise.resolve(null),
          data.listEvents(quote.id),
        ])
        // un devis tout neuf n'a pas encore de ligne en base : on en propose une vide
        if (active) setState({ quote: quote.lines.length ? quote : { ...quote, lines: [emptyLine()] }, client, events })
      } catch (e) {
        if (active) setError(errorMessage(e, 'Chargement impossible'))
      }
    })()
    return () => {
      active = false
    }
  }, [id])

  if (error)
    return (
      <>
        <Header title="Devis" left={<BackButton />} />
        <main className="mx-auto max-w-3xl p-3">
          <ErrorBox message={error} onRetry={() => window.location.reload()} />
        </main>
      </>
    )
  if (state === undefined) return <Header title="Chargement…" left={<BackButton />} />
  if (state === null)
    return (
      <>
        <Header title="Devis introuvable" left={<BackButton />} />
        <main className="mx-auto max-w-3xl p-4">
          <p className="mb-4">Ce devis n’existe pas ou a été supprimé.</p>
          <Button onClick={() => navigate('/devis')}>Retour à la liste</Button>
        </main>
      </>
    )
  return <Editor initial={state} action={action} />
}

function BackButton() {
  return <BackLink href={backTarget()} />
}

function Editor({ initial, action }: { initial: Loaded; action?: QuoteAction }) {
  const { settings } = useSettings()
  const [quote, setQuote] = useState<Quote>(initial.quote)
  const [client, setClient] = useState<Client | null>(initial.client)
  const [events, setEvents] = useState<QuoteEvent[]>(initial.events)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [actionError, setActionError] = useState('')
  const [tab, setTab] = useState<'devis' | 'historique'>('devis')
  const [planningOpen, setPlanningOpen] = useState(false)
  /** Partie du devis ouverte en modification (une à la fois) */
  const [editing, setEditing] = useState<EditPart | null>(null)
  const [sendMode, setSendMode] = useState<SendMode | null>(() => {
    const canRemind = initial.quote.status === 'envoye' || initial.quote.status === 'relance'
    if (action === 'relancer') return canRemind ? 'reminder' : null
    // « envoyer » : juste après le formulaire de création (devis validé)
    if (action === 'envoyer') return initial.quote.status === 'brouillon' ? 'send' : null
    return null
  })

  // l'adresse redevient celle du devis : recharger la page ne rouvre pas l'envoi
  useEffect(() => {
    if (action) history.replaceState(null, '', `#/devis/${encodeURIComponent(initial.quote.id)}`)
  }, [action, initial.quote.id])
  const [pdfBusy, setPdfBusy] = useState(false)
  const { data: invoices, reload: reloadInvoices } = useQuoteInvoices(initial.quote.id)
  const { data: siteRequest } = useQuoteRequest(initial.quote.id)
  const [reopening, setReopening] = useState(false)
  const { data: expenses } = useQuoteExpenses(initial.quote.id)
  const { data: work } = useQuoteWorkEntries(initial.quote.id)
  /** Facture payée : le devis ne se modifie plus (règle aussi appliquée par la base) */
  const lock = quoteLockInvoice(invoices, initial.quote.id)
  const locked = useRef(false)
  locked.current = !!lock

  const latest = useRef(quote)
  /** Devis à l'ouverture : « Ne pas enregistrer » y revient */
  const original = useRef(initial.quote)
  const timer = useRef<number | undefined>(undefined)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const editedLogged = useRef(false)
  const clientLatest = useRef(client)
  const clientTimer = useRef<number | undefined>(undefined)

  /** Enregistre l'état courant ; les sauvegardes passent l'une après l'autre. */
  const persist = useCallback((): Promise<void> => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setSaveState('saving')
    const run = queue.current.then(async () => {
      try {
        await data.saveQuote(latest.current)
        if (timer.current === undefined) setSaveState('saved')
      } catch {
        setSaveState('error')
        throw new Error('save')
      }
    })
    queue.current = run.catch(() => undefined)
    return run
  }, [])

  const logEvent = useCallback(async (event: NewQuoteEvent) => {
    try {
      const saved = await data.addEvent(latest.current.id, event)
      setEvents((es) => [...es, saved])
    } catch (e) {
      setActionError(`Action non enregistrée dans l’historique : ${errorMessage(e, 'erreur')}`)
    }
  }, [])

  /** Applique une modification et programme l'enregistrement (anti-rebond). */
  const change = useCallback(
    (updater: (q: Quote) => Quote, immediate = false) => {
      if (locked.current) return
      const next = updater(latest.current)
      latest.current = next
      setQuote(next)
      if (!immediate && next.status !== 'brouillon' && !editedLogged.current) {
        editedLogged.current = true
        void logEvent({ type: 'edited' })
      }
      setSaveState('pending')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void persist().catch(() => undefined), immediate ? 0 : 700)
    },
    [persist, logEvent],
  )

  // Enregistre ce qui reste en attente en quittant l'écran
  useEffect(() => {
    const flush = () => {
      if (timer.current !== undefined) void persist().catch(() => undefined)
      if (clientTimer.current !== undefined && clientLatest.current) {
        window.clearTimeout(clientTimer.current)
        clientTimer.current = undefined
        void data.updateClient(clientLatest.current)
      }
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [persist])

  const totals = computeTotals(quote.lines, quote.discount, quote.vatRate)
  /** Durée prévue d'après les lignes en heures (planning et calendrier) */
  const duration = quoteDuration(quote.lines)
  const shownLines = quote.lines.filter((l) => l.description.trim() || l.unitPrice)

  /** Fichier .ics du déménagement (à partir de l'écran, donc avec les dernières modifications) */
  function onCalendar() {
    const ics = movesToIcs([
      {
        quote,
        client,
        url: `${window.location.origin}${window.location.pathname}#/devis/${encodeURIComponent(quote.id)}`,
        total: totals.total,
      },
    ])
    downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), `demenagement-${quote.number}.ics`)
  }
  const spentTotal = expenses.reduce((sum, e) => sum + e.amount, 0)
  const set = <K extends keyof Quote>(key: K, value: Quote[K]) => change((q) => ({ ...q, [key]: value }))
  const setPlace = (key: 'origin' | 'destination', patch: Partial<Place>) =>
    change((q) => ({ ...q, [key]: { ...q[key], ...patch } }))

  function selectClient(c: Client | null) {
    setClient(c)
    clientLatest.current = c
    change((q) => ({ ...q, clientId: c?.id ?? null }), true)
  }

  function editClient(c: Client) {
    setClient(c)
    clientLatest.current = c
    window.clearTimeout(clientTimer.current)
    clientTimer.current = window.setTimeout(async () => {
      clientTimer.current = undefined
      try {
        await data.updateClient(c)
      } catch (e) {
        setActionError(`Client non enregistré : ${errorMessage(e, 'erreur')}`)
      }
    }, 700)
  }

  function setNoReminder(v: boolean) {
    change((q) => ({ ...q, noReminder: v, autoReminder: v ? false : q.autoReminder }), true)
    void logEvent({ type: 'note', message: v ? 'Relances désactivées (« ne plus relancer »)' : 'Relances réactivées' })
  }


  function onSent(channel: Channel, message: string) {
    const mode = sendMode
    setSendMode(null)
    const now = new Date().toISOString()
    change(
      (q) =>
        mode === 'reminder'
          ? { ...q, status: 'relance' }
          : {
              ...q,
              status: q.status === 'brouillon' || q.status === 'envoye' ? 'envoye' : q.status,
              sentAt: q.sentAt ?? now,
            },
      true,
    )
    void logEvent({ type: mode === 'reminder' ? 'reminder' : 'sent', channel, message })
  }

  function setStatus(type: 'accepted' | 'refused' | 'cancelled' | 'reopened') {
    const now = new Date().toISOString()
    change((q) => {
      switch (type) {
        case 'accepted':
          return { ...q, status: 'accepte', acceptedAt: now }
        case 'refused':
          return { ...q, status: 'refuse', refusedAt: now }
        case 'cancelled':
          return { ...q, status: 'annule', cancelledAt: now }
        case 'reopened':
          return {
            ...q,
            status: q.sentAt ? 'envoye' : 'brouillon',
            acceptedAt: null,
            refusedAt: null,
            cancelledAt: null,
          }
      }
    }, true)
    void logEvent({ type })
  }

  /**
   * Rouvrir un devis facturé : chaque facture émise est d'abord annulée par un avoir, émis tout de suite
   * (une facture émise ne se modifie ni ne se supprime). La base refuse aussi la réouverture sans cela.
   */
  async function onReopen() {
    const billed = invoicesBlockingReopen(invoices, quote.id)
    if (billed.length) {
      const list = billed.map((i) => `${i.number ?? ''} (${formatCHF(i.snapshot.totals.total)})`).join(', ')
      const one = billed.length === 1
      const ok = confirm(
        `Ce devis est facturé : ${list}.\n\n` +
          `Le rouvrir ANNULE ${one ? 'cette facture' : 'ces factures'} par un avoir, émis tout de suite. ` +
          `Une facture annulée ne peut pas être rétablie : après vos modifications, il faudra créer une nouvelle facture` +
          `${one ? '' : 's'} depuis le devis.\n\nRouvrir le devis et annuler ${one ? 'la facture' : 'les factures'} ?`,
      )
      if (!ok) return
      setReopening(true)
      setActionError('')
      try {
        for (const inv of billed) {
          const draft = invoices.find((c) => c.kind === 'credit_note' && c.creditNoteFor === inv.id && c.status === 'draft')
          const credit =
            draft ??
            (await data.createInvoice({
              kind: 'credit_note',
              quoteId: inv.quoteId,
              clientId: inv.clientId,
              creditNoteFor: inv.id,
              snapshot: creditNoteDraft(inv),
            }))
          const snapshot = finalizeSnapshot(
            { ...credit.snapshot, notes: credit.snapshot.notes.trim() || 'Annulation : devis rouvert pour modification.' },
            client && client.id === inv.clientId ? client : null,
            settings,
          )
          const issued = await data.issueInvoice(credit.id, snapshot, toISODate(new Date()), null)
          await logEvent({ type: 'note', message: `Facture ${inv.number ?? ''} annulée par l’avoir ${issued.number ?? ''} (devis rouvert)` })
        }
      } catch (e) {
        setActionError(`Devis non rouvert : ${errorMessage(e, 'annulation de la facture impossible')}`)
        reloadInvoices()
        setReopening(false)
        return
      }
      reloadInvoices()
      setReopening(false)
    }
    setStatus('reopened')
  }

  async function onPdf() {
    setPdfBusy(true)
    try {
      const blob = await generateQuotePdf(latest.current, client, settings)
      downloadBlob(blob, pdfFileName(latest.current, client))
    } catch {
      setActionError('Impossible de générer le PDF.')
    } finally {
      setPdfBusy(false)
    }
  }

  async function onDuplicate() {
    try {
      await persist()
      const source = latest.current
      const copy = await data.createQuote({ clientId: source.clientId })
      await data.saveQuote({
        ...source,
        id: copy.id,
        number: copy.number,
        status: 'brouillon',
        vatRate: copy.vatRate,
        validUntil: copy.validUntil,
        sentAt: null,
        acceptedAt: null,
        refusedAt: null,
        cancelledAt: null,
        source: 'manual',
        lines: source.lines.map((l) => ({ ...l, id: crypto.randomUUID() })),
      })
      navigate(`/devis/${copy.id}`)
    } catch (e) {
      setActionError(errorMessage(e, 'Duplication impossible'))
    }
  }

  async function onDelete() {
    const what = quote.status === 'annule' ? 'le devis annulé' : 'le brouillon'
    if (!confirm(`Supprimer définitivement ${what} ${quote.number} ? Son historique est supprimé avec lui.`)) return
    window.clearTimeout(timer.current)
    timer.current = undefined
    try {
      await queue.current
      await data.deleteQuote(quote.id)
      navigate('/devis')
    } catch (e) {
      setActionError(errorMessage(e, 'Suppression impossible'))
    }
  }

  async function onCreateInvoice() {
    // une seule facture active par devis : si elle existe déjà (même en brouillon), on l'ouvre
    const existing = invoices.find((i) => i.kind === 'invoice' && i.status !== 'cancelled')
    if (existing) return navigate(`/factures/${existing.id}`)
    try {
      if (!locked.current) await persist()
      const inv = await data.createInvoice({
        kind: 'invoice',
        quoteId: latest.current.id,
        clientId: latest.current.clientId,
        creditNoteFor: null,
        snapshot: draftFromQuote(latest.current, client, settings),
      })
      navigate(`/factures/${inv.id}`)
    } catch (e) {
      setActionError(errorMessage(e, 'Création de la facture impossible'))
    }
  }

  function onCancel() {
    if (confirm(`Annuler le devis ${quote.number} ? Il restera dans l’historique.`)) setStatus('cancelled')
  }

  const info = {
    status: quote.status,
    sentAt: quote.sentAt,
    noReminder: quote.noReminder,
    lastContactAt: lastContactFromEvents(events),
  }
  const toRemind = needsReminder(info, settings.reminderDays)
  const reminders = countReminders(events)
  const open = quote.status === 'envoye' || quote.status === 'relance'
  const closed = quote.status === 'accepte' || quote.status === 'refuse' || quote.status === 'annule'
  const deletable = (quote.status === 'brouillon' && !quote.sentAt) || (quote.status === 'annule' && invoices.length === 0)

  return (
    <>
      <Header
        title={quote.number}
        left={
          <GuardedBack
            href={backTarget()}
            dirty={!lock && !sameContent(quote, original.current)}
            message={`Le devis ${quote.number} a été modifié.`}
            onSave={persist}
            onDiscard={async () => {
              // retour au devis tel qu'il était à l'ouverture
              latest.current = restoreContent(latest.current, original.current)
              setQuote(latest.current)
              await persist()
            }}
          />
        }
        right={<SaveIndicator state={saveState} />}
      />

      {/* mobile : actions, devis, puis client et suivi ; grand écran : devis à gauche, actions, client et suivi à droite */}
      <main className="mx-auto flex max-w-3xl flex-col gap-3 p-3 pb-10 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-4 lg:p-4">
        <div className="space-y-3 lg:col-start-2 lg:row-start-1">
          {saveState === 'error' && (
            <ErrorBox
              message="L’enregistrement a échoué (connexion ?). Vos modifications sont conservées à l’écran."
              onRetry={() => void persist().catch(() => undefined)}
            />
          )}
          {actionError && (
            <div onClick={() => setActionError('')}>
              <ErrorBox message={actionError} />
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusBadge status={quote.status} />
              {reminders > 0 && (
                <span className="text-sm text-encre/60">
                  {reminders} relance{reminders > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="flex rounded-xl bg-white p-1 ring-1 ring-vert/15">
              {(['devis', 'historique'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${tab === t ? 'bg-vert text-creme-2' : 'text-vert'}`}
                >
                  {t === 'devis' ? 'Devis' : 'Historique'}
                </button>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="grid grid-cols-2 gap-2">
            {quote.status === 'brouillon' && (
              <Button className="col-span-2" onClick={() => setSendMode('send')}>
                Envoyer le devis
              </Button>
            )}
            {open && (
              <>
                <Button variant={toRemind ? 'warning' : 'primary'} className="col-span-2" onClick={() => setSendMode('reminder')}>
                  🔔 Relancer{toRemind ? ' (sans réponse)' : ''}
                </Button>
                <Button variant="secondary" onClick={() => setStatus('accepted')}>
                  ✅ Accepté
                </Button>
                <Button variant="secondary" onClick={() => setStatus('refused')}>
                  ✖️ Refusé
                </Button>
              </>
            )}
            {quote.status === 'accepte' && !invoices.some((i) => i.kind === 'invoice' && i.status !== 'cancelled') && (
              <Button className="col-span-2" onClick={onCreateInvoice}>
                🧾 Créer la facture
              </Button>
            )}
            {closed && !lock && (
              <Button variant="secondary" className="col-span-2" disabled={reopening} onClick={() => void onReopen()}>
                {reopening ? 'Annulation de la facture…' : 'Rouvrir le devis'}
              </Button>
            )}
            {closed && !lock && invoicesBlockingReopen(invoices, quote.id).length > 0 && (
              <p className="col-span-2 -mt-1 text-xs text-encre/60">
                Rouvrir annulera par un avoir la facture{' '}
                {invoicesBlockingReopen(invoices, quote.id)
                  .map((i) => i.number)
                  .join(', ')}
                , après confirmation.
              </p>
            )}
            <Button variant="secondary" onClick={onPdf} disabled={pdfBusy}>
              {pdfBusy ? 'PDF…' : '📄 PDF'}
            </Button>
            {open ? (
              <Button variant="secondary" onClick={() => setSendMode('send')}>
                Renvoyer
              </Button>
            ) : (
              <Button variant="secondary" onClick={onDuplicate}>
                Dupliquer
              </Button>
            )}
          </div>

          {lock && (
            <section className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-950 ring-1 ring-amber-300" role="status">
              <p className="flex items-center gap-2 font-semibold">
                <span aria-hidden>🔒</span> Devis verrouillé : la facture {lock.number} est payée.
              </p>
              <p className="mt-1">
                Pour le modifier, ouvrez la facture et choisissez « Annuler par un avoir ». Le devis se débloque : corrigez-le, puis
                créez une nouvelle facture.
              </p>
              <a
                href={`#/factures/${lock.id}`}
                className="mt-2 inline-flex min-h-11 items-center gap-1 rounded-xl bg-white px-3 font-semibold text-vert ring-1 ring-amber-300"
              >
                Ouvrir la facture {lock.number}
              </a>
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {tab === 'historique' ? (
            <History quote={quote} events={events} />
          ) : (
            <>
              {/* Résumé : date, horaire, volume, total */}
              <section className={box}>
                <CompactSection
                  title="Déménagement"
                  canEdit={!lock}
                  editing={editing === 'move'}
                  onEdit={() => setEditing('move')}
                  onDone={() => setEditing(null)}
                  edit={
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Field label="Date" type="date" value={quote.moveDate} onChange={(e) => set('moveDate', e.target.value)} />
                      <div>
                        <Field label="Heure de début" type="time" value={quote.moveTime} onChange={(e) => set('moveTime', e.target.value)} />
                        <p className="mt-1 text-xs text-encre/50">
                          {quote.moveTime ? '' : `Facultatif : sans heure, le planning compte ${DEFAULT_START}. `}
                          {duration
                            ? `Durée selon le devis : ${formatMinutes(duration)} (fin vers ${endTime(quote.moveTime || DEFAULT_START, duration)}).`
                            : 'Aucune ligne en heures (forfait) : 4 h dans le calendrier.'}
                        </p>
                      </div>
                      <div>
                        <Field label="Volume estimé (m³)" value={quote.volume} placeholder="ex. 25 m³" onChange={(e) => set('volume', e.target.value)} />
                        {siteRequest && housingFromForm(siteRequest.data) && (
                          <p className="mt-1 text-xs text-encre/60">Le client indique : {housingFromForm(siteRequest.data)}</p>
                        )}
                      </div>
                    </div>
                  }
                >
                  <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
                    <Fact title="Date" value={quote.moveDate ? dayLabel(quote.moveDate) : <Missing>à compléter</Missing>} />
                    <Fact
                      title="Horaire"
                      value={quote.moveDate ? timeLabel(quote, duration) : <Missing>—</Missing>}
                      sub={!quote.moveTime && quote.moveDate ? `heure non précisée (${DEFAULT_START})` : undefined}
                    />
                    <Fact title="Volume" value={quote.volume.trim() || <Missing>à compléter</Missing>} />
                    <Fact title="Total" value={<span className="text-vert tabular-nums">{formatCHF(totals.total)}</span>} />
                  </div>
                </CompactSection>
              </section>

              <Route
                from={<QuotePlaceCard kind="depart" quote={quote} editing={editing === 'origin'} canEdit={!lock} setEditing={setEditing} setPlace={setPlace} />}
                to={<QuotePlaceCard kind="arrivee" quote={quote} editing={editing === 'destination'} canEdit={!lock} setEditing={setEditing} setPlace={setPlace} />}
              />

              <section className={`${box} divide-y divide-vert/10 py-3`}>
                <CompactSection
                  title="Prestations"
                  canEdit={!lock}
                  editing={editing === 'lines'}
                  onEdit={() => setEditing('lines')}
                  onDone={() => setEditing(null)}
                  edit={<LinesEditor lines={quote.lines} catalog={settings.catalog} cartons={settings.cartons} onChange={(lines) => set('lines', lines)} />}
                >
                  {shownLines.length === 0 ? (
                    <p className="text-sm">
                      <Missing>Aucune prestation</Missing>
                    </p>
                  ) : (
                    <ul className="divide-y divide-vert/5">
                      {shownLines.map((l) => (
                        <li key={l.id} className="flex items-baseline justify-between gap-3 py-1.5">
                          <span className="min-w-0">
                            <span className="font-medium">{l.description || 'Sans description'}</span>{' '}
                            <span className="text-sm whitespace-nowrap text-encre/55">{lineQty(l)}</span>
                          </span>
                          <span className="shrink-0 tabular-nums">{formatAmount(l.quantity * l.unitPrice)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CompactSection>

                <CompactSection
                  title="Prix et conditions"
                  canEdit={!lock}
                  editing={editing === 'price'}
                  onEdit={() => setEditing('price')}
                  onDone={() => setEditing(null)}
                  edit={
                    <div className="space-y-2">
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
                    </div>
                  }
                >
                  <div className="flex items-end justify-between gap-3">
                    <div className="min-w-0 space-y-0.5 text-sm text-encre/60">
                      {totals.discount > 0 && <p>Rabais {formatCHF(totals.discount)}</p>}
                      <p>{totals.vatRate ? `TVA ${totals.vatRate} % comprise (${formatCHF(totals.totalVAT)})` : 'Sans TVA'}</p>
                      <p>{quote.validUntil ? `Valable jusqu’au ${formatDate(quote.validUntil)}` : <Missing>validité à compléter</Missing>}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[11px] font-semibold tracking-wider text-encre/50 uppercase">Total</p>
                      <p className="text-2xl font-bold whitespace-nowrap text-vert tabular-nums">{formatCHF(totals.total)}</p>
                    </div>
                  </div>
                </CompactSection>
              </section>

              <section className={box}>
                <CompactSection
                  title="Remarques"
                  canEdit={!lock}
                  editing={editing === 'notes'}
                  onEdit={() => setEditing('notes')}
                  onDone={() => setEditing(null)}
                  edit={
                    <TextArea
                      value={quote.notes}
                      onChange={(e) => set('notes', e.target.value)}
                      placeholder="Visibles sur le PDF (accès, objets fragiles, démontage…)"
                      rows={4}
                    />
                  }
                >
                  {quote.notes.trim() ? (
                    <p className="whitespace-pre-line">{quote.notes.trim()}</p>
                  ) : (
                    <p className="text-sm">
                      <Missing>Aucune remarque</Missing>
                    </p>
                  )}
                </CompactSection>
              </section>
            </>
          )}
        </div>

        <div className="space-y-3 lg:col-start-2 lg:row-start-2">
          <section className={box}>
            <CompactSection
              title="Client"
              canEdit={!lock}
              editing={editing === 'client'}
              onEdit={() => setEditing('client')}
              onDone={() => setEditing(null)}
              edit={<ClientPicker client={client} onSelect={selectClient} onEdit={editClient} />}
            >
              {client ? (
                <div>
                  <p className="text-lg leading-tight font-bold">{client.name || 'Sans nom'}</p>
                  {hasAddress(client) && <p className="text-sm text-encre/60">{formatAddress(client)}</p>}
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                    {client.phone && (
                      <a href={`tel:${client.phone.replace(/\s/g, '')}`} className={contactChip}>
                        <Icon name="phone" size={18} /> {client.phone}
                      </a>
                    )}
                    {client.email && (
                      <a href={`mailto:${client.email}`} className={`${contactChip} min-w-0`}>
                        <Icon name="mail" size={18} /> <span className="truncate">{client.email}</span>
                      </a>
                    )}
                  </div>
                  {!client.phone && !client.email && (
                    <p className="text-sm">
                      <Missing>ni téléphone ni e-mail</Missing>
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm">
                  <Missing>Aucun client choisi</Missing>
                </p>
              )}
            </CompactSection>
            {siteRequest && (
              <a
                href={`#/demandes/${encodeURIComponent(siteRequest.id)}`}
                className="mt-3 flex min-h-11 items-center gap-2 rounded-xl bg-terre/5 px-3 text-sm font-semibold text-terre ring-1 ring-terre/20"
              >
                <Icon name="inbox" size={18} />
                <span className="flex-1">
                  Demande du {formatDate(siteRequest.createdAt.slice(0, 10))}
                  {siteRequest.photos.length > 0 ? ` · ${siteRequest.photos.length} photo${siteRequest.photos.length > 1 ? 's' : ''}` : ''}
                </span>
                <Icon name="chevron" size={16} />
              </a>
            )}
          </section>

          {open && (
            <Card title="Relances">
              <p className="mb-1 text-sm text-encre/70">
                {reminders === 0 ? 'Aucune relance pour l’instant.' : `${reminders} relance${reminders > 1 ? 's' : ''} envoyée${reminders > 1 ? 's' : ''}.`}
                {quote.noReminder ? ' Ce devis n’apparaît plus dans « À relancer ».' : ''}
              </p>
              <Toggle label="Ne plus relancer" checked={quote.noReminder} onChange={setNoReminder} />
            </Card>
          )}

          {invoices.length > 0 && (
            <Card title="Facturation">
              <ul className="space-y-2">
                {invoices.map((inv) => (
                  <li key={inv.id}>
                    <InvoiceRow invoice={inv} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {(quote.status === 'accepte' || expenses.length > 0 || work.length > 0) && (
            <section className={box}>
              <h2 className="mb-2.5 text-[11px] font-semibold tracking-wider text-encre/50 uppercase">Suivi du déménagement (interne)</h2>
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => setPlanningOpen(true)} className={tile}>
                  <Icon name="calendar" size={22} className="text-vert" />
                  <span className="text-sm font-semibold text-vert">Planning</span>
                  <span className="text-xs text-encre/55">{quote.moveDate ? `${formatDate(quote.moveDate).slice(0, 5)} · ${quote.moveTime || DEFAULT_START}` : 'date ?'}</span>
                </button>
                <a href={`#/depenses/nouvelle?devis=${quote.id}`} className={tile}>
                  <Icon name="camera" size={22} className="text-terre" />
                  <span className="text-sm font-semibold text-vert">+ Dépense</span>
                  <span className="text-xs text-encre/55">{expenses.length ? `${expenses.length} · ${formatAmount(spentTotal)}` : 'aucune'}</span>
                </a>
                <a href={`#/heures/nouveau?date=${quote.moveDate}&devis=${encodeURIComponent(quote.id)}`} className={tile}>
                  <Icon name="clock" size={22} className="text-vert" />
                  <span className="text-sm font-semibold text-vert">+ Heures</span>
                  <span className="text-xs text-encre/55">{work.length ? `${formatMinutes(sumMinutes(work))} · ${totalsByEmployee(work).length} pers.` : 'aucune'}</span>
                </a>
              </div>
            </section>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {deletable ? (
              <Button variant="danger" onClick={onDelete}>
                {quote.status === 'annule' ? 'Supprimer le devis' : 'Supprimer le brouillon'}
              </Button>
            ) : (
              quote.status !== 'annule' &&
              !lock && (
                <Button variant="ghost" className="text-red-700! hover:bg-red-50" onClick={onCancel}>
                  Annuler le devis
                </Button>
              )
            )}
            {open && (
              <Button variant="ghost" onClick={onDuplicate}>
                Dupliquer
              </Button>
            )}
          </div>
        </div>
      </main>

      <Sheet open={planningOpen} onClose={() => setPlanningOpen(false)} title="Planning">
        {quote.moveDate ? (
          <div className="space-y-3">
            <p className="text-sm">
              <span className="font-semibold">{dayLabel(quote.moveDate)}</span> · <span className="font-semibold">{timeLabel(quote, duration)}</span>
              {!quote.moveTime && <span className="text-encre/60"> (heure non précisée, {DEFAULT_START} par défaut)</span>}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="secondary" onClick={onCalendar}>
                <Icon name="calendar" size={20} /> Ajouter à mon calendrier
              </Button>
              <a
                href="#/planning"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-vert ring-1 ring-vert/20 hover:bg-creme"
              >
                Voir le planning
              </a>
            </div>
            <TeamWhatsApp
              quote={quote}
              contact={{ name: client?.name ?? '', phone: client?.phone ?? '' }}
              employees={settings.employees}
              onSent={(who) => void logEvent({ type: 'note', channel: 'whatsapp', message: `Rendez-vous envoyé sur WhatsApp à ${who}` })}
            />
          </div>
        ) : (
          <p className="text-sm text-encre/60">Indiquez la date du déménagement (Déménagement → Modifier) pour l’ajouter au planning.</p>
        )}
      </Sheet>

      <SendSheet
        open={sendMode !== null}
        mode={sendMode ?? 'send'}
        quote={quote}
        client={client}
        settings={settings}
        onClose={() => setSendMode(null)}
        onSent={onSent}
      />
    </>
  )
}

/** « 3 » → « 3e étage », « rez » → « Rez-de-chaussée », « 5+ » → « 5e étage et + » */
function quoteFloor(f: string): string {
  const s = f.trim()
  if (/^rez/i.test(s)) return 'Rez-de-chaussée'
  const plus = /^(\d+)\s*\+$/.exec(s)
  if (plus) return `${plus[1]}e étage et +`
  const n = /^(\d+)\s*(e|er|ème)?$/i.exec(s)
  if (n) return floorLabel(n[1])
  return s
}

/** Carte Départ ou Arrivée du devis, avec « Modifier » qui ouvre son adresse, étage et ascenseur */
function QuotePlaceCard({
  kind,
  quote,
  editing,
  canEdit,
  setEditing,
  setPlace,
}: {
  kind: 'depart' | 'arrivee'
  quote: Quote
  editing: boolean
  canEdit: boolean
  setEditing: (p: EditPart | null) => void
  setPlace: (k: 'origin' | 'destination', p: Partial<Place>) => void
}) {
  const key = kind === 'depart' ? 'origin' : 'destination'
  const place = quote[key]
  const title = kind === 'depart' ? 'Départ' : 'Arrivée'
  const tags: RouteTag[] = []
  if (place.floor.trim()) tags.push({ icon: 'building', text: quoteFloor(place.floor) })
  if (place.elevator) tags.push({ text: 'Avec ascenseur' })
  else if (place.floor.trim() && !/^rez/i.test(place.floor.trim())) tags.push({ text: 'Sans ascenseur' })
  return (
    <RouteCard
      kind={kind}
      address={hasAddress(place) ? place : null}
      tags={tags}
      empty={<Missing>{kind === 'depart' ? 'Adresse de départ à compléter' : 'Adresse d’arrivée à compléter'}</Missing>}
      action={canEdit ? <EditToggle title={title} open={editing} onEdit={() => setEditing(key)} onDone={() => setEditing(null)} /> : undefined}
      editor={editing && canEdit ? <PlaceFields place={place} onChange={(p) => setPlace(key, p)} /> : undefined}
    />
  )
}

function SaveIndicator({ state }: { state: SaveState }) {
  const map: Record<SaveState, string> = {
    saved: '✓ Enregistré',
    pending: '…',
    saving: 'Enregistrement…',
    error: '⚠️ Non enregistré',
  }
  return <span className="shrink-0 text-xs text-creme/80">{map[state]}</span>
}

function History({ quote, events }: { quote: Quote; events: QuoteEvent[] }) {
  const names = useMemberNames()
  const list = [...events].reverse()
  return (
    <Card title="Historique">
      {list.length === 0 && <p className="text-sm text-encre/60">Aucune action enregistrée.</p>}
      <ol className="space-y-3">
        {list.map((e) => (
          <li key={e.id} className="border-l-2 border-vert/30 pl-3">
            <div className="text-sm font-semibold">
              {EVENT_LABELS[e.type]}
              {e.channel ? ` · ${CHANNEL_LABELS[e.channel]}` : ''}
            </div>
            <div className="text-xs text-encre/60">
              {formatDateTime(e.at)}
              {e.userId && names.get(e.userId) ? ` · ${names.get(e.userId)}` : ''}
              {e.auto ? ' · automatique' : ''}
            </div>
            {e.type === 'note' && e.message ? (
              <p className="mt-1 text-sm">{e.message}</p>
            ) : e.message && (
              <details className="mt-1 text-sm">
                <summary className="cursor-pointer text-vert">Message envoyé</summary>
                <p className="mt-1 whitespace-pre-wrap rounded-lg bg-creme-2 p-2">{e.message}</p>
              </details>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-encre/50">
        Créé le {formatDate(quote.createdAt)} · modifié le {formatDateTime(quote.updatedAt)}
        {quote.source !== 'manual' ? ` · origine : ${quote.source === 'site' ? 'site internet' : 'WhatsApp'}` : ''}
      </p>
    </Card>
  )
}
