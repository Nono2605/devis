import { useState } from 'react'
import checkSql from '../../supabase/verifier_installation.sql?raw'
import { functionsUrl } from '../data/supabaseClient'
import { checkFunction, FUNCTION_NAMES, type FunctionCheck } from '../lib/installCheck'
import { Icon } from './Icons'
import { Button, Card } from './ui'

/** Réglages → Sauvegarde : les fonctions sont-elles à jour, et le script SQL qui liste les migrations faites ou à lancer. */
export function InstallCheckCard() {
  const [checks, setChecks] = useState<FunctionCheck[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  async function run() {
    setBusy(true)
    setChecks(await Promise.all(FUNCTION_NAMES.map((n) => checkFunction(functionsUrl, n))))
    setBusy(false)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(checkSql)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Card title="Vérifier l’installation">
      <p className="mb-2 text-sm font-semibold text-vert">Edge Functions</p>
      <Button variant="secondary" className="w-full" onClick={() => void run()} disabled={busy}>
        {busy ? 'Vérification…' : 'Vérifier les fonctions'}
      </Button>
      {checks && (
        <ul className="mt-3 space-y-2 text-sm">
          {checks.map((c) => (
            <li key={c.name} className={`rounded-xl px-3 py-2 ${c.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
              <span className="font-semibold">
                {c.ok ? '✓' : '✗'} {c.name}
              </span>{' '}
              — {c.message}
            </li>
          ))}
        </ul>
      )}

      <p className="mb-2 mt-5 text-sm font-semibold text-vert">Base de données (migrations)</p>
      <p className="mb-3 text-sm text-encre/70">
        Copiez le script, collez-le dans Supabase → SQL Editor, puis Run. Il ne modifie rien : il liste chaque migration avec « ✓ fait » ou
        « ✗ à lancer » (fichier à coller depuis supabase/migrations sur GitHub).
      </p>
      <Button variant="secondary" className="w-full" onClick={() => void copy()}>
        <Icon name={copied ? 'check' : 'download'} size={18} /> {copied ? 'Script copié' : 'Copier le script de vérification'}
      </Button>
    </Card>
  )
}
