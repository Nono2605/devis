import { useEffect, useRef, useState } from 'react'
import { Header } from '../components/Header'
import { NumberInput } from '../components/NumberInput'
import { Button, Card, Field, TextArea, Toggle } from '../components/ui'
import { useSettings } from '../data/hooks'
import { exportAll, importAll, saveSettings } from '../data/store'
import { toISODate } from '../lib/format'
import { uid } from '../lib/id'
import { MESSAGE_VARIABLES } from '../lib/messages'
import { downloadBlob } from '../pdf/generate'
import type { CatalogItem, Settings } from '../types'

export default function SettingsPage() {
  const { settings: stored, loading } = useSettings()
  if (loading) return <Header title="Paramètres" />
  return <SettingsForm initial={stored} />
}

function SettingsForm({ initial }: { initial: Settings }) {
  const [s, setS] = useState<Settings>(initial)
  const [status, setStatus] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(s)

  useEffect(
    () => () => {
      if (timer.current !== undefined) {
        window.clearTimeout(timer.current)
        void saveSettings(latest.current)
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
        await saveSettings(next)
        setStatus('✓ Enregistré')
      } catch {
        setStatus('⚠️ Non enregistré')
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
    const data = await exportAll()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    downloadBlob(blob, `devis-ginier-export-${toISODate(new Date())}.json`)
  }

  async function onImport(file: File | undefined) {
    if (!file) return
    try {
      const data: unknown = JSON.parse(await file.text())
      if (!confirm('Importer ce fichier ? Les devis portant le même identifiant seront remplacés.')) return
      const res = await importAll(data)
      alert(`${res.quotes} devis importé(s). Rechargement…`)
      window.location.reload()
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Fichier invalide.')
    }
  }

  return (
    <>
      <Header title="Paramètres" right={<span className="text-xs text-creme/80">{status}</span>} />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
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
            <img src={s.logo || '/mascotte.svg'} alt="Logo" className="h-16 w-16 rounded-xl bg-creme object-contain" />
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
                      <Field label="Unité" value={item.unit} placeholder="h, forfait…" onChange={(e) => patch({ unit: e.target.value })} />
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

        <Card title="Conditions (bas du PDF)">
          <TextArea
            rows={6}
            value={s.conditions}
            placeholder="Conditions générales, assurance, modalités de paiement… (à rédiger)"
            onChange={(e) => update({ ...s, conditions: e.target.value })}
          />
        </Card>

        <Card title="Sauvegarde">
          <p className="mb-3 text-sm text-encre/70">
            Les données sont pour l’instant stockées sur cet appareil uniquement. Exportez-les régulièrement.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onExport}>⬇️ Exporter (JSON)</Button>
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-vert/25 bg-white px-4 font-semibold text-vert">
              ⬆️ Importer un export
              <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => onImport(e.target.files?.[0])} />
            </label>
          </div>
        </Card>

        <p className="pb-4 text-center text-xs text-encre/40">Devis Ginier & Co · v{__APP_VERSION__}</p>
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
