import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ClientPicker } from '../components/ClientPicker'
import { BackLink, Header } from '../components/Header'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { GuardedBack } from '../components/LeaveGuard'
import { LinesEditor } from '../components/LinesEditor'
import { NumberInput } from '../components/NumberInput'
import { box, ClientCard, label, LinesList, PriceBlock } from '../components/Overview'
import { ErrorBox } from '../components/QuoteCard'
import { Missing } from '../components/QuoteFields'
import { Button, Card, Field, TextArea, Toggle } from '../components/ui'
import { data } from '../data'
import { useSettings } from '../data/hooks'
import { addressLines } from '../lib/address'
import { formatCHF } from '../lib/format'
import { blankDraft, dueDate, finalizeSnapshot, invoiceClient, issueProblems, recompute, WALK_IN_CLIENT } from '../lib/invoices'
import { downloadBlob, generateInvoicePdf, invoiceFileName } from '../pdf/generate'
import { backTarget, navigate } from '../router'
import type { Client, Invoice, InvoiceSnapshot, Settings } from '../types'

/**
 * Nouvelle facture saisie à la main (sans devis) : formulaire par étapes, puis récapitulatif.
 * Rien n'est créé en base avant « Brouillon » ou « Émettre » ; la saisie en cours est gardée sur
 * l'appareil et reprise si on revient. Le client est facultatif (« Client de passage »).
 */

const STEPS = [
  { key: 'client', label: 'Client' },
  { key: 'objet', label: 'Objet' },
  { key: 'prestations', label: 'Prestations' },
  { key: 'prix', label: 'Prix et remarques' },
  { key: 'resume', label: 'Récapitulatif' },
] as const
const LAST = STEPS.length - 1
type StepKey = (typeof STEPS)[number]['key']
const stepOf = (key: StepKey) => STEPS.findIndex((s) => s.key === key)

const STORAGE_KEY = 'ginier.v2.invoiceWizard'

interface Draft {
  snapshot: InvoiceSnapshot
  client: Client | null
  step: number
}

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const d = JSON.parse(raw) as Partial<Draft>
    if (!d.snapshot || !Array.isArray(d.snapshot.lines)) return null
    return { snapshot: recompute(d.snapshot), client: d.client ?? null, step: Math.max(0, Math.min(LAST, d.step ?? 0)) }
  } catch {
    return null
  }
}
const clearDraft = () => localStorage.removeItem(STORAGE_KEY)

const filled = (s: InvoiceSnapshot) => s.lines.filter((l) => l.description.trim() || l.unitPrice)
/** Quelque chose a-t-il été saisi ? (sinon on quitte sans rien demander) */
const hasContent = (d: Draft) =>
  !!d.client ||
  !!d.snapshot.subject.trim() ||
  !!d.snapshot.notes.trim() ||
  d.snapshot.discount > 0 ||
  filled(d.snapshot).some((l) => l.description.trim() || l.unitPrice)

