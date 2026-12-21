import { useState } from 'react'
import { teamMessage } from '../lib/planning'
import { normalizePhoneForWhatsApp, whatsappUrl } from '../lib/phone'
import type { Employee, Quote } from '../types'
import { Icon } from './Icons'

/**
 * Envoyer le rendez-vous à un employé sur WhatsApp (devis accepté seulement).
 * Message préparé, sans les prix. Sans numéro enregistré : WhatsApp demande le contact (ou un groupe).
 */
export function TeamWhatsApp({
  quote,
  contact,
  employees,
  onSent,
}: {
  quote: Pick<Quote, 'number' | 'moveDate' | 'moveTime' | 'lines' | 'origin' | 'destination' | 'volume' | 'notes'>
  contact: { name: string; phone: string }
  employees: Employee[]
  onSent?: (who: string) => void
}) {
  const [open, setOpen] = useState(false)
  const team = employees.filter((e) => e.active && e.name.trim())
  const link = 'flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-creme'

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366]/15 px-4 text-sm font-semibold text-[#0b6b3a] hover:bg-[#25D366]/25"
      >
        <Icon name="phone" size={20} /> Prévenir l’équipe sur WhatsApp
      </button>
      {open && (
        <ul className="mt-2 divide-y divide-vert/10 rounded-xl ring-1 ring-vert/10">
          {team.map((e) => {
            const hasPhone = Boolean(normalizePhoneForWhatsApp(e.phone ?? ''))
            return (
              <li key={e.id}>
                <a
                  href={whatsappUrl(e.phone ?? '', teamMessage(quote, contact, e.name))}
                  target="_blank"
                  rel="noreferrer"
                  className={link}
                  onClick={() => onSent?.(e.name.trim())}
                >
                  <span className="flex-1">{e.name.trim()}</span>
                  <span className="text-xs text-encre/50">{hasPhone ? e.phone : 'choisir le contact'}</span>
                </a>
              </li>
            )
          })}
          <li>
            <a
              href={whatsappUrl('', teamMessage(quote, contact))}
              target="_blank"
              rel="noreferrer"
              className={`${link} text-vert`}
              onClick={() => onSent?.('un contact ou un groupe')}
            >
              Autre contact ou groupe WhatsApp…
            </a>
          </li>
          {team.length === 0 && (
            <li className="px-3 py-2 text-xs text-encre/60">
              Ajoutez vos employés et leur mobile dans Réglages → Équipe pour les retrouver ici.
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
