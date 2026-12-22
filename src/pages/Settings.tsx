import { UnitSelect } from '../components/LinesEditor'
import { useEffect, useRef, useState } from 'react'
import { Header } from '../components/Header'
import { PushCard } from '../components/PushCard'
import { PushSetup } from '../components/PushSetup'
import { Icon } from '../components/Icons'
import { NumberInput } from '../components/NumberInput'
import { Button, Card, Field, TextArea, Toggle } from '../components/ui'
import { useSession } from '../App'
import { data, dataMode } from '../data'
import { DEFAULT_CONDITIONS } from '../data/defaults'
import { useSettings } from '../data/hooks'
import { parseImportFile, runImport } from '../data/import'
import { readLegacyLocalQuotes } from '../data/local'
import { toISODate } from '../lib/format'
import { uid } from '../lib/id'
import { cleanCartonSize } from '../lib/lines'
import { cleanIban, INVOICE_MESSAGE_VARIABLES } from '../lib/invoices'
import { MESSAGE_VARIABLES } from '../lib/messages'
import { isIBANValid, isQRIBAN } from 'swissqrbill/utils'
import { downloadBlob } from '../pdf/generate'
import type { BankSettings, CartonSize, CatalogItem, Settings } from '../types'
import type { SettingsSection } from '../router'

/** « Mise en route du serveur » (Notifications) : cachée, les notifications sont déjà en place. Passer à true pour la réafficher. */
const SHOW_PUSH_SETUP = false

export const SECTION_TITLES: Record<SettingsSection, string> = {
  entreprise: 'Entreprise et TVA',
  devis: 'Devis et relances',
  prestations: 'Prestations',
  facturation: 'Facturation',
  depenses: 'Dépenses',
  equipe: 'Équipe',
  notifications: 'Notifications',
  sauvegarde: 'Sauvegarde et import',
}

export default function SettingsPage({ section }: { section: SettingsSection }) {
  const { settings: stored, loading } = useSettings()
  if (loading) return <Header title={SECTION_TITLES[section]} back="#/plus" />
  return <SettingsForm initial={stored} section={section} />
}