export default function NewInvoice({ clientId }: { clientId: string | null }) {
  const { settings, loading } = useSettings()
  const [start, setStart] = useState<{ draft: Draft; resumed: boolean } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (loading || start) return
    let active = true
    ;(async () => {
      try {
        const saved = readDraft()
        if (saved && hasContent(saved) && (!clientId || saved.client?.id === clientId)) {
          if (active) setStart({ draft: saved, resumed: true })
          return
        }
        const client = clientId ? await data.getClient(clientId) : null
        if (active) setStart({ draft: { snapshot: { ...blankDraft(client, settings), lines: [] }, client, step: client ? 1 : 0 }, resumed: false })
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Chargement impossible')
      }
    })()
    return () => {
      active = false
    }
  }, [loading, settings, clientId, start])

  if (error)
    return (
      <>
        <Header title="Nouvelle facture" left={<BackLink href={backTarget()} />} />
        <main className="mx-auto max-w-3xl p-3">
          <ErrorBox message={error} />
        </main>
      </>
    )
  if (!start) return <Header title="Nouvelle facture" left={<BackLink href={backTarget()} />} />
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
  const [snap, setSnapState] = useState<InvoiceSnapshot>(initial.snapshot)
  const [client, setClient] = useState<Client | null>(initial.client)
  const [step, setStep] = useState(initial.step)
  const [showResumed, setShowResumed] = useState(resumed)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState('')
  const clientTimer = useRef<number | undefined>(undefined)

  // garde la saisie sur l'appareil (reprise si on quitte l'écran)
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ snapshot: snap, client, step } satisfies Draft))
  }, [snap, client, step])
  useEffect(() => () => window.clearTimeout(clientTimer.current), [])

  const setSnap = (patch: Partial<InvoiceSnapshot>) => setSnapState((s) => recompute({ ...s, ...patch }))
  const t = snap.totals

  function selectClient(c: Client | null) {
    setClient(c)
    setSnap({ client: invoiceClient(c) })
  }
  function editClient(c: Client) {
    setClient(c)
    setSnap({ client: invoiceClient(c) })
    window.clearTimeout(clientTimer.current)
    clientTimer.current = window.setTimeout(() => void data.updateClient(c).catch(() => undefined), 700)
  }

  function blocker(i: number): string {
    if (STEPS[i]?.key === 'prestations' && (!filled(snap).some((l) => l.description.trim()) || t.total <= 0))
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
    window.scrollTo({ top: 0 })
  }

  /** Brouillon créé dans la base (numéro attribué seulement à l'émission) */
  async function createDraft(): Promise<Invoice> {
    window.clearTimeout(clientTimer.current)
    if (client) await data.updateClient(client)
    return data.createInvoice({ kind: 'invoice', quoteId: null, clientId: client?.id ?? null, creditNoteFor: null, snapshot: snap })
  }

  const final = finalizeSnapshot(snap, client, settings)
  const problems = issueProblems('invoice', final, settings)

  async function onPreview() {
    setBusy('Aperçu…')
    try {
      const preview: Invoice = {
        id: 'apercu',
        kind: 'invoice',
        number: null,
        status: 'draft',
        quoteId: null,
        clientId: client?.id ?? null,
        creditNoteFor: null,
        issueDate: null,
        dueDate: null,
        paidAt: null,
        paymentMethod: null,
        qrReference: null,
        snapshot: final,
        total: final.totals.total,
        createdAt: '',
        updatedAt: '',
      }
      downloadBlob(await generateInvoicePdf(preview, settings), invoiceFileName(preview))
    } catch {
      setProblem('Impossible de générer l’aperçu PDF.')
    } finally {
      setBusy('')
    }
  }

  async function saveDraft() {
    if (busy) return
    setBusy('Enregistrement…')
    setProblem('')
    try {
      const inv = await createDraft()
      clearDraft()
      navigate(`/factures/${inv.id}`)
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Enregistrement impossible')
      setBusy('')
    }
  }

  async function issue() {
    if (busy) return
    for (let i = 0; i < LAST; i++) if (blocker(i)) return go(i)
    if (problems.length) return setProblem(problems.join(' '))
    if (!confirm('Émettre la facture ? Elle recevra son numéro et ne pourra plus être modifiée (une correction passera par un avoir).')) return
    setBusy('Émission…')
    setProblem('')
    let created: Invoice | null = null
    try {
      created = await createDraft()
      const day = today()
      await data.issueInvoice(created.id, finalizeSnapshot(snap, client, settings), day, dueDate(day, settings))
      clearDraft()
      navigate(`/factures/${created.id}`)
    } catch (e) {
      clearDraft()
      // brouillon créé mais émission refusée : on l'ouvre pour corriger
      if (created) return navigate(`/factures/${created.id}`)
      setProblem(e instanceof Error ? e.message : 'Émission impossible')
      setBusy('')
    }
  }

  function abandon() {
    if (hasContent({ snapshot: snap, client, step }) && !confirm('Abandonner cette facture ? La saisie sera perdue.')) return
    clearDraft()
    navigate(exitHref.replace(/^#/, ''))
  }

  const current = STEPS[step] ?? STEPS[0]
  const from = backTarget()
  const exitHref = from && !from.startsWith('#/factures/nouvelle') ? from : '#/factures'

  const back = (
    <GuardedBack
      href={exitHref}
      dirty={hasContent({ snapshot: snap, client, step })}
      title="Enregistrer le brouillon ?"
      message="La facture sera enregistrée en brouillon dans la liste des factures : vous la compléterez et l’émettrez plus tard."
      saveLabel="Enregistrer le brouillon"
      onSave={async () => {
        await createDraft()
        clearDraft()
      }}
      onDiscard={async () => clearDraft()}
    />
  )

  return (
    <>
      <Header
        title="Nouvelle facture"
        subtitle={`Étape ${step + 1} sur ${STEPS.length} · ${current.label}`}
        left={back}
        right={
          <button type="button" onClick={abandon} className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-creme/80 hover:bg-vert-2">
            Abandonner
          </button>
        }
      />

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

      <main className="mx-auto max-w-3xl space-y-3 p-3 pb-36">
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

        <h2 className="px-1 pt-1 font-titre text-2xl text-vert">{current.label}</h2>

        {current.key === 'client' && (
          <>
            <Card>
              <p className="mb-3 text-sm text-encre/60">Recherchez un client existant ou créez-le. C’est facultatif.</p>
              <ClientPicker client={client} onSelect={selectClient} onEdit={editClient} />
            </Card>
            {!client && (
              <button
                type="button"
                onClick={() => go(step + 1)}
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-white px-4 text-left ring-1 ring-vert/15 hover:bg-vert/5"
              >
                <Icon name="users" size={22} className="text-vert" />
                <span className="flex-1">
                  <span className="block font-semibold text-vert">{WALK_IN_CLIENT}</span>
                  <span className="block text-sm text-encre/60">Sans fiche client : la facture indiquera « {WALK_IN_CLIENT} ».</span>
                </span>
                <Icon name="chevron" size={18} className="text-vert" />
              </button>
            )}
          </>
        )}

        {current.key === 'objet' && (
          <Card>
            <Field
              label="Objet de la facture"
              value={snap.subject}
              placeholder="ex. Débarras de cave, location de matériel…"
              onChange={(e) => setSnap({ subject: e.target.value })}
            />
            <p className="mt-2 text-xs text-encre/50">Facultatif : affiché en haut de la facture.</p>
          </Card>
        )}

        {current.key === 'prestations' && (
          <Card>
            <LinesEditor lines={snap.lines} catalog={settings.catalog} cartons={settings.cartons} onChange={(lines) => setSnap({ lines })} />
            <div className="mt-3 flex justify-between border-t border-vert/10 pt-2 font-bold text-vert">
              <span>Sous-total</span>
              <span className="tabular-nums">{formatCHF(t.subtotal)}</span>
            </div>
          </Card>
        )}

        {current.key === 'prix' && (
          <Card>
            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">Rabais (CHF)</span>
                <NumberInput money value={snap.discount} onChange={(n) => setSnap({ discount: n })} className="max-w-36" />
              </label>
              <Toggle
                label={`TVA ${snap.vatRate ?? settings.vat.rate} %`}
                checked={snap.vatRate !== null}
                onChange={(v) => setSnap({ vatRate: v ? settings.vat.rate : null })}
              />
              <div className="border-t border-vert/10 pt-3">
                <PriceBlock totals={t} label={`Total${t.vatRate ? ' TTC' : ''}`} />
              </div>
              <TextArea
                label="Remarques (visibles sur la facture)"
                value={snap.notes}
                onChange={(e) => setSnap({ notes: e.target.value })}
                placeholder="ex. Merci pour votre confiance."
                rows={3}
              />
              <p className="text-xs text-encre/50">Échéance : {settings.paymentDays} jours après l’émission (Paramètres → Facturation).</p>
            </div>
          </Card>
        )}

        {current.key === 'resume' && (
          <>
            <Part title="Client" onEdit={() => go(stepOf('client'))}>
              <ClientCard name={client ? client.name || 'Sans nom' : WALK_IN_CLIENT} lines={addressLines(snap.client)} />
            </Part>
            <Part title="Objet" onEdit={() => go(stepOf('objet'))}>
              <p>{snap.subject.trim() || <Missing>Aucun objet</Missing>}</p>
            </Part>
            <Part title="Prestations" onEdit={() => go(stepOf('prestations'))}>
              <LinesList lines={snap.lines} empty={<Missing>Aucune prestation</Missing>} />
            </Part>
            <Part title="Prix" onEdit={() => go(stepOf('prix'))}>
              <PriceBlock totals={t} label={`Total à payer${t.vatRate ? ' TTC' : ''}`} />
              {snap.notes.trim() && <p className="mt-3 border-t border-vert/10 pt-3 text-sm whitespace-pre-line">{snap.notes.trim()}</p>}
            </Part>
            {problems.length > 0 && (
              <Card title="Avant d’émettre">
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {problems.map((p) => (
                    <li key={p}>
                      {p.includes('Paramètres') ? (
                        <a href="#/parametres/facturation" className="text-vert underline">
                          {p}
                        </a>
                      ) : (
                        p
                      )}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-encre/60">Vous pouvez déjà l’enregistrer en brouillon.</p>
              </Card>
            )}
            <Button variant="secondary" className="w-full" disabled={!!busy} onClick={() => void onPreview()}>
              📄 Aperçu PDF
            </Button>
          </>
        )}
      </main>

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
              <Button variant="secondary" className="shadow-lg" disabled={!!busy} onClick={() => void saveDraft()}>
                Brouillon
              </Button>
              <Button className="flex-1 shadow-lg" disabled={!!busy || problems.length > 0} onClick={() => void issue()}>
                <Icon name="check" size={20} /> {busy || 'Émettre la facture'}
              </Button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function Part({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) {
  return (
    <section className={box}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className={label}>{title}</h3>
        <button type="button" onClick={onEdit} className="-mr-2 min-h-11 rounded-xl px-3 text-sm font-semibold text-vert hover:bg-vert/10">
          Modifier
        </button>
      </div>
      {children}
    </section>
  )
}
