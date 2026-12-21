import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSession } from '../App'
import { BackLink, Header } from '../components/Header'
import { Icon } from '../components/Icons'
import { today } from '../components/InvoiceBits'
import { ErrorBox } from '../components/QuoteCard'
import { Button, Field, TextArea } from '../components/ui'
import { data, dataMode } from '../data'
import { useData, useQuotes, useSettings } from '../data/hooks'
import { formatDate } from '../lib/format'
import { entryProblem, formatMinutes, workedMinutes } from '../lib/hours'
import { DEFAULT_START } from '../lib/planning'
import { backTarget, navigate } from '../router'
import type { WorkEntry } from '../types'

/** `id` : identifiant de la saisie, ou « nouveau » (options `?date=yyyy-mm-dd&devis=<id>`). */
export default function HoursEditor({ id }: { id: string }) {
  const isNew = id.startsWith('nouveau')
  const params = new URLSearchParams(id.split('?')[1] ?? '')
  const { data: existing, loading, error } = useData(() => (isNew ? Promise.resolve(null) : data.getWorkEntry(id)), null as WorkEntry | null, [id])
  const back = <BackLink href={backTarget()} />

  if (error) return <><Header title="Heures" left={back} /><main className="p-3"><ErrorBox message={error} /></main></>
  if (isNew)
    return (
      <Form
        isNew
        back={back}
        initial={{
          id: '',
          date: params.get('date') || today(),
          employeeId: '',
          employeeName: '',
          start: '',
          end: '',
          breakMinutes: 0,
          quoteId: params.get('devis'),
          note: '',
          createdBy: null,
          createdAt: '',
          updatedAt: '',
        }}
      />
    )
  if (!existing) {
    if (!loading)
      return (
        <>
          <Header title="Saisie introuvable" left={back} />
          <main className="mx-auto max-w-3xl p-4 text-encre/60">Cette saisie n’existe pas ou a été supprimée.</main>
        </>
      )
    return <Header title="Chargement…" left={back} />
  }
  return <Form isNew={false} back={back} initial={existing} />
}

/** Identifiant d'une personne saisie à la main (absente de la liste Équipe) */
const freeId = (name: string) => `libre:${name.trim().toLowerCase()}`

