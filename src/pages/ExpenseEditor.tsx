import { useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from '../App'
import { usePhotoUrl } from '../components/ExpenseBits'
import { BackLink, Header } from '../components/Header'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { NumberInput } from '../components/NumberInput'
import { ErrorBox } from '../components/QuoteCard'
import { Button, Field, TextArea } from '../components/ui'
import { data, dataMode } from '../data'
import { useData, useExpenses, useQuotes, useSettings } from '../data/hooks'
import { formatDate } from '../lib/format'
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
  return <Form initial={initial} isNew={isNew} back={back} />
}

const PAYMENTS: ExpensePayment[] = ['card', 'cash', 'transfer', 'personal']

function Form({ initial, isNew, back }: { initial: Expense; isNew: boolean; back: React.ReactNode }) {
  const session = useSession()
  const { settings } = useSettings()
  const { data: quotes } = useQuotes()
  const { data: all } = useExpenses()
  const [e, setE] = useState<Expense>(initial)
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [zoom, setZoom] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const storedUrl = usePhotoUrl(removePhoto ? null : e.photoPath)
  const localUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo])
  useEffect(() => () => void (localUrl && URL.revokeObjectURL(localUrl)), [localUrl])
  const photoUrl = localUrl ?? storedUrl
  const hasPhoto = !!photo || (!!e.photoPath && !removePhoto)

  const set = (patch: Partial<Expense>) => setE((x) => ({ ...x, ...patch }))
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
      setPhoto(await compressImage(file))
      setRemovePhoto(false)
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Photo illisible')
    } finally {
      setBusy('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function onSave() {
    if (!(e.amount > 0)) return setErr('Indiquez le montant du ticket.')
    if (!e.date) return setErr('Indiquez la date du ticket.')
    setErr('')
    try {
      let photoPath = removePhoto ? null : e.photoPath
      if (photo) {
        setBusy('Envoi de la photo…')
        photoPath = await data.uploadExpensePhoto(e.id, photo)
      }
      setBusy('Enregistrement…')
      const next: Expense = { ...e, photoPath, reimbursedAt: e.payment === 'personal' ? e.reimbursedAt : null }
      if (isNew) await data.createExpense(next)
      else await data.saveExpense(next)
      // ancienne photo remplacée ou retirée
      if (e.photoPath && e.photoPath !== photoPath) await data.removeExpensePhoto(e.photoPath).catch(() => undefined)
      navigate(isNew ? '/depenses' : backTarget().replace(/^#/, ''))
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Enregistrement impossible')
    } finally {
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

  return (
    <>
      <Header title={isNew ? 'Nouveau ticket' : e.supplier || 'Dépense'} subtitle={isNew ? undefined : formatDate(e.date)} left={back} />
      <main className="mx-auto max-w-3xl space-y-4 p-3 pb-28">
        {/* Photo */}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(x) => void onFile(x.target.files?.[0])} />
        {hasPhoto && photoUrl ? (
          <div className="relative overflow-hidden rounded-2xl bg-encre/5 shadow-sm ring-1 ring-vert/10">
            <button type="button" className="block w-full" onClick={() => setZoom(true)} aria-label="Agrandir la photo">
              <img src={photoUrl} alt="Photo du ticket" className="mx-auto max-h-72 w-full object-contain" />
            </button>
            <div className="absolute right-2 bottom-2 flex gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} className="min-h-10 rounded-full bg-white/95 px-3 text-sm font-semibold text-vert shadow">
                Remplacer
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhoto(null)
                  setRemovePhoto(true)
                }}
                className="min-h-10 rounded-full bg-white/95 px-3 text-sm font-semibold text-red-700 shadow"
              >
                Retirer
              </button>
            </div>
          </div>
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

        {/* Montant et date */}
        <section className="grid grid-cols-2 gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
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
          <datalist id="expense-suppliers">
            {suppliers.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </section>

        {/* Catégorie */}
        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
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

        {/* Paiement */}
        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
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

        {/* Détails */}
        <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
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
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-encre/70">TVA indiquée sur le ticket (facultatif)</span>
            <NumberInput
              value={e.vatAmount ?? 0}
              onChange={(n) => set({ vatAmount: n > 0 ? n : null })}
              placeholder="0.00"
              aria-label="TVA"
            />
          </label>
          <TextArea label="Remarque" rows={2} value={e.note} onChange={(x) => set({ note: x.target.value })} />
        </section>

        {err && <ErrorBox message={err} />}

        {canDelete && (
          <Button variant="danger" className="w-full" onClick={() => void onDelete()} disabled={!!busy}>
            <Icon name="trash" size={20} /> Supprimer la dépense
          </Button>
        )}
      </main>

      {/* Enregistrer, toujours visible au-dessus de la barre d'onglets */}
      <div className="bottom-safe fixed inset-x-0 z-30 px-3">
        <div className="mx-auto max-w-3xl">
          <Button className="w-full shadow-lg" onClick={() => void onSave()} disabled={!!busy}>
            <Icon name="check" size={20} /> {busy || (isNew ? 'Enregistrer le ticket' : 'Enregistrer')}
          </Button>
        </div>
      </div>

      {zoom && photoUrl && (
        <button type="button" className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-2" onClick={() => setZoom(false)} aria-label="Fermer la photo">
          <img src={photoUrl} alt="Photo du ticket" className="max-h-full max-w-full object-contain" />
        </button>
      )}
    </>
  )
}
