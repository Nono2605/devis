import { useMemo, useRef, useState } from 'react'
import { useSession } from '../App'
import { BackLink, Header, HeaderAction } from '../components/Header'
import { Icon } from '../components/Icons'
import { ErrorBox } from '../components/QuoteCard'
import { Button, Field, Sheet, Toggle } from '../components/ui'
import { GuardedBack } from '../components/LeaveGuard'
import { box, ClientCard, contactChip, Fact, label, PageColumns } from '../components/Overview'
import { CompactSection, Missing } from '../components/QuoteFields'
import { today } from '../components/InvoiceBits'
import { data, dataMode } from '../data'
import { useData, useSettings } from '../data/hooks'
import { DOC_ACCEPT, docFileProblem, formatBytes } from '../lib/employeeDocs'
import { formatDate } from '../lib/format'
import { byDateDesc, formatMinutes, sumMinutes, weekStart, workedMinutes } from '../lib/hours'
import { uid } from '../lib/id'
import { whatsappUrl } from '../lib/phone'
import { navigate } from '../router'
import { EMPLOYEE_DOC_KINDS, employeeDocKindLabel, type Employee, type EmployeeDocKind, type EmployeeDocument, type WorkEntry } from '../types'

/** Patron (ou mode démo) : gère les employés et voit leurs documents */
function useCanManage(): boolean {
  const session = useSession()
  return session.member.role === 'owner' || dataMode === 'demo'
}

/** Documents (tous, ou d'un employé) : patron seulement, sinon liste vide sans requête */
function useEmployeeDocuments(canManage: boolean, employeeId?: string) {
  return useData(
    () => (canManage ? data.listEmployeeDocuments(employeeId) : Promise.resolve([] as EmployeeDocument[])),
    [] as EmployeeDocument[],
    [canManage, employeeId],
  )
}

