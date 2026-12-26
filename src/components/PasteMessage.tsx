import { useRef, useState } from 'react'
import { foundSummary, parseClientMessage, type ParsedMessage } from '../lib/clientMessage'
import { readReceiptText } from '../lib/receipt'
import { Icon } from './Icons'
import { Button, Sheet } from './ui'

const today = () => new Date().toISOString().slice(0, 10)

/**
 * « Coller un message » : le message du client (WhatsApp, SMS, e-mail) ou une capture d'écran de la conversation
 * est lu sur l'appareil, sans IA ; on voit ce qui a été trouvé avant de remplir le devis.
 */
export function PasteMessage({ open, onClose, onApply }: { open: boolean; onClose: () => void; onApply: (p: ParsedMessage) => void }) {
  const [text, setText] = useState('')
  const [found, setFound] = useState<ParsedMessage | null>(null)
  const [ocr, setOcr] = useState<{ progress: number } | null>(null)
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  function close() {
    setFound(null)
    setErr('')
    onClose()
  }

  async function pasteFromClipboard() {
    setErr('')
    try {
      const t = await navigator.clipboard.readText()
      if (t.trim()) setText((x) => (x.trim() ? `${x.trim()}\n${t}` : t))
      else setErr('Rien à coller : copiez d’abord le message dans WhatsApp (appui long → Copier).')
    } catch {
      setErr('Collez le message dans la zone ci-dessous (appui long → Coller).')
    }
  }

  async function readScreenshot(file: File | undefined) {
    if (!file) return
    setErr('')
    setOcr({ progress: 0 })
    try {
      const t = await readReceiptText(file, (p) => setOcr({ progress: p }))
      if (!t.trim()) setErr('Aucun texte trouvé sur cette image.')
      else setText((x) => (x.trim() ? `${x.trim()}\n${t}` : t))
    } catch {
      setErr('Lecture de l’image impossible.')
    } finally {
      setOcr(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function read() {
    const p = parseClientMessage(text, today())
    if (foundSummary(p).length === 0) {
      setErr('Rien de reconnaissable dans ce message (adresse, date, téléphone, objets…). Remplissez le devis à la main.')
      return
    }
    setErr('')
    setFound(p)
  }

  const rows = found ? foundSummary(found) : []

  return (
    <Sheet open={open} onClose={close} title="Coller un message du client">
      {!found ? (
        <div className="space-y-3">
          <p className="text-sm text-encre/70">
            Copiez le message du client (WhatsApp, SMS, e-mail) et collez-le ici, ou lisez une capture d’écran de la conversation.
            L’app y cherche le nom, le téléphone, la date, les adresses, les étages et les objets. Lu sur ce téléphone, rien n’est
            envoyé ailleurs.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => void pasteFromClipboard()}>
              <Icon name="message" size={20} />
              Coller
            </Button>
            <Button variant="secondary" disabled={!!ocr} onClick={() => fileRef.current?.click()}>
              <Icon name="image" size={20} />
              Capture
            </Button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void readScreenshot(e.target.files?.[0])} />
          {ocr && (
            <div className="rounded-xl bg-vert/5 p-3 text-sm text-encre/70 ring-1 ring-vert/15" role="status">
              Lecture de la capture… {Math.round(ocr.progress * 100)} %
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-vert/10">
                <div className="h-full bg-vert transition-all" style={{ width: `${Math.round(ocr.progress * 100)}%` }} />
              </div>
            </div>
          )}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={9}
            aria-label="Message du client"
            placeholder="Bonjour, je déménage le 15 mars de la rue de Lausanne 12, 1201 Genève (3e sans ascenseur) au chemin des Vignes 4, 1225 Chêne-Bourg. J’ai un canapé, 2 lits, une armoire 200x60x220…"
            className="w-full rounded-2xl border border-vert/15 bg-white p-3 text-[16px] outline-none focus:border-vert focus:ring-2 focus:ring-vert/20"
          />
          {err && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">{err}</p>}
          <div className="flex gap-2">
            {text && (
              <Button variant="ghost" onClick={() => setText('')}>
                Effacer
              </Button>
            )}
            <Button className="flex-1" disabled={!text.trim() || !!ocr} onClick={read}>
              Lire le message
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-encre/70">Trouvé dans le message (seuls les champs encore vides du devis seront remplis) :</p>
          <dl className="divide-y divide-vert/10 rounded-2xl bg-white px-4 ring-1 ring-vert/10">
            {rows.map((r) => (
              <div key={r.label} className="py-2.5">
                <dt className="text-xs font-semibold tracking-wide text-encre/50 uppercase">{r.label}</dt>
                <dd className="text-[15px] text-encre">{r.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-encre/50">Lecture automatique, sans IA : vérifiez chaque étape ensuite, des erreurs sont possibles.</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setFound(null)}>
              Modifier le texte
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                onApply(found)
                setText('')
                close()
              }}
            >
              <Icon name="check" size={20} />
              Remplir le devis
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