function SettingsForm({ initial, section }: { initial: Settings; section: SettingsSection }) {
  const session = useSession()
  const isOwner = session.member.role === 'owner'
  const [s, setS] = useState<Settings>(initial)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState('')
  const legacy = dataMode === 'demo' ? readLegacyLocalQuotes() : null
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(s)

  // Relance automatique retirée de l'interface : si elle était encore active,
  // on la coupe pour qu'aucun e-mail ne parte sans réglage visible.
  useEffect(() => {
    if (isOwner && initial.autoReminder.enabled) {
      const off = { ...initial, autoReminder: { enabled: false } }
      setS(off)
      latest.current = off
      void data.saveSettings(off)
    }
  }, [isOwner, initial])

  useEffect(
    () => () => {
      if (timer.current !== undefined) {
        window.clearTimeout(timer.current)
        void data.saveSettings(latest.current)
      }
    },
    [],
  )

  function update(next: Settings) {
    setS(next)
    latest.current = next
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      timer.current = undefined
      try {
        await data.saveSettings(next)
        setStatus('✓ Enregistré')
      } catch (e) {
        setStatus('⚠️ Non enregistré')
        alert(e instanceof Error ? e.message : 'Enregistrement impossible')
      }
    }, 500)
  }

  const company = (key: keyof Settings['company'], value: string) =>
    update({ ...s, company: { ...s.company, [key]: value } })

  const setCatalog = (catalog: CatalogItem[]) => update({ ...s, catalog })

  async function onLogo(file: File | undefined) {
    if (!file) return
    try {
      update({ ...s, logo: await resizeImage(file, 400) })
    } catch {
      alert('Image illisible.')
    }
  }

  async function onExport() {
    try {
      const file = await data.exportAll()
      const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
      downloadBlob(blob, `devis-ginier-export-${toISODate(new Date())}.json`)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Export impossible')
    }
  }

  async function importData(raw: unknown) {
    const parsed = parseImportFile(raw)
    const msg =
      `Importer ${parsed.quotes.length} devis et ${parsed.clients.length} client(s) ?\n\n` +
      'Les devis déjà présents (même numéro) sont ignorés ; les clients connus (même téléphone ou e-mail) sont réutilisés.'
    if (!confirm(msg)) return
    const withSettings =
      !!parsed.settings && isOwner && confirm('Remplacer aussi les paramètres actuels par ceux du fichier ?')
    setBusy('Import en cours…')
    try {
      const r = await runImport(data, parsed, withSettings)
      alert(
        `Import terminé : ${r.quotes} devis importé(s), ${r.skipped} ignoré(s), ` +
          `${r.clients} client(s) créé(s), ${r.clientsReused} réutilisé(s).`,
      )
      window.location.reload()
    } finally {
      setBusy('')
    }
  }

  async function onImport(file: File | undefined) {
    if (!file) return
    try {
      await importData(JSON.parse(await file.text()))
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Fichier invalide.')
    }
  }

  return (
    <>
      <Header
        title={SECTION_TITLES[section]}
        back="#/plus"
        right={<span className="pr-2 text-xs text-creme/80">{status}</span>}
      />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {!isOwner && section !== 'sauvegarde' && section !== 'notifications' && (
          <p className="rounded-2xl bg-amber-100 p-3 text-sm text-amber-900">
            Seul le patron peut modifier les paramètres. Ils sont affichés en lecture seule.
          </p>
        )}

        <fieldset disabled={!isOwner} className="space-y-3 disabled:opacity-70">
        {section === 'entreprise' && (
        <>
        <Card title="Entreprise">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom" value={s.company.name} onChange={(e) => company('name', e.target.value)} />
            <Field label="N° IDE" placeholder="CHE-…" value={s.company.ide} onChange={(e) => company('ide', e.target.value)} />
            <Field label="Adresse" className="sm:col-span-2" value={s.company.address} onChange={(e) => company('address', e.target.value)} />
            <Field label="Téléphone" type="tel" value={s.company.phone} onChange={(e) => company('phone', e.target.value)} />
            <Field label="E-mail" type="email" value={s.company.email} onChange={(e) => company('email', e.target.value)} />
            <Field label="Site web" value={s.company.website} onChange={(e) => company('website', e.target.value)} />
          </div>
          <div className="mt-4 flex items-center gap-3">
            <img src={s.logo || '/logo.svg'} alt="Logo" className="h-16 w-32 rounded-xl bg-creme object-contain p-1" />
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-vert/25 bg-white px-4 font-semibold text-vert">
              Changer le logo du PDF
              <input type="file" accept="image/*" className="hidden" onChange={(e) => onLogo(e.target.files?.[0])} />
            </label>
            {s.logo && (
              <Button variant="ghost" onClick={() => update({ ...s, logo: '' })}>
                Par défaut
              </Button>
            )}
          </div>
        </Card>

        <Card title="TVA">
          <Toggle
            label="Entreprise assujettie à la TVA"
            checked={s.vat.enabled}
            onChange={(v) => update({ ...s, vat: { ...s.vat, enabled: v } })}
          />
          <label className="mt-2 flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Taux (%)</span>
            <NumberInput
              value={s.vat.rate}
              onChange={(n) => update({ ...s, vat: { ...s.vat, rate: n } })}
              className="max-w-28"
            />
          </label>
          <p className="mt-2 text-xs text-encre/60">S’applique par défaut aux nouveaux devis. Chaque devis peut l’activer ou non.</p>
        </Card>
        </>
        )}

        {section === 'devis' && (
        <>
        <Card title="Devis et relances">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-medium text-encre/70">
              Validité (jours)
              <NumberInput value={s.validityDays} onChange={(n) => update({ ...s, validityDays: Math.round(n) })} />
            </label>
            <label className="text-sm font-medium text-encre/70">
              Relancer après (jours)
              <NumberInput value={s.reminderDays} onChange={(n) => update({ ...s, reminderDays: Math.max(1, Math.round(n)) })} />
            </label>
          </div>
        </Card>
        </>
        )}

        {section === 'prestations' && (
        <>
        <Card
          title="Catalogue de prestations"
          actions={
            <Button
              variant="secondary"
              onClick={() => setCatalog([...s.catalog, { id: uid(), description: '', unit: '', unitPrice: 0 }])}
            >
              + Ajouter
            </Button>
          }
        >
          {s.catalog.length === 0 ? (
            <p className="text-sm text-encre/60">
              Ajoutez vos prestations et tarifs habituels (heure de déménageur, camion, forfait…) pour les insérer en un geste dans
              les devis.
            </p>
          ) : (
            <ul className="space-y-3">
              {s.catalog.map((item) => {
                const patch = (p: Partial<CatalogItem>) =>
                  setCatalog(s.catalog.map((c) => (c.id === item.id ? { ...c, ...p } : c)))
                return (
                  <li key={item.id} className="rounded-xl bg-creme-2 p-3">
                    <Field label="Description" value={item.description} onChange={(e) => patch({ description: e.target.value })} />
                    <div className="mt-2 grid grid-cols-[1fr_1.2fr_auto] items-end gap-2">
                      <label className="text-sm font-medium text-encre/70">
                        Unité
                        <UnitSelect value={item.unit} onChange={(unit) => patch({ unit })} />
                      </label>
                      <label className="text-sm font-medium text-encre/70">
                        Prix (CHF)
                        <NumberInput money value={item.unitPrice} onChange={(n) => patch({ unitPrice: n })} />
                      </label>
                      <Button
                        variant="ghost"
                        className="text-red-700"
                        aria-label="Supprimer"
                        onClick={() => setCatalog(s.catalog.filter((c) => c.id !== item.id))}
                      >
                        🗑
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <Card
          title="Cartons"
          actions={
            <Button
              variant="secondary"
              className="px-3"
              onClick={() => update({ ...s, cartons: [...s.cartons, { size: '', name: '', dims: '', use: '', price: 0 }] })}
            >
              <Icon name="plus" size={18} /> Ajouter
            </Button>
          }
        >
          <p className="mb-3 text-sm text-encre/60">
            Proposés dans le formulaire envoyé au client (« ? » montre les dimensions et l’usage, jamais le prix) et avec
            « Ajouter » dans les prestations d’un devis. Quand le client en demande, le devis reprend une ligne par carton avec
            le nombre et le prix à la pièce.
          </p>
          {s.cartons.length === 0 && <p className="text-sm text-encre/60">Aucun carton : le formulaire ne propose pas de tailles.</p>}
          <ul className="space-y-3">
            {s.cartons.map((c, i) => {
              const patch = (p: Partial<CartonSize>) => update({ ...s, cartons: s.cartons.map((x, j) => (j === i ? { ...x, ...p } : x)) })
              const size = c.size.trim().toLowerCase()
              const twice = !!size && s.cartons.some((x, j) => j < i && x.size.trim().toLowerCase() === size)
              return (
                <li key={i} className="rounded-xl bg-creme-2 p-3">
                  <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                    <Field
                      label="Description"
                      value={c.size}
                      placeholder="ex. Carton standard"
                      maxLength={40}
                      onChange={(e) => patch({ size: cleanCartonSize(e.target.value) })}
                    />
                    <Button
                      variant="ghost"
                      className="text-red-700"
                      aria-label={`Supprimer ${c.size || 'ce carton'}`}
                      onClick={() => update({ ...s, cartons: s.cartons.filter((_, j) => j !== i) })}
                    >
                      <Icon name="trash" size={20} />
                    </Button>
                  </div>
                  {!size && <p className="mt-1 text-xs text-amber-700">Indiquez une description (ex. Carton standard) : sans elle, ce carton n’est pas proposé.</p>}
                  {twice && <p className="mt-1 text-xs text-amber-700">Cette description existe déjà : seul le premier est proposé.</p>}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Field label="Dimensions" value={c.dims} placeholder="ex. 40 × 30 × 30 cm" onChange={(e) => patch({ dims: e.target.value })} />
                    <label className="text-sm font-medium text-encre/70">
                      Prix à la pièce (CHF)
                      <NumberInput money value={c.price} onChange={(n) => patch({ price: n })} />
                    </label>
                  </div>
                  <Field className="mt-2" label="Usage" value={c.use} placeholder="ex. livres, vaisselle" onChange={(e) => patch({ use: e.target.value })} />
                </li>
              )
            })}
          </ul>
        </Card>
        </>
        )}

        {section === 'devis' && (
        <>
        <Card title="Messages">
          <div className="space-y-3">
            <TextArea
              label="Message d’envoi du devis"
              rows={7}
              value={s.messages.send}
              onChange={(e) => update({ ...s, messages: { ...s.messages, send: e.target.value } })}
            />
            <TextArea
              label="Message de relance"
              rows={6}
              value={s.messages.reminder}
              onChange={(e) => update({ ...s, messages: { ...s.messages, reminder: e.target.value } })}
            />
            <p className="text-xs text-encre/60">
              Variables :{' '}
              {MESSAGE_VARIABLES.map((v) => (
                <span key={v.key} className="mr-2 inline-block">
                  <code className="rounded bg-creme px-1">{`{${v.key}}`}</code> {v.label}
                </span>
              ))}
            </p>
          </div>
        </Card>

        </>
        )}

        {section === 'facturation' && <BillingCard s={s} update={update} />}

        {section === 'depenses' && <ExpenseCategoriesCard s={s} update={update} />}

        {section === 'equipe' && <TeamCard s={s} update={update} />}

        {section === 'devis' && (
        <Card title="Conditions (bas du PDF)">
          <TextArea
            rows={10}
            value={s.conditions}
            placeholder="Conditions générales, assurance, modalités de paiement… (à rédiger)"
            onChange={(e) => update({ ...s, conditions: e.target.value })}
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              disabled={s.conditions === DEFAULT_CONDITIONS}
              onClick={() => {
                if (s.conditions.trim() && !confirm('Remplacer le texte actuel par les conditions types ?')) return
                update({ ...s, conditions: DEFAULT_CONDITIONS })
              }}
            >
              Conditions types
            </Button>
            <span className="text-sm text-encre/60">Modèle à adapter et à faire relire.</span>
          </div>
        </Card>
        )}

        </fieldset>

        {section === 'notifications' && (
          <>
            <PushCard />
            {SHOW_PUSH_SETUP && isOwner && <PushSetup />}
          </>
        )}

        {section === 'sauvegarde' && (
        <>
        <Card title="Sauvegarde et import">
          <p className="mb-3 text-sm text-encre/70">
            {dataMode === 'supabase'
              ? 'Les données sont enregistrées dans Supabase. Un export régulier reste conseillé (offre gratuite sans sauvegarde automatique).'
              : 'Mode démo : les données sont stockées sur cet appareil uniquement.'}
            {' '}L’import accepte les fichiers exportés par l’ancienne version de l’app.
          </p>
          {legacy && legacy.length > 0 && (
            <Button
              className="mb-2 w-full"
              onClick={() => importData({ app: 'devis-ginier', version: 1, quotes: legacy }).catch((e: unknown) => alert(e instanceof Error ? e.message : 'Import impossible'))}
            >
              Reprendre les {legacy.length} devis de l’ancienne version (cet appareil)
            </Button>
          )}
          {busy && <p className="mb-2 text-sm font-semibold text-vert">{busy}</p>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={onExport}>⬇️ Exporter (JSON)</Button>
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-vert/25 bg-white px-4 font-semibold text-vert">
              ⬆️ Importer un export
              <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => onImport(e.target.files?.[0])} />
            </label>
          </div>
        </Card>

        </>
        )}
      </main>
    </>
  )
}

function resizeImage(file: File, max: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('canvas'))
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('image'))
    }
    img.src = url
  })
}

