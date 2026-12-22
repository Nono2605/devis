import { cartonField, cartonLabel } from '../lib/lines'
import { COUNTRIES } from '../lib/address'
import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from '../components/Icons'
import { Button, Field, TextArea } from '../components/ui'
import {
  CARTON_COUNTS,
  ELEVATORS,
  FITTING_OPTIONS,
  FLOORS,
  FURNITURE_COUNTS,
  FURNITURE_OPTIONS,
  linkInfo,
  PARKING,
  ROOMS,
  SERVICES,
  SURFACES,
  submitLinkForm,
  type LinkInfo,
  type PublicCarton,
} from '../lib/publicForm'

/**
 * Formulaire de demande de devis ouvert par un client depuis un lien (#/formulaire/<jeton>), sans compte.
 * Mêmes champs que le formulaire du site.
 */
export default function PublicRequestForm({ token }: { token: string }) {
  const [info, setInfo] = useState<LinkInfo | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    let active = true
    void linkInfo(token).then((i) => active && setInfo(i))
    return () => {
      active = false
    }
  }, [token])

  const company = info?.status === 'ok' ? info.company : { name: '', phone: '' }

  return (
    <div className="min-h-dvh bg-creme pb-safe">
      <header className="pt-safe bg-vert text-creme-2">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-4">
          <img src="/logo-creme.svg" alt={company.name || 'Ginier & Co'} className="h-10 w-auto" />
          <div className="min-w-0">
            <h1 className="font-titre text-xl leading-tight">Demande de devis</h1>
            {company.name && <p className="truncate text-sm text-creme-2/80">{company.name}</p>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl p-3">
        {!info ? (
          <p className="p-6 text-center text-encre/60">Chargement…</p>
        ) : sent ? (
          <Message icon="check" title="Merci, votre demande est envoyée !">
            Nous l’étudions et revenons vers vous rapidement avec un devis.
            {company.phone ? ` Une question ? ${company.phone}` : ''}
          </Message>
        ) : info.status !== 'ok' ? (
          <Message icon={info.status === 'used' ? 'check' : 'close'} title={info.message}>
            {info.status === 'used'
              ? 'Nous avons bien reçu vos informations.'
              : info.status === 'error'
                ? 'Réessayez dans un moment.'
                : 'Demandez-nous un nouveau lien si besoin.'}
          </Message>
        ) : (
          <RequestForm token={token} info={info} onSent={() => setSent(true)} onClosed={setInfo} />
        )}
      </main>
    </div>
  )
}