function Form({ initial, isNew, back }: { initial: WorkEntry; isNew: boolean; back: ReactNode }) {
  const session = useSession()
  const { settings } = useSettings()
  const { data: quotes } = useQuotes()
  const [e, setE] = useState<WorkEntry>(initial)
  const [picked, setPicked] = useState<string[]>(initial.employeeId ? [initial.employeeId] : [])
  const [other, setOther] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [startTouched, setStartTouched] = useState(!isNew)

  const isOwner = session.member.role === 'owner'
  const canEdit = isNew || isOwner || dataMode === 'demo' || e.createdBy === session.userId
  const active = settings.employees.filter((x) => x.active && x.name.trim())
  const choices = useMemo(() => {
    const list = active.map((x) => ({ id: x.id, name: x.name.trim() }))
    // Saisie existante d'une personne retirée ou désactivée : on la garde visible
    if (!isNew && e.employeeId && !list.some((x) => x.id === e.employeeId) && !e.employeeId.startsWith('libre:'))
      list.push({ id: e.employeeId, name: e.employeeName })
    return list
  }, [active, isNew, e.employeeId, e.employeeName])

  // Devis proposés : acceptés (les plus proches de la date d'abord), plus celui déjà lié
  const quoteOptions = useMemo(
    () =>
      quotes
        .filter((q) => q.status === 'accepte' || q.id === e.quoteId)
        .sort((a, b) => Number(b.moveDate === e.date) - Number(a.moveDate === e.date) || b.moveDate.localeCompare(a.moveDate)),
    [quotes, e.quoteId, e.date],
  )
  const linked = quotes.find((q) => q.id === e.quoteId)

  // Heure de début proposée : celle du rendez-vous du devis, sinon 08:00
  useEffect(() => {
    if (startTouched) return
    setE((cur) => ({ ...cur, start: linked?.moveTime || DEFAULT_START }))
  }, [linked?.moveTime, startTouched])

  const set = <K extends keyof WorkEntry>(k: K, v: WorkEntry[K]) => setE((cur) => ({ ...cur, [k]: v }))
  const minutes = workedMinutes(e)
  const people = [
    ...choices.filter((c) => picked.includes(c.id)),
    ...(isNew && other.trim() ? [{ id: freeId(other), name: other.trim() }] : []),
  ]
  const editingFree = !isNew && e.employeeId.startsWith('libre:')

  function toggle(id: string) {
    if (!isNew) return setPicked([id])
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  }

  async function onSave() {
    setErr('')
    const problem = entryProblem(e)
    if (problem) return setErr(problem)
    setBusy('Enregistrement…')
    try {
      if (isNew) {
        if (people.length === 0) throw new Error('Choisissez au moins une personne.')
        const base = { date: e.date, start: e.start, end: e.end, breakMinutes: e.breakMinutes, quoteId: e.quoteId, note: e.note.trim() }
        await data.createWorkEntries(people.map((p) => ({ ...base, employeeId: p.id, employeeName: p.name })))
      } else {
        const person = editingFree ? { id: e.employeeId, name: e.employeeName } : choices.find((c) => c.id === picked[0])
        if (!person?.name.trim()) throw new Error('Choisissez la personne.')
        await data.saveWorkEntry({ ...e, employeeId: person.id, employeeName: person.name.trim(), note: e.note.trim() })
      }
      navigate('/heures')
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Enregistrement impossible')
      setBusy('')
    }
  }

  async function onDelete() {
    if (!confirm(`Supprimer les heures de ${e.employeeName} du ${formatDate(e.date)} ?`)) return
    setBusy('Suppression…')
    try {
      await data.deleteWorkEntry(e.id)
      navigate('/heures')
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Suppression impossible')
      setBusy('')
    }
  }

  const title = isNew ? 'Saisir des heures' : e.employeeName || 'Heures'

  return (
    <>
      <Header title={title} subtitle={isNew ? undefined : formatDate(e.date)} left={back} />
      <main className="mx-auto max-w-3xl space-y-3 p-3 pb-32">
        {!canEdit && (
          <p className="rounded-2xl bg-amber-100 p-3 text-sm text-amber-900">
            Seuls le patron et la personne qui a saisi ces heures peuvent les modifier.
          </p>
        )}
        <fieldset disabled={!canEdit || !!busy} className="space-y-3">
          <section className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-vert/10">
            <h2 className="mb-2 font-semibold text-vert">{isNew ? 'Qui a travaillé ?' : 'Personne'}</h2>
            {editingFree ? (
              <Field label="Nom" value={e.employeeName} onChange={(ev) => set('employeeName', ev.target.value)} />
            ) : (
              <>
                {choices.length === 0 && (
                  <p className="mb-2 text-sm text-encre/60">
                    Aucun employé dans la liste.{' '}
                    {isOwner ? (
                      <a className="font-semibold text-vert underline" href="#/parametres/equipe">
                        Ajouter l’équipe
                      </a>
                    ) : (
                      'Le patron peut ajouter l’équipe dans Réglages → Équipe.'
                    )}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {choices.map((c) => {
                    const on = picked.includes(c.id)
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(c.id)}
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ring-1 ${
                          on ? 'bg-vert text-creme-2 ring-vert' : 'bg-creme-2 text-vert ring-vert/20 hover:bg-creme'
                        }`}
                      >
                        {on && <Icon name="check" size={16} />} {c.name}
                      </button>
                    )
                  })}
                </div>
                {isNew && (
                  <Field
                    className="mt-3"
                    label="Autre personne (extra, intérimaire…)"
                    placeholder="Prénom et nom"
                    value={other}
                    onChange={(ev) => setOther(ev.target.value)}
                  />
                )}
                {isNew && people.length > 1 && (
                  <p className="mt-2 text-sm text-encre/60">Une saisie identique sera créée pour chacune des {people.length} personnes.</p>
                )}
              </>
            )}
          </section>

          <section className="space-y-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-vert/10">
            <Field label="Date" type="date" value={e.date} onChange={(ev) => set('date', ev.target.value)} />
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Début"
                type="time"
                value={e.start}
                onChange={(ev) => {
                  setStartTouched(true)
                  set('start', ev.target.value)
                }}
              />
              <Field label="Fin" type="time" value={e.end} onChange={(ev) => set('end', ev.target.value)} />
            </div>
            <div>
              <span className="mb-1 block text-sm font-medium text-encre/70">Pause (non payée)</span>
              <div className="flex flex-wrap gap-2">
                {[0, 15, 30, 45, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={e.breakMinutes === m}
                    onClick={() => set('breakMinutes', m)}
                    className={`min-h-11 rounded-full px-4 text-sm font-semibold ring-1 ${
                      e.breakMinutes === m ? 'bg-vert text-creme-2 ring-vert' : 'bg-creme-2 text-vert ring-vert/20 hover:bg-creme'
                    }`}
                  >
                    {m === 0 ? 'Aucune' : `${m} min`}
                  </button>
                ))}
                <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={5}
                    aria-label="Pause en minutes"
                    className="min-h-11 w-20 rounded-xl border border-vert/20 bg-creme-2 px-2 text-[16px]"
                    value={e.breakMinutes}
                    onChange={(ev) => set('breakMinutes', Math.max(0, Math.round(Number(ev.target.value) || 0)))}
                  />
                  min
                </label>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-creme px-3 py-2">
              <span className="text-sm font-medium text-encre/70">Total {people.length > 1 ? 'par personne' : ''}</span>
              <span className="font-titre text-xl text-vert">{formatMinutes(minutes)}</span>
            </div>
          </section>

          <section className="space-y-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-vert/10">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-encre/70">Déménagement (facultatif)</span>
              <select
                className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px]"
                value={e.quoteId ?? ''}
                onChange={(ev) => set('quoteId', ev.target.value || null)}
              >
                <option value="">— Aucun (dépôt, entretien…) —</option>
                {quoteOptions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.number} · {q.clientName || 'sans nom'}
                    {q.moveDate ? ` · ${formatDate(q.moveDate)}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <TextArea label="Remarque" rows={2} value={e.note} placeholder="Ex. : chargement la veille, heures sup. demandées par le client…" onChange={(ev) => set('note', ev.target.value)} />
          </section>
        </fieldset>

        {!isNew && canEdit && (
          <Button variant="ghost" className="w-full text-red-700" onClick={() => void onDelete()} disabled={!!busy}>
            <Icon name="trash" size={20} /> Supprimer cette saisie
          </Button>
        )}
      </main>

      {canEdit && (
        <div className="bottom-safe fixed inset-x-0 z-30 px-3">
          <div className="mx-auto max-w-3xl space-y-2">
            {err && <p className="rounded-2xl bg-red-100 p-3 text-sm text-red-800 shadow-lg" role="alert">{err}</p>}
            <Button className="w-full shadow-lg" onClick={() => void onSave()} disabled={!!busy}>
              <Icon name="check" size={20} /> {busy || (isNew && people.length > 1 ? `Enregistrer pour ${people.length} personnes` : 'Enregistrer')}
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
