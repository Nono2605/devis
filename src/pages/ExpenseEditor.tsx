import { useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from '../App'
import { usePhotoUrl } from '../components/ExpenseBits'
import { BackLink, Header } from '../components/Header'
import { GuardedBack } from '../components/LeaveGuard'
import { box, Fact, PageColumns, Tag } from '../components/Overview'
import { CompactSection, Missing } from '../components/QuoteFields'
import { StepPart, StepProgress } from '../components/Steps'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { NumberInput } from '../components/NumberInput'
import { ErrorBox } from '../components/QuoteCard'
import { Button, Field, TextArea } from '../components/ui'
import { data, dataMode } from '../data'
import { useData, useExpenses, useQuotes, useSettings } from '../data/hooks'
import { formatCHF, formatDate } from '../lib/format'
import { parseReceipt, readReceiptText } from '../lib/receipt'
import { uid } from '../lib/id'
import { compressImage } from '../lib/image'
import { backTarget, navigate } from '../router'
import { EXPENSE_PAYMENT_LABELS, type Expense, type ExpensePayment } from '../types'

/** `id` : identifiant de la dépense, ou « nouvelle » (option `?devis=<id>` pour la lier à un devis). */
export default function ExpenseEditor({ id }: { id: string }) {
  const isNew = id.startsWith('nouvelle')
  const quoteId = isNew ? new URLSearchParams(id.split('?')[1] ?? '').get('devis') : null
  const { data: existing, loading, error } = useData(() => (isNew ? Promise.resolve(null) : data.getExpense(id)), null as Expense | null, [id])
  const [initial, setInitial] = useState<Expense | null>(null)

  useEffect(() => {
    if (isNew && !initial)
      setInitial({
        id: uid(),
        date: today(),
        amount: 0,
        vatAmount: null,
        supplier: '',
        category: '',
        payment: 'card',
        reimbursedAt: null,
        quoteId,
        note: '',
        photoPath: null,
        createdBy: null,
        createdAt: '',
        updatedAt: '',
      })
    else if (!isNew && existing && !initial) setInitial(existing)
  }, [isNew, existing, initial, quoteId])

  const back = <BackLink href={backTarget().startsWith('#/depenses') || isNew ? '#/depenses' : backTarget()} />
  if (error) return <><Header title="Dépense" left={back} /><main className="p-3"><ErrorBox message={error} /></main></>
  if (!initial) {
    if (!isNew && !loading && !existing)
      return (
        <>
          <Header title="Dépense introuvable" left={back} />
          <main className="mx-auto max-w-3xl p-4 text-encre/60">Cette dépense n’existe pas ou a été supprimée.</main>
        </>
      )
    return <Header title="Chargement…" left={back} />
  }
  return <Form initial={initial} isNew={isNew} />
}

const CARD = 'rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10'

const PAYMENTS: ExpensePayment[] = ['card', 'cash', 'transfer', 'personal']

const STEPS = [
  { key: 'photo', label: 'Photo du ticket' },
  { key: 'montant', label: 'Montant' },
  { key: 'categorie', label: 'Catégorie' },
  { key: 'paiement', label: 'Paiement' },
  { key: 'details', label: 'Détails' },
  { key: 'resume', label: 'Récapitulatif' },
] as const
const LAST = STEPS.length - 1
const stepOf = (key: (typeof STEPS)[number]['key']) => STEPS.findIndex((s) => s.key === key)

function Form({ initial, isNew }: { initial: Expense; isNew: boolean }) {
  const session = useSession()
  const { settings } = useSettings()
  const { data: quotes } = useQuotes()
  const { data: all } = useExpenses()
  const [e, setE] = useState<Expense>(initial)
  /** Dernier état saisi (la lecture du ticket se termine après coup) */
  const latest = useRef(e)
  latest.current = e
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [zoom, setZoom] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  /** Lecture du ticket (texte reconnu sur l'appareil) */
  const [scan, setScan] = useState<{ state: 'idle' | 'reading' | 'done' | 'failed'; progress: number; filled: string[] }>({
    state: 'idle',
    progress: 0,
    filled: [],
  })

  const storedUrl = usePhotoUrl(removePhoto ? null : e.photoPath)
  const localUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo])
  useEffect(() => () => void (localUrl && URL.revokeObjectURL(localUrl)), [localUrl])
  const photoUrl = localUrl ?? storedUrl
  const hasPhoto = !!photo || (!!e.photoPath && !removePhoto)

  const set = (patch: Partial<Expense>) => {
    setE((x) => ({ ...x, ...patch }))
    setErr('')
  }
  const suppliers = useMemo(() => [...new Set(all.map((x) => x.supplier).filter(Boolean))].sort().slice(0, 200), [all])
  const quoteOptions = useMemo(
    () => [...quotes].sort((a, b) => (b.moveDate ?? b.updatedAt).localeCompare(a.moveDate ?? a.updatedAt)).slice(0, 300),
    [quotes],
  )
  const categories = settings.expenseCategories.filter((c) => c.trim())
  const canDelete = !isNew && (session.member.role === 'owner' || dataMode === 'demo' || e.createdBy === session.userId)

  async function onFile(file: File | undefined) {
    if (!file) return
    setBusy('Préparation de la photo…')
    setErr('')
    try {
      const img = await compressImage(file)
      setPhoto(img)
      setRemovePhoto(false)
      void readTicket(img)
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Photo illisible')
    } finally {
      setBusy('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  /** Lit le ticket et remplit les champs encore vides (montant, date, magasin, TVA, catégorie) */
  async function readTicket(img: Blob) {
    setScan({ state: 'reading', progress: 0, filled: [] })
    try {
      const text = await readReceiptText(img, (p) => setScan((x) => ({ ...x, progress: p })))
      const found = parseReceipt(text, today(), categories)
      const filled: string[] = []
      const x = latest.current
      const next = { ...x }
      if (found.amount && !(x.amount > 0)) {
        next.amount = found.amount
        filled.push(formatCHF(found.amount))
      }
      if (found.date && (x.date === initial.date || !x.date)) {
        next.date = found.date
        filled.push(formatDate(found.date))
      }
      if (found.supplier && !x.supplier.trim()) {
        next.supplier = found.supplier
        filled.push(found.supplier)
      }
      if (found.vatAmount && x.vatAmount === null) {
        next.vatAmount = found.vatAmount
        filled.push(`TVA ${formatCHF(found.vatAmount)}`)
      }
      if (found.category && !x.category) {
        next.category = found.category
        filled.push(found.category)
      }
      latest.current = next
      setE(next)
      setScan({ state: 'done', progress: 1, filled: [...new Set(filled)] })
    } catch (x) {
      console.error(x)
      setScan({ state: 'failed', progress: 0, filled: [] })
    }
  }

  async function readStoredTicket() {
    if (photo) return readTicket(photo)
    if (!photoUrl) return
    try {
      readTicket(await (await fetch(photoUrl)).blob())
    } catch {
      setScan({ state: 'failed', progress: 0, filled: [] })
    }
  }

  /** Enregistre la dépense ; `leave` : revient ensuite à la liste (ou au devis) */
  async function save(leave: boolean) {
    if (!(e.amount > 0)) throw new Error('Indiquez d’abord le montant du ticket.')
    if (!e.date) throw new Error('Indiquez la date du ticket.')
    let photoPath = removePhoto ? null : e.photoPath
    if (photo) {
      setBusy('Envoi de la photo…')
      photoPath = await data.uploadExpensePhoto(e.id, photo)
    }
    setBusy('Enregistrement…')
    const next: Expense = { ...e, photoPath, reimbursedAt: e.payment === 'personal' ? e.reimbursedAt : null }
    try {
      if (isNew) await data.createExpense(next)
      else await data.saveExpense(next)
      // ancienne photo remplacée ou retirée
      if (e.photoPath && e.photoPath !== photoPath) await data.removeExpensePhoto(e.photoPath).catch(() => undefined)
    } finally {
      setBusy('')
    }
    if (leave) navigate(isNew ? (initial.quoteId ? `/devis/${initial.quoteId}` : '/depenses') : backTarget().replace(/^#/, ''))
  }

  async function onSave() {
    setErr('')
    try {
      await save(true)
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Enregistrement impossible')
      setBusy('')
    }
  }
  async function onDelete() {
    if (!confirm('Supprimer cette dépense et sa photo ?')) return
    setBusy('Suppression…')
    try {
      await data.deleteExpense(e.id)
      navigate('/depenses')
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Suppression impossible')
      setBusy('')
    }
  }

  const photoBlock = (
    <>
      {hasPhoto && photoUrl ? (
        <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">
          <button type="button" className="block w-full bg-encre/5" onClick={() => setZoom(true)} aria-label="Agrandir la photo">
            <img src={photoUrl} alt="Photo du ticket" className="mx-auto max-h-[26rem] w-full object-contain" />
          </button>
          <div className="grid grid-cols-3 divide-x divide-vert/10 border-t border-vert/10">
            <button type="button" onClick={() => setZoom(true)} className="flex min-h-12 items-center justify-center gap-1.5 text-sm font-semibold text-vert hover:bg-vert/5">
              <Icon name="image" size={18} /> Agrandir
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="flex min-h-12 items-center justify-center gap-1.5 text-sm font-semibold text-vert hover:bg-vert/5">
              <Icon name="camera" size={18} /> Remplacer
            </button>
            <button
              type="button"
              onClick={() => {
                setPhoto(null)
                setRemovePhoto(true)
                setScan({ state: 'idle', progress: 0, filled: [] })
              }}
              className="flex min-h-12 items-center justify-center gap-1.5 text-sm font-semibold text-red-700 hover:bg-red-50"
            >
              <Icon name="trash" size={18} /> Retirer
            </button>
          </div>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex min-h-36 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-terre/40 bg-terre/5 text-terre"
        >
          <Icon name="camera" size={34} />
          <span className="font-semibold">{hasPhoto ? 'Chargement de la photo…' : 'Photographier le ticket'}</span>
          <span className="text-sm text-encre/50">ou choisir dans la galerie</span>
        </button>
      )}
    </>
  )
  const scanBox =
    scan.state === 'reading' ? (
      <div className="flex items-center gap-3 rounded-2xl bg-vert/5 p-3 text-sm text-vert ring-1 ring-vert/15" role="status">
        <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-vert/25 border-t-vert" />
        <span className="flex-1">Lecture du ticket… {Math.round(scan.progress * 100)} %</span>
      </div>
    ) : scan.state === 'done' ? (
      <div className="rounded-2xl bg-vert/5 p-3 text-sm ring-1 ring-vert/15" role="status">
        {scan.filled.length ? (
          <>
            <p className="font-semibold text-vert">Lu sur le ticket : {scan.filled.join(' · ')}</p>
            <p className="mt-0.5 text-encre/60">Vérifiez aux étapes suivantes : la lecture peut se tromper.</p>
          </>
        ) : (
          <p className="text-encre/70">Rien de sûr n’a pu être lu sur ce ticket : saisissez les informations à la main.</p>
        )}
      </div>
    ) : scan.state === 'failed' ? (
      <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200" role="status">
        Lecture du ticket impossible sur cet appareil : saisissez les informations à la main.
      </p>
    ) : hasPhoto && photoUrl ? (
      <button
        type="button"
        onClick={() => void readStoredTicket()}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white text-sm font-semibold text-vert ring-1 ring-vert/15 hover:bg-vert/5"
      >
        🔍 Lire le ticket (montant, date, magasin)
      </button>
    ) : null

  const amountBlock = (boxed = true) => (
    <>
        <section className={`grid grid-cols-2 gap-3 ${boxed ? CARD : ''}`}>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-encre/70">Montant TTC (CHF)</span>
            <NumberInput value={e.amount} onChange={(n) => set({ amount: n })} placeholder="0.00" className="text-lg font-semibold" aria-label="Montant TTC" />
          </label>
          <Field label="Date du ticket" type="date" value={e.date} max={today()} onChange={(x) => set({ date: x.target.value })} />
          <Field
            label="Fournisseur"
            className="col-span-2"
            list="expense-suppliers"
            placeholder="Station, garage, magasin…"
            value={e.supplier}
            onChange={(x) => set({ supplier: x.target.value })}
          />
          <label className="col-span-2 block">
            <span className="mb-1 block text-sm font-medium text-encre/70">TVA indiquée sur le ticket (facultatif)</span>
            <NumberInput
              value={e.vatAmount ?? 0}
              onChange={(n) => set({ vatAmount: n > 0 ? n : null })}
              placeholder="0.00"
              aria-label="TVA"
            />
          </label>
          <datalist id="expense-suppliers">
            {suppliers.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </section>
    </>
  )
  const categoryBlock = (boxed = true) => (
    <>
        <section className={boxed ? CARD : ''}>
          <h2 className="mb-2 text-sm font-medium text-encre/70">Catégorie</h2>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={e.category === c}
                onClick={() => set({ category: e.category === c ? '' : c })}
                className={`min-h-10 rounded-full px-3.5 text-sm font-semibold ${e.category === c ? 'bg-terre text-white' : 'bg-terre/8 text-terre ring-1 ring-terre/25'}`}
              >
                {c}
              </button>
            ))}
            {e.category && !categories.includes(e.category) && (
              <span className="min-h-10 rounded-full bg-terre px-3.5 py-2 text-sm font-semibold text-white">{e.category}</span>
            )}
          </div>
        </section>
    </>
  )
  const paymentBlock = (boxed = true) => (
    <>
        <section className={boxed ? CARD : ''}>
          <h2 className="mb-2 text-sm font-medium text-encre/70">Payé avec</h2>
          <div className="grid grid-cols-2 gap-2">
            {PAYMENTS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={e.payment === p}
                onClick={() => set({ payment: p })}
                className={`min-h-11 rounded-xl px-3 text-sm font-semibold ${e.payment === p ? 'bg-vert text-creme-2' : 'bg-creme-2 text-vert ring-1 ring-vert/15'}`}
              >
                {EXPENSE_PAYMENT_LABELS[p]}
              </button>
            ))}
          </div>
          {e.payment === 'personal' && (
            <div className="mt-3 rounded-xl bg-amber-50 p-3">
              <label className="flex min-h-11 items-center justify-between gap-3">
                <span className="text-sm font-medium">Déjà remboursé</span>
                <input
                  type="checkbox"
                  className="h-6 w-6 accent-[#01432e]"
                  checked={!!e.reimbursedAt}
                  onChange={(x) => set({ reimbursedAt: x.target.checked ? today() : null })}
                />
              </label>
              {e.reimbursedAt && (
                <Field label="Remboursé le" type="date" value={e.reimbursedAt} onChange={(x) => set({ reimbursedAt: x.target.value || null })} />
              )}
            </div>
          )}
        </section>
    </>
  )
  const detailsBlock = (boxed = true) => (
    <>
        <section className={`space-y-3 ${boxed ? CARD : ''}`}>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-encre/70">Déménagement concerné (facultatif)</span>
            <select
              value={e.quoteId ?? ''}
              onChange={(x) => set({ quoteId: x.target.value || null })}
              className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px] outline-none focus:border-vert"
            >
              <option value="">Aucun</option>
              {quoteOptions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.number} · {q.clientName || 'Client non renseigné'}
                  {q.moveDate ? ` · ${formatDate(q.moveDate)}` : ''}
                </option>
              ))}
            </select>
          </label>
          <TextArea label="Remarque" rows={2} value={e.note} onChange={(x) => set({ note: x.target.value })} />
        </section>
    </>
  )

  // ---------------------------------------------------------------- étapes (nouvelle dépense)
  const [step, setStep] = useState(0)
  /** Partie de la fiche ouverte en modification (dépense existante) */
  const [editing, setEditing] = useState<'amount' | 'category' | 'payment' | 'details' | null>(null)
  const blocker = (i: number) =>
    STEPS[i]?.key === 'montant' && !(e.amount > 0) ? 'Indiquez le montant du ticket.' : STEPS[i]?.key === 'montant' && !e.date ? 'Indiquez la date du ticket.' : ''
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
  const current = STEPS[step] ?? STEPS[0]
  const quote = quotes.find((q) => q.id === e.quoteId)

  const dirty = isNew
    ? !!photo || e.amount > 0 || !!e.supplier.trim() || !!e.category || !!e.note.trim() || e.vatAmount !== null
    : !!photo || removePhoto || JSON.stringify(e) !== JSON.stringify(initial)
  const exitHref = isNew ? (initial.quoteId ? `#/devis/${initial.quoteId}` : '#/depenses') : backTarget().startsWith('#/depenses') ? '#/depenses' : backTarget()
  const guardedBack = (
    <GuardedBack
      href={exitHref}
      dirty={dirty}
      title={isNew ? 'Enregistrer la dépense ?' : 'Enregistrer les modifications ?'}
      message={isNew ? 'Le ticket n’est pas encore enregistré.' : 'Vous avez modifié cette dépense.'}
      saveLabel={isNew ? 'Enregistrer la dépense' : 'Enregistrer'}
      onSave={() => save(false)}
      onDiscard={async () => undefined}
    />
  )

  const zoomView = zoom && photoUrl && (
    <button type="button" className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-2" onClick={() => setZoom(false)} aria-label="Fermer la photo">
      <img src={photoUrl} alt="Photo du ticket" className="max-h-full max-w-full object-contain" />
    </button>
  )

  if (isNew)
    return (
      <>
        <Header title="Nouveau ticket" subtitle={`Étape ${step + 1} sur ${STEPS.length} · ${current.label}`} left={guardedBack} />
        <StepProgress steps={STEPS} step={step} onGo={go} />
        <main className="mx-auto max-w-3xl space-y-3 p-3 pb-36">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(x) => void onFile(x.target.files?.[0])} />
          <h2 className="px-1 pt-1 font-titre text-2xl text-vert">{current.label}</h2>
          {current.key === 'photo' && (
            <>
              {photoBlock}
              {scanBox}
              <p className="px-1 text-sm text-encre/60">
                Facultatif mais conseillé : la photo sert de justificatif. Le montant, la date et le magasin sont lus sur le ticket quand c’est
                possible.
              </p>
            </>
          )}
          {current.key === 'montant' && amountBlock()}
          {current.key === 'categorie' && categoryBlock()}
          {current.key === 'paiement' && paymentBlock()}
          {current.key === 'details' && detailsBlock()}
          {current.key === 'resume' && (
            <>
              <StepPart title="Photo" onEdit={() => go(stepOf('photo'))}>
                {photoUrl ? (
                  <button type="button" onClick={() => setZoom(true)} aria-label="Agrandir la photo">
                    <img src={photoUrl} alt="Photo du ticket" className="max-h-40 rounded-xl object-contain" />
                  </button>
                ) : (
                  <Missing>Pas de photo</Missing>
                )}
              </StepPart>
              <StepPart title="Montant" onEdit={() => go(stepOf('montant'))}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
                  <Fact title="Montant TTC" value={<span className="text-vert tabular-nums">{formatCHF(e.amount)}</span>} sub={e.vatAmount ? `dont TVA ${formatCHF(e.vatAmount)}` : undefined} />
                  <Fact title="Date" value={formatDate(e.date)} />
                  <div className="col-span-2">
                    <Fact title="Fournisseur" value={e.supplier.trim() || <Missing>non indiqué</Missing>} />
                  </div>
                </div>
              </StepPart>
              <StepPart title="Catégorie" onEdit={() => go(stepOf('categorie'))}>
                <p>{e.category || <Missing>Aucune</Missing>}</p>
              </StepPart>
              <StepPart title="Payé avec" onEdit={() => go(stepOf('paiement'))}>
                <p>
                  {EXPENSE_PAYMENT_LABELS[e.payment]}
                  {e.payment === 'personal' && (
                    <span className="text-sm text-encre/60"> · {e.reimbursedAt ? `remboursé le ${formatDate(e.reimbursedAt)}` : 'à rembourser'}</span>
                  )}
                </p>
              </StepPart>
              <StepPart title="Détails" onEdit={() => go(stepOf('details'))}>
                <p>{quote ? `${quote.number} · ${quote.clientName || 'Client non renseigné'}` : <Missing>Aucun déménagement</Missing>}</p>
                {e.note.trim() && <p className="mt-1 text-sm whitespace-pre-line text-encre/70">{e.note.trim()}</p>}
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
                <Button className="flex-1 shadow-lg" disabled={!!busy} onClick={() => go(step + 1)}>
                  {busy || (step === LAST - 1 ? 'Voir le récapitulatif' : current.key === 'photo' && !hasPhoto ? 'Continuer sans photo' : 'Continuer')} <Icon name="chevron" size={18} />
                </Button>
              ) : (
                <Button className="flex-1 shadow-lg" disabled={!!busy} onClick={() => void onSave()}>
                  <Icon name="check" size={20} /> {busy || 'Enregistrer le ticket'}
                </Button>
              )}
            </div>
          </div>
        </div>
      {zoomView}
      </>
    )

  return (
    <>
      <Header title={e.supplier || 'Dépense'} subtitle={formatDate(e.date)} left={guardedBack} />
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(x) => void onFile(x.target.files?.[0])} />
      <PageColumns
        top={
          <>
            {err && <ErrorBox message={err} />}
            {photoBlock}
            {scanBox}
          </>
        }
        main={
          <>
            <section className={box}>
              <CompactSection title="Ticket" editing={editing === 'amount'} onEdit={() => setEditing('amount')} onDone={() => setEditing(null)} edit={amountBlock(false)}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
                  <Fact
                    title="Montant TTC"
                    value={<span className="text-vert tabular-nums">{formatCHF(e.amount)}</span>}
                    sub={e.vatAmount ? `dont TVA ${formatCHF(e.vatAmount)}` : 'TVA non indiquée'}
                  />
                  <Fact title="Date" value={formatDate(e.date)} />
                  <div className="col-span-2">
                    <Fact title="Fournisseur" value={e.supplier.trim() || <Missing>non indiqué</Missing>} />
                  </div>
                </div>
              </CompactSection>
            </section>

            <section className={`${box} divide-y divide-vert/10 py-3`}>
              <CompactSection title="Catégorie" editing={editing === 'category'} onEdit={() => setEditing('category')} onDone={() => setEditing(null)} edit={categoryBlock(false)}>
                {e.category ? <Tag>{e.category}</Tag> : <Missing>Aucune</Missing>}
              </CompactSection>
              <CompactSection title="Payé avec" editing={editing === 'payment'} onEdit={() => setEditing('payment')} onDone={() => setEditing(null)} edit={paymentBlock(false)}>
                <p className="font-medium">{EXPENSE_PAYMENT_LABELS[e.payment]}</p>
                {e.payment === 'personal' && (
                  <p className={`text-sm ${e.reimbursedAt ? 'text-vert' : 'text-amber-800'}`}>
                    {e.reimbursedAt ? `Remboursé le ${formatDate(e.reimbursedAt)}` : 'À rembourser'}
                  </p>
                )}
              </CompactSection>
            </section>

            <section className={box}>
              <CompactSection title="Détails" editing={editing === 'details'} onEdit={() => setEditing('details')} onDone={() => setEditing(null)} edit={detailsBlock(false)}>
                {quote ? (
                  <a href={`#/devis/${quote.id}`} className="font-semibold text-vert underline">
                    {quote.number} · {quote.clientName || 'Client non renseigné'}
                    {quote.moveDate ? ` · ${formatDate(quote.moveDate)}` : ''}
                  </a>
                ) : (
                  <Missing>Aucun déménagement lié</Missing>
                )}
                {e.note.trim() && <p className="mt-2 text-sm whitespace-pre-line text-encre/70">{e.note.trim()}</p>}
              </CompactSection>
            </section>
          </>
        }
        side={
          canDelete && (
            <Button variant="danger" className="w-full" onClick={() => void onDelete()} disabled={!!busy}>
              <Icon name="trash" size={20} /> Supprimer la dépense
            </Button>
          )
        }
      />

      {dirty && <div className="h-24" aria-hidden />}
      {dirty && (
        <div className="bottom-safe fixed inset-x-0 z-30 px-3">
          <div className="mx-auto max-w-3xl">
            <Button className="w-full shadow-lg" onClick={() => void onSave()} disabled={!!busy}>
              <Icon name="check" size={20} /> {busy || 'Enregistrer les modifications'}
            </Button>
          </div>
        </div>
      )}
      {zoomView}
    </>
  )
}