/** Facturation : compte, créancier (bulletin QR), délai, pied de facture, messages. */
function BillingCard({ s, update }: { s: Settings; update: (next: Settings) => void }) {
  const b = s.bank
  const setBank = (patch: Partial<BankSettings>) => update({ ...s, bank: { ...b, ...patch } })
  const iban = cleanIban(b.iban)
  const ibanHint = !iban
    ? 'IBAN ou QR-IBAN du compte qui reçoit les paiements.'
    : !isIBANValid(iban)
      ? '⚠️ IBAN invalide : vérifiez les chiffres.'
      : isQRIBAN(iban)
        ? '✓ QR-IBAN : chaque facture aura une référence QR (rapprochement automatique des paiements).'
        : '✓ IBAN : chaque facture aura une référence créancier « RF… ».'
  return (
    <Card title="Facturation (QR-facture)">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field
            label="IBAN ou QR-IBAN"
            value={b.iban}
            placeholder="CH.. .... .... .... .... ."
            autoComplete="off"
            onChange={(e) => setBank({ iban: e.target.value.toUpperCase() })}
          />
          <p className={`mt-1 text-xs ${iban && !isIBANValid(iban) ? 'text-red-700' : 'text-encre/60'}`}>{ibanHint}</p>
        </div>
        <Field
          label="Titulaire du compte"
          className="sm:col-span-2"
          value={b.holder}
          placeholder={s.company.name}
          onChange={(e) => setBank({ holder: e.target.value })}
        />
        <Field label="Rue" value={b.street} onChange={(e) => setBank({ street: e.target.value })} />
        <Field label="N°" value={b.buildingNumber} onChange={(e) => setBank({ buildingNumber: e.target.value })} />
        <Field label="NPA" inputMode="numeric" value={b.zip} onChange={(e) => setBank({ zip: e.target.value })} />
        <Field label="Localité" value={b.city} onChange={(e) => setBank({ city: e.target.value })} />
        <Field
          label="Pays (code)"
          value={b.country}
          maxLength={2}
          onChange={(e) => setBank({ country: e.target.value.toUpperCase() })}
        />
        <label className="text-sm font-medium text-encre/70">
          Délai de paiement (jours)
          <NumberInput value={s.paymentDays} onChange={(n) => update({ ...s, paymentDays: Math.max(0, Math.round(n)) })} />
        </label>
        <TextArea
          label="Pied de facture"
          className="sm:col-span-2"
          rows={3}
          value={s.invoiceFooter}
          placeholder="ex. Merci pour votre confiance. (texte libre, à rédiger)"
          onChange={(e) => update({ ...s, invoiceFooter: e.target.value })}
        />
        <TextArea
          label="Message d’envoi de la facture"
          className="sm:col-span-2"
          rows={7}
          value={s.messages.invoice}
          onChange={(e) => update({ ...s, messages: { ...s.messages, invoice: e.target.value } })}
        />
        <TextArea
          label="Message de rappel de paiement"
          className="sm:col-span-2"
          rows={7}
          value={s.messages.paymentReminder}
          onChange={(e) => update({ ...s, messages: { ...s.messages, paymentReminder: e.target.value } })}
        />
      </div>
      <p className="mt-2 text-xs text-encre/60">
        Variables :{' '}
        {INVOICE_MESSAGE_VARIABLES.map((v) => (
          <span key={v.key} className="mr-2 inline-block">
            <code className="rounded bg-creme px-1">{`{${v.key}}`}</code> {v.label}
          </span>
        ))}
      </p>
      <p className="mt-2 text-xs text-encre/60">
        Ces coordonnées sont recopiées dans chaque facture au moment de l’émission : les modifier ne change pas les
        factures déjà émises.
      </p>
    </Card>
  )
}

