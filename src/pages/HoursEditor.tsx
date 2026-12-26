import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSession } from '../App'
import { BackLink, Header } from '../components/Header'
import { Icon } from '../components/Icons'
import { GuardedBack } from '../components/LeaveGuard'
import { box, Fact, PageColumns, Tag } from '../components/Overview'
import { CompactSection, Missing } from '../components/QuoteFields'
import { StepPart, StepProgress } from '../components/Steps'
import { today } from '../components/InvoiceBits'
import { ErrorBox } from '../components/QuoteCard'
import { Button, Field, TextArea } from '../components/ui'
import { data, dataMode } from '../data'
import { useData, useQuotes, useSettings } from '../data/hooks'
import { formatDate } from '../lib/format'
import { duplicateWork, entryProblem, formatMinutes, workedMinutes } from '../lib/hours'
import { workTimesFromQuote } from '../lib/planning'
import { uid } from '../lib/id'
import { backTarget, navigate } from '../router'
import type { Quote, WorkEntry } from '../types'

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

const CARD = 'rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10'

const STEPS = [
  { key: 'personnes', label: 'Personnes' },
  { key: 'demenagement', label: 'Déménagement' },
  { key: 'horaire', label: 'Horaire' },
  { key: 'remarque', label: 'Remarque' },
  { key: 'resume', label: 'Récapitulatif' },
] as const
const LAST = STEPS.length - 1
const stepOf = (key: (typeof STEPS)[number]['key']) => STEPS.findIndex((s) => s.key === key)

/** Identifiant d'une personne saisie à la main (absente de la liste Équipe) */
const freeId = (name: string) => `libre:${name.trim().toLowerCase()}`