function Message({ icon, title, children }: { icon: 'check' | 'close'; title: string; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-vert/10">
      <span className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full ${icon === 'check' ? 'bg-vert/10 text-vert' : 'bg-terre/10 text-terre'}`}>
        <Icon name={icon} size={30} />
      </span>
      <h2 className="font-titre text-xl text-vert">{title}</h2>
      <p className="mt-2 text-encre/70">{children}</p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-vert/10">
      <h2 className="mb-3 font-titre text-base text-vert">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

function Choice({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-encre/70">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(value === o ? '' : o)}
            className={`min-h-11 rounded-xl px-3 text-sm font-semibold ring-1 ${value === o ? 'bg-vert text-creme-2 ring-vert' : 'bg-creme-2 text-vert ring-vert/20'}`}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function Select({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-encre/70">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px] outline-none focus:border-vert"
      >
        <option value="">—</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  )
}

const COUNTRY_NAMES = COUNTRIES.map(([, name]) => name)

/** Rue et numéro, NPA, ville, pays (Suisse si rien n'est choisi) */
function PlaceInputs({
  side,
  input,
  v,
  set,
}: {
  side: 'depart' | 'arrivee'
  input: (k: string) => { value: string; onChange: (e: { target: { value: string } }) => void }
  v: (k: string) => string
  set: (k: string) => (value: string) => void
}) {
  return (
    <>
      <Field label="Rue et numéro" placeholder="ex. Rue du Rhône 12" autoComplete="address-line1" {...input(`Adresse_${side}`)} />
      <div className="grid grid-cols-[7rem_1fr] gap-3">
        <Field label="NPA" inputMode="numeric" placeholder="1204" autoComplete="postal-code" {...input(`NPA_${side}`)} />
        <Field label="Ville" placeholder="Genève" autoComplete="address-level2" {...input(`Ville_${side}`)} />
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-encre/70">Pays</span>
        <select
          value={v(`Pays_${side}`) || 'Suisse'}
          onChange={(e) => set(`Pays_${side}`)(e.target.value === 'Suisse' ? '' : e.target.value)}
          className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px] outline-none focus:border-vert"
        >
          {COUNTRY_NAMES.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </label>
    </>
  )
}

/** Nombre par carton (ceux des Réglages) ; « ? » affiche les dimensions et l'usage sous la liste */
function CartonsFields({
  cartons,
  v,
  set,
}: {
  cartons: PublicCarton[]
  v: (k: string) => string
  set: (k: string) => (value: string) => void
}) {
  const [help, setHelp] = useState<string | null>(null)
  const list = cartons.map((c) => ({ ...c, key: cartonField(c.size) }))
  const shown = list.find((c) => c.key === help)
  return (
    <div className="space-y-2 rounded-xl bg-creme p-3">
      <p className="text-sm text-encre/70">Combien environ ? Touchez « ? » pour voir les dimensions.</p>
      <ul className="space-y-2">
        {list.map((c) => (
          <li key={c.key} className="flex items-center gap-2">
            <label htmlFor={c.key} className="min-w-0 flex-1 text-sm font-medium text-encre/80">
              {cartonLabel(c)}
            </label>
            <button
              type="button"
              onClick={() => setHelp((h) => (h === c.key ? null : c.key))}
              aria-expanded={help === c.key}
              aria-label={`Dimensions : ${cartonLabel(c)}`}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${help === c.key ? 'text-terre' : 'text-vert'}`}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-current text-sm font-bold">?</span>
            </button>
            <select
              id={c.key}
              value={v(c.key)}
              onChange={(e) => set(c.key)(e.target.value)}
              className="min-h-11 w-28 shrink-0 rounded-xl border border-vert/20 bg-creme-2 px-2 text-[16px] outline-none focus:border-vert"
            >
              <option value="">0</option>
              {CARTON_COUNTS.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      {shown && (
        <p role="status" className="rounded-lg bg-white px-3 py-2 text-sm text-encre/80">
          <span className="font-semibold">
            {cartonLabel(shown)}
            {shown.name.trim() && !/carton/i.test(shown.size) ? ` (${shown.name.trim().toLowerCase()})` : ''}
            {shown.dims.trim() ? ` : ${shown.dims.trim()}` : ''}
          </span>
          {shown.use.trim() && (
            <>
              <br />
              Pour {shown.use.trim()}.
            </>
          )}
        </p>
      )}
    </div>
  )
}

function Checks({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-encre/70">{label}</legend>
      <div className="grid gap-1 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o} className="flex min-h-11 items-center gap-3 rounded-xl px-2 hover:bg-creme">
            <input
              type="checkbox"
              className="h-5 w-5 accent-[#01432e]"
              checked={value.includes(o)}
              onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))}
            />
            <span>{o}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

const ALL_STEPS = [
  { key: 'demande', label: 'Votre demande' },
  { key: 'date', label: 'Date' },
  { key: 'depart', label: 'Départ' },
  { key: 'arrivee', label: 'Arrivée' },
  { key: 'volume', label: 'Volume' },
  { key: 'services', label: 'Services' },
  { key: 'coordonnees', label: 'Coordonnées' },
] as const

/** « 2027-03-15 » → « 15.03.2027 » (format suisse, lu aussi par le pré-remplissage du devis) */
const swissDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : iso)
const isoDate = (swiss: string) => {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(swiss)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ''
}

interface Saved {
  f: Record<string, string>
  furniture: string[]
  fitting: string[]
  step: number
}

/** Saisie en cours gardée sur le téléphone du client (reprise s'il ferme la page avant d'envoyer). */
const draftKey = (token: string) => `ginier.formulaire.${token.slice(0, 16)}`
function readSaved(token: string): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(draftKey(token)) ?? 'null') as Saved | null
    return v && typeof v.f === 'object' && Array.isArray(v.furniture) && Array.isArray(v.fitting) ? v : null
  } catch {
    return null
  }
}