/** Catégories proposées dans la saisie des dépenses. */
function ExpenseCategoriesCard({ s, update }: { s: Settings; update: (next: Settings) => void }) {
  const cats = s.expenseCategories
  const set = (next: string[]) => update({ ...s, expenseCategories: next })
  return (
    <Card
      title="Catégories de dépenses"
      actions={
        <Button variant="secondary" className="shrink-0 whitespace-nowrap" onClick={() => set([...cats, ''])}>
          + Ajouter
        </Button>
      }
    >
      <p className="mb-3 text-sm text-encre/60">
        Proposées lors de la saisie d’un ticket, et utilisées pour les totaux et l’export. Renommer une catégorie ne change pas les
        tickets déjà saisis.
      </p>
      <ul className="space-y-2">
        {cats.map((c, i) => (
          <li key={i} className="flex items-center gap-2">
            <input
              className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px] outline-none focus:border-vert focus:ring-2 focus:ring-vert/20"
              value={c}
              aria-label={`Catégorie ${i + 1}`}
              placeholder="Nom de la catégorie"
              onChange={(e) => set(cats.map((x, j) => (j === i ? e.target.value : x)))}
            />
            <Button variant="ghost" className="text-red-700" aria-label={`Supprimer ${c}`} onClick={() => set(cats.filter((_, j) => j !== i))}>
              <Icon name="trash" size={20} />
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Employés proposés dans la saisie des heures. */
function TeamCard({ s, update }: { s: Settings; update: (next: Settings) => void }) {
  const list = s.employees
  const set = (next: Settings['employees']) => update({ ...s, employees: next })
  return (
    <Card
      title="Employés"
      actions={
        <Button
          variant="secondary"
          className="shrink-0 whitespace-nowrap"
          onClick={() => set([...list, { id: uid(), name: '', active: true }])}
        >
          + Ajouter
        </Button>
      }
    >
      <p className="mb-3 text-sm text-encre/60">
        Proposés lors de la saisie des heures et pour leur envoyer un rendez-vous sur WhatsApp (devis accepté). Désactivez une personne qui ne travaille plus chez vous : ses heures passées restent
        visibles.
      </p>
      {list.length === 0 && <p className="text-sm text-encre/60">Aucun employé pour l’instant.</p>}
      <ul className="space-y-2">
        {list.map((e, i) => (
          <li key={e.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1 space-y-1.5">
              <input
                className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px] outline-none focus:border-vert focus:ring-2 focus:ring-vert/20"
                value={e.name}
                aria-label={`Employé ${i + 1}`}
                placeholder="Prénom et nom"
                onChange={(ev) => set(list.map((x) => (x.id === e.id ? { ...x, name: ev.target.value } : x)))}
              />
              <input
                className="min-h-11 w-full rounded-xl border border-vert/20 bg-creme-2 px-3 text-[16px] outline-none focus:border-vert focus:ring-2 focus:ring-vert/20"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={e.phone ?? ''}
                aria-label={`Mobile de ${e.name || `l’employé ${i + 1}`}`}
                placeholder="Mobile (WhatsApp), facultatif"
                onChange={(ev) => set(list.map((x) => (x.id === e.id ? { ...x, phone: ev.target.value } : x)))}
              />
            </div>
            <div className="shrink-0">
              <Toggle
                label={e.active ? 'Actif' : 'Inactif'}
                checked={e.active}
                onChange={(v) => set(list.map((x) => (x.id === e.id ? { ...x, active: v } : x)))}
              />
            </div>
            <Button
              variant="ghost"
              className="text-red-700"
              aria-label={`Retirer ${e.name}`}
              onClick={() => {
                if (confirm(`Retirer ${e.name || 'cet employé'} de la liste ? Les heures déjà saisies sont conservées.`))
                  set(list.filter((x) => x.id !== e.id))
              }}
            >
              <Icon name="trash" size={20} />
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