function Form({ initial, isNew, back }: { initial: WorkEntry; isNew: boolean; back: ReactNode }) {
  const session = useSession()
  const { settings, reload: reloadSettings } = useSettings()
  const { data: quotes } = useQuotes()
  const [e, setE] = useState<WorkEntry>(initial)
  const [picked, setPicked] = useState<string[]>(initial.employeeId ? [initial.employeeId] : [])
  /** Personnes ajoutées pendant la saisie (hors équipe enregistrée) */
  const [extras, setExtras] = useState<{ id: string; name: string }[]>([])
  const [newName, setNewName] = useState<string | null>(null)
  /** Horaire saisi à la main ; sinon il suit le devis lié */
  const [manual, setManual] = useState(!isNew)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')

  const isOwner = session.member.role === 'owner'
  const canEdit = isNew || isOwner || dataMode === 'demo' || e.createdBy === session.userId
  const active = settings.employees.filter((x) => x.active && x.name.trim())
  const choices = useMemo(() => {
    const list = active.map((x) => ({ id: x.id, name: x.name.trim() }))
    // Saisie existante d'une personne retirée ou désactivée : on la garde visible
    if (!isNew && e.employeeId && !list.some((x) => x.id === e.employeeId) && !e.employeeId.startsWith('libre:'))
      list.push({ id: e.employeeId, name: e.employeeName })
    for (const x of extras) if (!list.some((c) => c.id === x.id)) list.push(x)
    return list
  }, [active, isNew, e.employeeId, e.employeeName, extras])

  // Devis proposés : acceptés (les plus proches de la date d'abord), plus celui déjà lié
  const quoteOptions = useMemo(
    () =>
      quotes
        .filter((q) => q.status === 'accepte' || q.id === e.quoteId)
        .sort((a, b) => Number(b.moveDate === e.date) - Number(a.moveDate === e.date) || b.moveDate.localeCompare(a.moveDate)),
    [quotes, e.quoteId, e.date],
  )
  const linked = quotes.find((q) => q.id === e.quoteId)

  // Devis lié : son horaire (date, début, durée) sert de base, sauf horaire modifié à la main
  const { data: fullQuote } = useData(() => (e.quoteId ? data.getQuote(e.quoteId) : Promise.resolve(null)), null as Quote | null, [e.quoteId])
  const fromQuote = fullQuote && fullQuote.id === e.quoteId ? workTimesFromQuote(fullQuote) : null
  useEffect(() => {
    if (manual || !fromQuote) return
    setE((cur) =>
      cur.date === (fromQuote.date || cur.date) && cur.start === fromQuote.start && cur.end === fromQuote.end && cur.breakMinutes === 0
        ? cur
        : { ...cur, date: fromQuote.date || cur.date, start: fromQuote.start, end: fromQuote.end, breakMinutes: 0 },
    )
  }, [manual, fromQuote?.date, fromQuote?.start, fromQuote?.end]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof WorkEntry>(k: K, v: WorkEntry[K]) => setE((cur) => ({ ...cur, [k]: v }))
  const minutes = workedMinutes(e)
  const people = choices.filter((c) => picked.includes(c.id))
  const showTimes = manual || !e.quoteId

  /** Nouvel employé : le patron l'ajoute à l'équipe (menu → Employés) ; sinon, seulement pour cette saisie. */
  async function addPerson() {
    const name = (newName ?? '').trim()
    if (!name) return
    const known = choices.find((c) => c.name.toLowerCase() === name.toLowerCase())
    if (known) {
      setPicked((cur) => (isNew ? [...new Set([...cur, known.id])] : [known.id]))
      setNewName(null)
      return
    }
    let person = { id: freeId(name), name }
    if (isOwner || dataMode === 'demo') {
      try {
        const id = uid()
        await data.saveSettings({ ...settings, employees: [...settings.employees, { id, name, active: true }] })
        person = { id, name }
        reloadSettings()
      } catch (x) {
        setErr(`Employé non ajouté à l’équipe : ${x instanceof Error ? x.message : 'erreur'}`)
      }
    }
    setExtras((cur) => [...cur, person])
    setPicked((cur) => (isNew ? [...cur, person.id] : [person.id]))
    setNewName(null)
  }
  const editingFree = !isNew && e.employeeId.startsWith('libre:')
  const linkedLabel = linked ? `${linked.number} · ${linked.clientName || 'sans nom'}` : ''

  function toggle(id: string) {
    if (!isNew) return setPicked([id])
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  }

  /** Enregistre ; `leave` : revient ensuite à la liste des heures */
  async function save(leave: boolean) {
    const problem = entryProblem(e)
    if (problem) throw new Error(problem)
    setBusy('Enregistrement…')
    try {
      if (isNew) {
        if (people.length === 0) throw new Error('Choisissez au moins une personne.')
        const base = { date: e.date, start: e.start, end: e.end, breakMinutes: e.breakMinutes, quoteId: e.quoteId, note: e.note.trim() }
        const entries = people.map((p) => ({ ...base, id: '', employeeId: p.id, employeeName: p.name }))
        // même personne déjà saisie sur ce devis ce jour-là : refus avant d'écrire (la base le refuse aussi)
        const dup = e.quoteId ? duplicateWork(entries, await data.listQuoteWorkEntries(e.quoteId)) : null
        if (dup) throw new Error(dup)
        await data.createWorkEntries(entries.map(({ id: _id, ...x }) => x))
      } else {
        const person = editingFree ? { id: e.employeeId, name: e.employeeName } : choices.find((c) => c.id === picked[0])
        if (!person?.name.trim()) throw new Error('Choisissez la personne.')
        const next = { ...e, employeeId: person.id, employeeName: person.name.trim(), note: e.note.trim() }
        const dup = e.quoteId ? duplicateWork([next], await data.listQuoteWorkEntries(e.quoteId)) : null
        if (dup) throw new Error(dup)
        await data.saveWorkEntry(next)
      }
    } finally {
      setBusy('')
    }
    if (leave) navigate('/heures')
  }

  async function onSave() {
    setErr('')
    try {
      await save(true)
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Enregistrement impossible')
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

  const peopleBlock = (
      <>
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
                      'Le patron peut ajouter l’équipe dans menu → Employés.'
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
                {newName === null ? (
                  <button
                    type="button"
                    onClick={() => setNewName('')}
                    className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold border border-dashed border-vert/40 text-vert hover:bg-creme"
                  >
                    <Icon name="plus" size={16} /> Nouvel employé
                  </button>
                ) : (
                  <div className="mt-3 flex items-end gap-2">
                    <Field
                      className="flex-1"
                      label="Nouvel employé"
                      placeholder="Prénom et nom"
                      autoFocus
                      value={newName}
                      onChange={(ev) => setNewName(ev.target.value)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter') {
                          ev.preventDefault()
                          void addPerson()
                        }
                      }}
                    />
                    <Button onClick={() => void addPerson()} disabled={!newName.trim()}>
                      Ajouter
                    </Button>
                  </div>
                )}
                {newName !== null && (
                  <p className="mt-1 text-xs text-encre/60">
                    {isOwner || dataMode === 'demo'
                      ? 'Ajouté aussi à l’équipe (menu → Employés).'
                      : 'Ajouté pour cette saisie seulement ; le patron peut l’ajouter à l’équipe.'}
                  </p>
                )}
                {isNew && people.length > 1 && (
                  <p className="mt-2 text-sm text-encre/60">Une saisie identique sera créée pour chacune des {people.length} personnes.</p>
                )}
              </>
            )}
      </>
    )
  const quoteBlock = (
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-encre/70">Déménagement</span>
              <select
                className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px]"
                value={e.quoteId ?? ''}
                onChange={(ev) => {
                  set('quoteId', ev.target.value || null)
                  // nouveau devis choisi : l'horaire repart de ce devis
                  if (ev.target.value) setManual(false)
                }}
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
  )
  const timesBlock = (
    <div className="space-y-3">
            {!showTimes && (
              <div className="rounded-xl bg-creme p-3">
                <p className="text-sm text-encre/70">Horaire selon le devis {linkedLabel}</p>
                {fromQuote ? (
                  <p className="mt-1 font-semibold">
                    {e.date ? formatDate(e.date) : 'Date à compléter'} · {e.start} – {e.end}
                    {!fromQuote.fromLines && <span className="block text-xs font-normal text-encre/60">Forfait sans heures dans le devis : 4 h par défaut.</span>}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-encre/60">Chargement du devis…</p>
                )}
                <button
                  type="button"
                  onClick={() => setManual(true)}
                  className="mt-2 min-h-11 rounded-xl px-3 text-sm font-semibold text-vert ring-1 ring-vert/20 hover:bg-white"
                >
                  Modifier l’horaire (heures réelles, pause…)
                </button>
              </div>
            )}

            {showTimes && (
              <>
                <Field label="Date" type="date" value={e.date} onChange={(ev) => set('date', ev.target.value)} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Début" type="time" value={e.start} onChange={(ev) => set('start', ev.target.value)} />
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
                {e.quoteId && fromQuote && (
                  <button type="button" onClick={() => setManual(false)} className="min-h-11 text-sm font-semibold text-vert underline">
                    Reprendre l’horaire du devis ({fromQuote.start} – {fromQuote.end})
                  </button>
                )}
              </>
            )}
            <div className="flex items-center justify-between rounded-xl bg-creme px-3 py-2">
              <span className="text-sm font-medium text-encre/70">Total {people.length > 1 ? 'par personne' : ''}</span>
              <span className="font-titre text-xl text-vert">{formatMinutes(minutes)}</span>
            </div>
    </div>
  )
  const noteBlock = (
            <TextArea label="Remarque" rows={2} value={e.note} placeholder="Ex. : chargement la veille, heures sup. demandées par le client…" onChange={(ev) => set('note', ev.target.value)} />
  )

  // ---------------------------------------------------------------- étapes (nouvelle saisie)
  const [step, setStep] = useState(0)
  const [editing, setEditing] = useState<'people' | 'times' | 'quote' | 'note' | null>(null)
  const blocker = (i: number): string => {
    const key = STEPS[i]?.key
    if (key === 'personnes' && people.length === 0) return 'Choisissez au moins une personne.'
    if (key === 'horaire') return entryProblem(e) ?? ''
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
  const current = STEPS[step] ?? STEPS[0]

  const dirty = isNew
    ? picked.length > 0 || !!e.quoteId !== !!initial.quoteId || !!e.note.trim() || !!e.start || !!e.end
    : JSON.stringify(e) !== JSON.stringify(initial) || (picked[0] ?? '') !== initial.employeeId
  const guardedBack = canEdit ? (
    <GuardedBack
      href={backTarget()}
      dirty={dirty}
      title={isNew ? 'Enregistrer ces heures ?' : 'Enregistrer les modifications ?'}
      message={isNew ? 'Les heures ne sont pas encore enregistrées.' : 'Vous avez modifié cette saisie.'}
      saveLabel="Enregistrer"
      onSave={() => save(false)}
      onDiscard={async () => undefined}
    />
  ) : (
    back
  )
  const errBar = err && (
    <p className="rounded-2xl bg-red-100 p-3 text-sm text-red-800 shadow-lg" role="alert">
      {err}
    </p>
  )
  const timeLabel = e.start && e.end ? `${e.start} – ${e.end}` : '—'

  if (isNew)
    return (
      <>
        <Header title="Saisir des heures" subtitle={`Étape ${step + 1} sur ${STEPS.length} · ${current.label}`} left={guardedBack} />
        <StepProgress steps={STEPS} step={step} onGo={go} />
        <main className="mx-auto max-w-3xl space-y-3 p-3 pb-36">
          <h2 className="px-1 pt-1 font-titre text-2xl text-vert">{current.label}</h2>
          <fieldset disabled={!!busy} className="space-y-3">
            {current.key === 'personnes' && <section className={CARD}>{peopleBlock}</section>}
            {current.key === 'demenagement' && (
              <section className={CARD}>
                {quoteBlock}
                <p className="mt-2 text-xs text-encre/50">Avec un déménagement, l’horaire prévu dans le devis est repris (modifiable à l’étape suivante).</p>
              </section>
            )}
            {current.key === 'horaire' && <section className={CARD}>{timesBlock}</section>}
            {current.key === 'remarque' && <section className={CARD}>{noteBlock}</section>}
            {current.key === 'resume' && (
              <>
                <StepPart title={people.length > 1 ? `Personnes (${people.length})` : 'Personne'} onEdit={() => go(stepOf('personnes'))}>
                  <div className="flex flex-wrap gap-1.5">
                    {people.map((x) => (
                      <Tag key={x.id} icon="users">
                        {x.name}
                      </Tag>
                    ))}
                  </div>
                </StepPart>
                <StepPart title="Déménagement" onEdit={() => go(stepOf('demenagement'))}>
                  <p>{linkedLabel || <Missing>Aucun (dépôt, entretien…)</Missing>}</p>
                </StepPart>
                <StepPart title="Horaire" onEdit={() => go(stepOf('horaire'))}>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
                    <Fact title={people.length > 1 ? 'Total par personne' : 'Total'} value={<span className="text-vert">{formatMinutes(minutes)}</span>} />
                    <Fact title="Date" value={formatDate(e.date)} />
                    <Fact title="Horaire" value={timeLabel} sub={e.breakMinutes ? `pause ${e.breakMinutes} min` : 'sans pause'} />
                  </div>
                </StepPart>
                <StepPart title="Remarque" onEdit={() => go(stepOf('remarque'))}>
                  {e.note.trim() ? <p className="whitespace-pre-line">{e.note.trim()}</p> : <Missing>Aucune</Missing>}
                </StepPart>
              </>
            )}
          </fieldset>
        </main>
        <div className="bottom-safe fixed inset-x-0 z-30 px-3">
          <div className="mx-auto max-w-3xl space-y-2">
            {errBar}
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
                <Button className="flex-1 shadow-lg" disabled={!!busy} onClick={() => void onSave()}>
                  <Icon name="check" size={20} /> {busy || (people.length > 1 ? `Enregistrer pour ${people.length} personnes` : 'Enregistrer')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </>
    )

  return (
    <>
      <Header title={e.employeeName || 'Heures'} subtitle={formatDate(e.date)} left={guardedBack} />
      <PageColumns
        top={
          !canEdit && (
            <p className="rounded-2xl bg-amber-100 p-3 text-sm text-amber-900">Seuls le patron et la personne qui a saisi ces heures peuvent les modifier.</p>
          )
        }
        main={
          <fieldset disabled={!!busy} className="min-w-0 space-y-3">
            <section className={box}>
              <CompactSection title="Heures" canEdit={canEdit} editing={editing === 'times'} onEdit={() => setEditing('times')} onDone={() => setEditing(null)} edit={timesBlock}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
                  <Fact title="Total" value={<span className="text-2xl text-vert">{formatMinutes(minutes)}</span>} />
                  <Fact title="Date" value={formatDate(e.date)} />
                  <Fact title="Horaire" value={timeLabel} sub={e.breakMinutes ? `pause ${e.breakMinutes} min` : 'sans pause'} />
                </div>
              </CompactSection>
            </section>
            <section className={box}>
              <CompactSection title="Personne" canEdit={canEdit} editing={editing === 'people'} onEdit={() => setEditing('people')} onDone={() => setEditing(null)} edit={peopleBlock}>
                <p className="text-lg font-bold">{(editingFree ? e.employeeName : people[0]?.name) || <Missing>à choisir</Missing>}</p>
              </CompactSection>
            </section>
            <section className={`${box} divide-y divide-vert/10 py-3`}>
              <CompactSection title="Déménagement" canEdit={canEdit} editing={editing === 'quote'} onEdit={() => setEditing('quote')} onDone={() => setEditing(null)} edit={quoteBlock}>
                {linked ? (
                  <a href={`#/devis/${linked.id}`} className="font-semibold text-vert underline">
                    {linkedLabel}
                    {linked.moveDate ? ` · ${formatDate(linked.moveDate)}` : ''}
                  </a>
                ) : (
                  <Missing>Aucun (dépôt, entretien…)</Missing>
                )}
              </CompactSection>
              <CompactSection title="Remarque" canEdit={canEdit} editing={editing === 'note'} onEdit={() => setEditing('note')} onDone={() => setEditing(null)} edit={noteBlock}>
                {e.note.trim() ? <p className="whitespace-pre-line">{e.note.trim()}</p> : <Missing>Aucune</Missing>}
              </CompactSection>
            </section>
          </fieldset>
        }
        side={
          canEdit && (
            <Button variant="danger" className="w-full" onClick={() => void onDelete()} disabled={!!busy}>
              <Icon name="trash" size={20} /> Supprimer cette saisie
            </Button>
          )
        }
      />
      {canEdit && (dirty || err) && (
        <>
          <div className="h-24" aria-hidden />
          <div className="bottom-safe fixed inset-x-0 z-30 px-3">
            <div className="mx-auto max-w-3xl space-y-2">
              {errBar}
              {dirty && (
                <Button className="w-full shadow-lg" onClick={() => void onSave()} disabled={!!busy}>
                  <Icon name="check" size={20} /> {busy || 'Enregistrer les modifications'}
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}