export default function EmployeesList() {
  const canManage = useCanManage()
  const { settings, loading, error, reload } = useSettings()
  const docs = useEmployeeDocuments(canManage)
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of docs.data) m.set(d.employeeId, (m.get(d.employeeId) ?? 0) + 1)
    return m
  }, [docs.data])
  const sorted = [...settings.employees].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const active = sorted.filter((e) => e.active)
  const inactive = sorted.filter((e) => !e.active)

  const row = (e: Employee) => {
    const n = counts.get(e.id) ?? 0
    return (
      <li key={e.id}>
        <a href={`#/employes/${encodeURIComponent(e.id)}`} className="flex min-h-14 items-center justify-between gap-2 px-4 py-2 active:bg-creme">
          <span className="min-w-0">
            <span className="block truncate font-semibold">{e.name.trim() || 'Sans nom'}</span>
            <span className="block truncate text-sm text-encre/60">
              {[e.role?.trim(), e.phone?.trim(), canManage && n > 0 ? `${n} document${n > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || '—'}
            </span>
          </span>
          <span aria-hidden className="text-encre/30">
            ›
          </span>
        </a>
      </li>
    )
  }

  return (
    <>
      <Header
        title="Employés"
        right={
          canManage ? (
            <HeaderAction onClick={() => navigate('/employes/nouveau')}>
              <Icon name="plus" size={18} /> Nouveau
            </HeaderAction>
          ) : undefined
        }
      />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {docs.error && <ErrorBox message={docs.error} onRetry={docs.reload} />}
        {loading && settings.employees.length === 0 ? (
          <p className="p-6 text-center text-encre/50">Chargement…</p>
        ) : settings.employees.length === 0 ? (
          <p className="rounded-2xl bg-white p-8 text-center text-encre/60">
            Aucun employé pour l’instant.{canManage ? ' Touchez « Nouveau » pour en ajouter un.' : ''}
          </p>
        ) : (
          <>
            {active.length > 0 && (
              <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-vert/10">{active.map(row)}</ul>
            )}
            {inactive.length > 0 && (
              <>
                <h2 className="px-1 pt-2 text-sm font-semibold text-encre/60">Inactifs (plus proposés pour les heures)</h2>
                <ul className="divide-y divide-vert/10 overflow-hidden rounded-2xl bg-white opacity-80 shadow-sm ring-1 ring-vert/10">
                  {inactive.map(row)}
                </ul>
              </>
            )}
          </>
        )}
        {canManage && (
          <p className="px-1 text-xs text-encre/50">
            Les documents (contrat, assurance, fiches de salaire…) sont visibles par le patron seulement.
          </p>
        )}
      </main>
    </>
  )
}

/** Fiche d'un employé : coordonnées, actif ou non, documents. `id` : identifiant, ou « nouveau ». */
export function EmployeeDetail({ id }: { id: string }) {
  const isNew = id === 'nouveau'
  const canManage = useCanManage()
  const { settings, loading, reload } = useSettings()
  const stored = settings.employees.find((e) => e.id === id)

  if (loading && !stored) return <Header title="Employé" left={<BackLink href="#/employes" />} />
  if (!isNew && !stored)
    return (
      <>
        <Header title="Employé" left={<BackLink href="#/employes" />} />
        <main className="mx-auto max-w-3xl p-3">
          <p className="rounded-2xl bg-white p-8 text-center text-encre/60">Employé introuvable (retiré de la liste ?).</p>
        </main>
      </>
    )
  return <EmployeeForm key={id} initial={stored ?? { id: uid(), name: '', active: true }} isNew={isNew} canManage={canManage} reload={reload} />
}

function EmployeeForm({ initial, isNew, canManage, reload }: { initial: Employee; isNew: boolean; canManage: boolean; reload: () => void }) {
  const { settings } = useSettings()
  /** Dernière version enregistrée (sert à savoir s'il reste des modifications) */
  const [base, setBase] = useState<Employee>(initial)
  const [e, setE] = useState<Employee>(initial)
  const [editing, setEditing] = useState(isNew)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const docs = useEmployeeDocuments(canManage && !isNew, initial.id)
  const work = useData(() => (isNew ? Promise.resolve([] as WorkEntry[]) : data.listWorkEntries()), [] as WorkEntry[], [isNew])
  const set = <K extends keyof Employee>(k: K, v: Employee[K]) => {
    setErr('')
    setE((cur) => ({ ...cur, [k]: v }))
  }
  const dirty = JSON.stringify(e) !== JSON.stringify(base)

  /** Enregistre ; lève une erreur si la saisie n'est pas valable */
  async function save() {
    const name = e.name.trim()
    if (!name) throw new Error('Indiquez le prénom et le nom.')
    if (settings.employees.some((x) => x.id !== e.id && x.name.trim().toLowerCase() === name.toLowerCase())) throw new Error(`${name} est déjà dans la liste.`)
    const clean: Employee = { id: e.id, name, active: e.active }
    if (e.phone?.trim()) clean.phone = e.phone.trim()
    if (e.email?.trim()) clean.email = e.email.trim()
    if (e.role?.trim()) clean.role = e.role.trim()
    if (e.startDate) clean.startDate = e.startDate
    setBusy('Enregistrement…')
    try {
      const list = settings.employees.some((x) => x.id === e.id) ? settings.employees.map((x) => (x.id === e.id ? clean : x)) : [...settings.employees, clean]
      await data.saveSettings({ ...settings, employees: list })
      reload()
      setE(clean)
      setBase(clean)
    } finally {
      setBusy('')
    }
  }

  async function onCreate() {
    setErr('')
    try {
      await save()
      navigate(`/employes/${encodeURIComponent(e.id)}`)
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Enregistrement impossible')
    }
  }

  /** « Terminé » : enregistre s'il y a des modifications, puis referme */
  async function onDone() {
    setErr('')
    if (!dirty) return setEditing(false)
    try {
      await save()
      setEditing(false)
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Enregistrement impossible')
    }
  }

  async function onRemove() {
    if (docs.data.length > 0)
      return setErr(
        `${e.name} a ${docs.data.length} document${docs.data.length > 1 ? 's' : ''} : supprimez-les d’abord, ou désactivez plutôt cette personne (ses documents restent).`,
      )
    if (!confirm(`Retirer ${e.name || 'cet employé'} de la liste ? Les heures déjà saisies sont conservées.`)) return
    setBusy('Suppression…')
    try {
      await data.saveSettings({ ...settings, employees: settings.employees.filter((x) => x.id !== e.id) })
      reload()
      navigate('/employes')
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Suppression impossible')
      setBusy('')
    }
  }

  // Heures de la personne : semaine et mois en cours, dernières saisies
  const mine = useMemo(() => work.data.filter((w) => w.employeeId === initial.id).sort(byDateDesc), [work.data, initial.id])
  const now = today()
  const month = now.slice(0, 7)
  const monthMin = sumMinutes(mine.filter((w) => w.date.startsWith(month)))
  const weekMin = sumMinutes(mine.filter((w) => w.date >= weekStart(now) && w.date <= now))

  const phone = e.phone?.trim() ?? ''
  const email = e.email?.trim() ?? ''
  const errBox = err && (
    <p role="alert" className="rounded-2xl bg-red-100 p-3 text-sm text-red-800">
      {err}
    </p>
  )

  const fields = (
    <div className="space-y-3">
      <Field label="Prénom et nom" value={e.name} autoComplete="off" onChange={(ev) => set('name', ev.target.value)} />
      <Field label="Fonction (facultatif)" placeholder="ex. Déménageur, chauffeur" value={e.role ?? ''} onChange={(ev) => set('role', ev.target.value)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mobile (WhatsApp)" type="tel" inputMode="tel" autoComplete="off" value={e.phone ?? ''} onChange={(ev) => set('phone', ev.target.value)} />
        <Field label="E-mail" type="email" inputMode="email" autoComplete="off" value={e.email ?? ''} onChange={(ev) => set('email', ev.target.value)} />
      </div>
      <Field label="Date d’entrée (facultatif)" type="date" value={e.startDate ?? ''} onChange={(ev) => set('startDate', ev.target.value)} />
      <Toggle label={e.active ? 'Actif : proposé pour les heures' : 'Inactif : plus proposé pour les heures'} checked={e.active} onChange={(v) => set('active', v)} />
      {!isNew && errBox}
    </div>
  )

  const back = (
    <GuardedBack
      href="#/employes"
      dirty={canManage && dirty}
      title={isNew ? 'Enregistrer cet employé ?' : 'Enregistrer les modifications ?'}
      message={isNew ? 'L’employé n’est pas encore enregistré.' : 'Vous avez modifié cette fiche.'}
      saveLabel="Enregistrer"
      onSave={save}
      onDiscard={async () => undefined}
    />
  )

  if (isNew)
    return (
      <>
        <Header title="Nouvel employé" left={back} />
        <main className="mx-auto max-w-3xl space-y-3 p-3 pb-10">
          <fieldset disabled={!canManage || !!busy} className="space-y-3">
            <section className={box}>
              <h2 className={`${label} mb-3`}>Coordonnées</h2>
              {fields}
            </section>
            {errBox}
            <Button className="w-full" onClick={() => void onCreate()} disabled={!!busy}>
              <Icon name="check" size={20} /> {busy || 'Créer l’employé'}
            </Button>
          </fieldset>
          <p className="px-1 text-xs text-encre/50">Les documents (contrat, assurance…) s’ajoutent ensuite sur sa fiche.</p>
        </main>
      </>
    )

  return (
    <>
      <Header title={base.name || 'Employé'} subtitle={base.role} left={back} />
      <PageColumns
        top={
          <>
            {!canManage && (
              <p className="rounded-2xl bg-amber-100 p-3 text-sm text-amber-900">Seul le patron peut modifier les employés et voir leurs documents.</p>
            )}
            <section className={box}>
              <fieldset disabled={!!busy} className="min-w-0">
                <CompactSection title="Coordonnées" canEdit={canManage} editing={editing} onEdit={() => setEditing(true)} onDone={() => void onDone()} edit={fields}>
                  <ClientCard name={e.name.trim() || 'Sans nom'} lines={e.role?.trim() ? [e.role.trim()] : []} phone={phone} email={email} />
                  {phone && (
                    <a href={whatsappUrl(phone, '')} target="_blank" rel="noreferrer" className={`${contactChip} mt-2`}>
                      <span aria-hidden>💬</span> WhatsApp
                    </a>
                  )}
                  <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
                    <Fact title="Statut" value={e.active ? <span className="text-vert">Actif</span> : <span className="text-encre/50">Inactif</span>} sub={e.active ? 'proposé pour les heures' : 'plus proposé pour les heures'} />
                    <Fact title="Entrée" value={e.startDate ? formatDate(e.startDate) : <Missing>—</Missing>} />
                  </div>
                </CompactSection>
              </fieldset>
            </section>
          </>
        }
        main={
          <>
            <section className={box}>
              <div className="mb-3 flex min-h-9 items-center justify-between gap-2">
                <h2 className={label}>Heures</h2>
                <a href="#/heures" className="text-sm font-semibold text-vert underline">
                  Toutes les heures
                </a>
              </div>
              {work.error && <ErrorBox message={work.error} onRetry={work.reload} />}
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-10">
                <Fact title="Cette semaine" value={<span className="text-2xl text-vert">{formatMinutes(weekMin)}</span>} />
                <Fact title="Ce mois" value={<span className="text-2xl text-vert">{formatMinutes(monthMin)}</span>} />
              </div>
              {mine.length === 0 ? (
                <p className="mt-3 text-sm text-encre/60">{work.loading ? 'Chargement…' : 'Aucune heure saisie.'}</p>
              ) : (
                <ul className="mt-3 divide-y divide-vert/10 border-t border-vert/10">
                  {mine.slice(0, 5).map((w) => (
                    <li key={w.id}>
                      <a href={`#/heures/${w.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2">
                        <span className="min-w-0">
                          <span className="block font-semibold">{formatDate(w.date)}</span>
                          <span className="block truncate text-sm text-encre/60">
                            {w.start} – {w.end}
                            {w.note.trim() ? ` · ${w.note.trim()}` : ''}
                          </span>
                        </span>
                        <span className="shrink-0 font-bold text-vert">{formatMinutes(workedMinutes(w))}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {canManage && <DocumentsCard employee={base} docs={docs.data} error={docs.error} reload={docs.reload} />}
          </>
        }
        side={
          canManage && (
            <>
              {!editing && errBox}
              <Button variant="danger" className="w-full" onClick={() => void onRemove()} disabled={!!busy}>
                <Icon name="trash" size={20} /> Retirer de la liste
              </Button>
            </>
          )
        }
      />
    </>
  )
}

/** Ouvre un document dans un nouvel onglet (fenêtre ouverte tout de suite : sinon bloquée sur iPhone) */
async function openDocument(d: EmployeeDocument) {
  const w = window.open('', '_blank')
  try {
    let url = await data.employeeDocumentUrl(d.filePath)
    // mode démo : un lien data: ne s'ouvre pas dans un onglet, on passe par un lien blob:
    if (url.startsWith('data:')) url = URL.createObjectURL(await (await fetch(url)).blob())
    if (w) w.location.href = url
    else window.location.href = url
  } catch (x) {
    w?.close()
    alert(x instanceof Error ? x.message : 'Ouverture impossible')
  }
}

function DocumentsCard({ employee, docs, error, reload }: { employee: Employee; docs: EmployeeDocument[]; error: string | null; reload: () => void }) {
  const [adding, setAdding] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [filter, setFilter] = useState<EmployeeDocKind | ''>('')
  const shown = filter ? docs.filter((d) => d.kind === filter) : docs

  async function onDelete(d: EmployeeDocument) {
    if (!confirm(`Supprimer définitivement « ${d.title} » ?`)) return
    setBusyId(d.id)
    try {
      await data.deleteEmployeeDocument(d.id)
      reload()
    } catch (x) {
      alert(x instanceof Error ? x.message : 'Suppression impossible')
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className={box}>
      <div className="mb-3 flex min-h-9 items-center justify-between gap-2">
        <h2 className={label}>Documents{docs.length ? ` (${docs.length})` : ''}</h2>
        <Button variant="secondary" className="shrink-0 whitespace-nowrap" onClick={() => setAdding(true)}>
          + Ajouter
        </Button>
      </div>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {docs.length > 0 && (
        <div className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Type de document">
          {[{ value: '' as const, label: 'Tous' }, ...EMPLOYEE_DOC_KINDS].map((k) => {
            const n = k.value ? docs.filter((d) => d.kind === k.value).length : docs.length
            if (k.value && n === 0) return null
            return (
              <button
                key={k.value || 'tous'}
                type="button"
                role="radio"
                aria-checked={filter === k.value}
                onClick={() => setFilter(k.value)}
                className={`min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold ${filter === k.value ? 'bg-vert text-creme-2' : 'bg-creme text-vert'}`}
              >
                {k.label} ({n})
              </button>
            )
          })}
        </div>
      )}
      {docs.length === 0 ? (
        <p className="text-sm text-encre/60">Aucun document. Ajoutez un contrat, une attestation d’assurance, une fiche de salaire… (PDF ou photo).</p>
      ) : (
        <ul className="divide-y divide-vert/10">
          {shown.map((d) => (
            <li key={d.id} className="flex items-center gap-2 py-1.5">
              <button type="button" onClick={() => void openDocument(d)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-creme text-xs font-bold text-vert">
                  {d.mimeType === 'application/pdf' ? 'PDF' : <Icon name="image" size={20} />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{d.title}</span>
                  <span className="block truncate text-xs text-encre/60">
                    {[employeeDocKindLabel(d.kind), d.docDate ? formatDate(d.docDate) : '', formatBytes(d.sizeBytes)].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
              <Button variant="ghost" className="text-red-700" aria-label={`Supprimer ${d.title}`} disabled={busyId === d.id} onClick={() => void onDelete(d)}>
                <Icon name="trash" size={20} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <AddDocumentSheet open={adding} employee={employee} onClose={() => setAdding(false)} onAdded={reload} />
    </section>
  )
}

function AddDocumentSheet({ open, employee, onClose, onAdded }: { open: boolean; employee: Employee; onClose: () => void; onAdded: () => void }) {
  const [kind, setKind] = useState<EmployeeDocKind>('contrat')
  const [title, setTitle] = useState('')
  const [docDate, setDocDate] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const input = useRef<HTMLInputElement>(null)

  function close() {
    if (busy) return
    setKind('contrat')
    setTitle('')
    setDocDate('')
    setFile(null)
    setErr('')
    onClose()
  }

  function pick(f: File | null) {
    setErr('')
    setFile(f)
    if (f) {
      const p = docFileProblem(f)
      if (p) setErr(p)
    }
  }

  async function onSubmit() {
    if (!file) return setErr('Choisissez le fichier.')
    const p = docFileProblem(file)
    if (p) return setErr(p)
    setBusy(true)
    setErr('')
    try {
      const fallback = `${employeeDocKindLabel(kind)} ${employee.name.trim()}`.trim()
      await data.addEmployeeDocument(employee.id, file, { kind, title: title.trim() || fallback, docDate })
      onAdded()
      setBusy(false)
      setKind('contrat')
      setTitle('')
      setDocDate('')
      setFile(null)
      onClose()
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Envoi impossible')
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={close} title="Ajouter un document">
      <fieldset disabled={busy} className="space-y-3">
        <div>
          <span className="mb-1 block text-sm font-medium text-encre/70">Type</span>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Type">
            {EMPLOYEE_DOC_KINDS.map((k) => (
              <button
                key={k.value}
                type="button"
                role="radio"
                aria-checked={kind === k.value}
                onClick={() => setKind(k.value)}
                className={`min-h-11 rounded-xl border px-3 font-semibold ${kind === k.value ? 'border-vert bg-vert text-creme-2' : 'border-vert/20 bg-white text-encre'}`}
              >
                {k.label}
              </button>
            ))}
          </div>
        </div>
        <Field
          label="Titre (facultatif)"
          placeholder={kind === 'salaire' ? 'ex. Fiche de salaire janvier 2027' : `ex. ${employeeDocKindLabel(kind)} ${employee.name.trim()}`}
          value={title}
          onChange={(ev) => setTitle(ev.target.value)}
        />
        <Field label={kind === 'salaire' ? 'Date (mois de la fiche)' : 'Date du document (facultatif)'} type="date" value={docDate} onChange={(ev) => setDocDate(ev.target.value)} />
        <div>
          <input ref={input} type="file" accept={DOC_ACCEPT} className="hidden" aria-label="Fichier" onChange={(ev) => pick(ev.target.files?.[0] ?? null)} />
          <Button variant="secondary" className="w-full" onClick={() => input.current?.click()}>
            <Icon name="download" size={20} className="rotate-180" /> {file ? 'Changer de fichier' : 'Choisir le fichier (PDF ou photo)'}
          </Button>
          {file && (
            <p className="mt-1 truncate text-sm text-encre/70">
              {file.name} · {formatBytes(file.size)}
            </p>
          )}
          <p className="mt-1 text-xs text-encre/50">15 Mo au plus. Sur iPhone : Fichiers, Photos ou appareil photo.</p>
        </div>
        {err && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{err}</p>}
        <Button className="w-full" onClick={onSubmit} disabled={!file || busy}>
          <Icon name="check" size={20} /> {busy ? 'Envoi…' : 'Ajouter le document'}
        </Button>
      </fieldset>
    </Sheet>
  )
}