function RequestForm({
  token,
  info,
  onSent,
  onClosed,
}: {
  token: string
  info: Extract<LinkInfo, { status: 'ok' }>
  onSent: () => void
  onClosed: (i: LinkInfo) => void
}) {
  const [saved] = useState(() => readSaved(token))
  const [f, setF] = useState<Record<string, string>>(saved?.f ?? { Nom: info.name, Telephone: info.phone, email: info.email })
  const [furniture, setFurniture] = useState<string[]>(saved?.furniture ?? [])
  const [fitting, setFitting] = useState<string[]>(saved?.fitting ?? [])
  const [stepState, setStep] = useState(Math.max(0, saved?.step ?? 0))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const v = (k: string) => f[k] ?? ''
  const set = (k: string) => (value: string) => setF((x) => ({ ...x, [k]: value }))
  const input = (k: string) => ({ value: v(k), onChange: (e: { target: { value: string } }) => set(k)(e.target.value) })
  const moving = v('Prestation') !== 'Aménagement d’intérieur'
  // pas d'arrivée pour un aménagement d'intérieur
  const STEPS = ALL_STEPS.filter((st) => moving || st.key !== 'arrivee')
  const LAST = STEPS.length - 1
  const step = Math.min(LAST, stepState)
  const current = STEPS[step] ?? ALL_STEPS[0]
  const today = new Date().toISOString().slice(0, 10)

  useEffect(() => {
    try {
      localStorage.setItem(draftKey(token), JSON.stringify({ f, furniture, fitting, step } satisfies Saved))
    } catch {
      // stockage plein ou bloqué : tant pis, la saisie reste à l'écran
    }
  }, [token, f, furniture, fitting, step])

  function go(next: number) {
    setError('')
    setStep(Math.max(0, Math.min(LAST, next)))
    window.scrollTo({ top: 0 })
  }

  async function submit() {
    setError('')
    if (!v('Nom').trim()) return setError('Indiquez votre nom.')
    if (!v('Telephone').trim() && !v('email').trim()) return setError('Indiquez un téléphone ou un e-mail pour vous répondre.')
    setBusy(true)
    const fields: Record<string, string> = {}
    for (const [k, value] of Object.entries(f)) if (value.trim()) fields[k] = value.trim()
    if (!moving)
      for (const k of ['Adresse_arrivee', 'NPA_arrivee', 'Ville_arrivee', 'Pays_arrivee', 'Etage_arrivee', 'Ascenseur_arrivee']) delete fields[k]
    if (fields.Besoin_cartons !== 'Oui') for (const k of Object.keys(fields)) if (k.startsWith(cartonField(''))) delete fields[k]
    const services = furniture.filter((o) => FURNITURE_OPTIONS.includes(o))
    if (services.length) fields.Meubles = services.join(', ')
    if (fitting.length) fields.Amenagement = fitting.join(', ')
    const problem = await submitLinkForm(token, fields)
    setBusy(false)
    if (!problem) {
      localStorage.removeItem(draftKey(token))
      return onSent()
    }
    if (problem.status === 'used' || problem.status === 'expired' || problem.status === 'invalid') {
      localStorage.removeItem(draftKey(token))
      return onClosed(problem)
    }
    setError(problem.message)
  }

  return (
    <form
      className="space-y-3 pb-28"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (step < LAST) go(step + 1)
        else void submit()
      }}
    >
      {/* Progression : une étape déjà vue se rouvre d'un toucher */}
      <nav aria-label="Étapes" className="sticky top-0 z-10 -mx-3 border-b border-vert/10 bg-creme/95 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur">
        <ol className="flex gap-1">
          {STEPS.map((st, i) => (
            <li key={st.key} className="flex-1">
              <button
                type="button"
                onClick={() => i <= step && go(i)}
                aria-current={i === step ? 'step' : undefined}
                aria-label={`${i + 1}. ${st.label}`}
                className="block w-full py-1"
              >
                <span className={`block h-1.5 w-full rounded-full ${i < step ? 'bg-vert' : i === step ? 'bg-terre' : 'bg-vert/15'}`} />
              </button>
            </li>
          ))}
        </ol>
        <p className="text-sm text-encre/60">
          Étape {step + 1} sur {STEPS.length} · <span className="font-semibold text-vert">{current.label}</span>
        </p>
      </nav>

      {current.key === 'demande' && (
        <>
          <p className="px-1 text-encre/70">
            {info.name ? `Bonjour ${info.name}, ` : 'Bonjour, '}quelques questions pour préparer votre devis : cela prend 2 minutes.
            Tout est facultatif sauf vos coordonnées, à la fin.
          </p>
          <Section title="Votre demande">
            <Choice label="Vous êtes" options={['Particulier', 'Entreprise']} value={v('Profil')} onChange={set('Profil')} />
            <Choice label="Prestation" options={SERVICES} value={v('Prestation')} onChange={set('Prestation')} />
          </Section>
        </>
      )}

      {current.key === 'date' && (
        <Section title="Quand ?">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-encre/70">Date souhaitée</span>
            <input
              type="date"
              min={today}
              value={isoDate(v('Date_souhaitee'))}
              onChange={(e) => set('Date_souhaitee')(swissDate(e.target.value))}
              className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px] outline-none focus:border-vert"
            />
          </label>
          <Field label="Précision sur la date (facultatif)" placeholder="ex. flexible, plutôt le matin, avant fin mars…" {...input('Date_precision')} />
          <p className="text-sm text-encre/60">Pas encore de date ? Laissez vide et passez à la suite.</p>
        </Section>
      )}

      {current.key === 'depart' && (
        <Section title={moving ? 'Adresse de départ' : 'Adresse'}>
          <PlaceInputs side="depart" input={input} v={v} set={set} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Étage" options={FLOORS} value={v('Etage_depart')} onChange={set('Etage_depart')} />
            <Select label="Ascenseur" options={ELEVATORS} value={v('Ascenseur_depart')} onChange={set('Ascenseur_depart')} />
          </div>
          {!moving && <Select label="Stationnement" options={PARKING} value={v('Stationnement')} onChange={set('Stationnement')} />}
        </Section>
      )}

      {current.key === 'arrivee' && (
        <Section title="Adresse d’arrivée">
          <PlaceInputs side="arrivee" input={input} v={v} set={set} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Étage" options={FLOORS} value={v('Etage_arrivee')} onChange={set('Etage_arrivee')} />
            <Select label="Ascenseur" options={ELEVATORS} value={v('Ascenseur_arrivee')} onChange={set('Ascenseur_arrivee')} />
          </div>
          <Select label="Stationnement du camion" options={PARKING} value={v('Stationnement')} onChange={set('Stationnement')} />
        </Section>
      )}

      {current.key === 'volume' && (
        <Section title="Volume">
          <Choice label="Logement" options={['Appartement', 'Maison']} value={v('Type_logement')} onChange={set('Type_logement')} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Nombre de pièces" options={ROOMS} value={v('Nombre_pieces')} onChange={set('Nombre_pieces')} />
            <Select label="Surface (m²)" options={SURFACES} value={v('Surface_m2')} onChange={set('Surface_m2')} />
          </div>
          <Field label="Volume estimé en m³ (si vous le connaissez)" inputMode="decimal" placeholder="ex. 30" {...input('Volume_m3')} />
          <Select label="Nombre de meubles (environ)" options={FURNITURE_COUNTS} value={v('Nombre_meubles')} onChange={set('Nombre_meubles')} />
          <TextArea label="Meubles et objets lourds ou fragiles" placeholder="ex. piano, armoire 3 portes, frigo américain…" {...input('Descriptif_meubles')} />
          <label className="flex min-h-11 items-center gap-3 rounded-xl px-2 hover:bg-creme">
            <input
              type="checkbox"
              className="h-5 w-5 accent-[#01432e]"
              checked={v('Besoin_cartons') === 'Oui'}
              onChange={(e) => set('Besoin_cartons')(e.target.checked ? 'Oui' : '')}
            />
            <span className="font-medium">Besoin de cartons</span>
          </label>
          {v('Besoin_cartons') === 'Oui' && info.cartons.length > 0 && <CartonsFields cartons={info.cartons} v={v} set={set} />}
        </Section>
      )}

      {current.key === 'services' && (
        <>
          <Section title="Services en plus">
            <Checks label="Meubles et cartons" options={FURNITURE_OPTIONS} value={furniture} onChange={setFurniture} />
            <Checks label="Aménagement" options={FITTING_OPTIONS} value={fitting} onChange={setFitting} />
          </Section>
          <Section title="Précisions">
            <TextArea label="Autre chose à nous dire ?" {...input('Precisions')} />
          </Section>
        </>
      )}

      {current.key === 'coordonnees' && (
        <Section title="Vos coordonnées">
          <p className="text-sm text-encre/60">Pour vous envoyer le devis et vous joindre si une précision manque.</p>
          <Field label="Nom et prénom *" autoComplete="name" {...input('Nom')} />
          <Field label="Téléphone" type="tel" autoComplete="tel" {...input('Telephone')} />
          <Field label="E-mail" type="email" autoComplete="email" {...input('email')} />
          <p className="text-xs text-encre/50">* Nom obligatoire, et un téléphone ou un e-mail.</p>
        </Section>
      )}

      {error && <p className="rounded-xl bg-terre/10 p-3 text-sm text-terre">{error}</p>}

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-vert/10 bg-creme/95 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-2xl gap-2">
          {step > 0 && (
            <Button variant="secondary" onClick={() => go(step - 1)} disabled={busy}>
              Retour
            </Button>
          )}
          <Button type="submit" className="flex-1" disabled={busy}>
            {step < LAST ? (
              <>
                Continuer <Icon name="chevron" size={18} />
              </>
            ) : busy ? (
              'Envoi…'
            ) : (
              'Envoyer ma demande'
            )}
          </Button>
        </div>
      </div>
    </form>
  )
}
