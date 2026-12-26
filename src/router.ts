import { useEffect, useState } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'list' }
  | { name: 'quote'; id: string; action?: QuoteAction }
  | { name: 'newQuote'; clientId: string | null; requestId: string | null }
  | { name: 'clients' }
  | { name: 'client'; id: string }
  | { name: 'newClient' }
  | { name: 'settings'; section: SettingsSection }
  | { name: 'more' }
  | { name: 'export' }
  | { name: 'revenue' }
  | { name: 'expenses' }
  | { name: 'expense'; id: string }
  | { name: 'planning' }
  | { name: 'employees' }
  | { name: 'employee'; id: string }
  | { name: 'hours' }
  | { name: 'hoursEntry'; id: string }
  | { name: 'invoices' }
  | { name: 'invoice'; id: string }
  | { name: 'newInvoice'; clientId: string | null }
  | { name: 'requests' }
  /** Formulaire public envoyé à un client (sans connexion) */
  | { name: 'publicForm'; token: string }
  | { name: 'request'; id: string }

export type QuoteAction = 'relancer' | 'envoyer'

export const SETTINGS_SECTIONS = ['entreprise', 'devis', 'prestations', 'facturation', 'depenses', 'equipe', 'notifications', 'sauvegarde'] as const
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  // nouveau devis : formulaire par étapes (option ?client=<id>)
  const fresh = /^\/devis\/nouveau(?:\?(.*))?$/.exec(path)
  if (fresh) {
    const params = new URLSearchParams(fresh[1] ?? '')
    return { name: 'newQuote', clientId: params.get('client'), requestId: params.get('demande') }
  }
  const quote = /^\/devis\/([^/?]+)(?:\/(relancer|envoyer))?$/.exec(path)
  if (quote?.[1])
    return { name: 'quote', id: decodeURIComponent(quote[1]), ...(quote[2] ? { action: quote[2] as QuoteAction } : {}) }
  if (path === '/devis') return { name: 'list' }
  if (path === '/clients/nouveau') return { name: 'newClient' }
  const client = /^\/clients\/([^/]+)$/.exec(path)
  if (client?.[1]) return { name: 'client', id: decodeURIComponent(client[1]) }
  if (path === '/clients') return { name: 'clients' }
  const settings = /^\/parametres\/([a-z]+)$/.exec(path)
  if (settings?.[1] && (SETTINGS_SECTIONS as readonly string[]).includes(settings[1]))
    return { name: 'settings', section: settings[1] as SettingsSection }
  if (path === '/plus' || path === '/parametres') return { name: 'more' }
  if (path === '/export') return { name: 'export' }
  if (path === '/revenus') return { name: 'revenue' }
  const expense = /^\/depenses\/([^/]+)$/.exec(path)
  if (expense?.[1]) return { name: 'expense', id: decodeURIComponent(expense[1]) }
  if (path === '/depenses') return { name: 'expenses' }
  if (path === '/planning') return { name: 'planning' }
  const employee = /^\/employes\/([^/]+)$/.exec(path)
  if (employee?.[1]) return { name: 'employee', id: decodeURIComponent(employee[1]) }
  if (path === '/employes') return { name: 'employees' }
  const hours = /^\/heures\/([^/]+)$/.exec(path)
  if (hours?.[1]) return { name: 'hoursEntry', id: decodeURIComponent(hours[1]) }
  if (path === '/heures') return { name: 'hours' }
  const freshInvoice = /^\/factures\/nouvelle(?:\?(.*))?$/.exec(path)
  if (freshInvoice) return { name: 'newInvoice', clientId: new URLSearchParams(freshInvoice[1] ?? '').get('client') }
  const invoice = /^\/factures\/([^/]+)$/.exec(path)
  if (invoice?.[1]) return { name: 'invoice', id: decodeURIComponent(invoice[1]) }
  if (path === '/factures') return { name: 'invoices' }
  const form = /^\/formulaire\/([^/?]+)$/.exec(path)
  if (form?.[1]) return { name: 'publicForm', token: decodeURIComponent(form[1]) }
  const request = /^\/demandes\/([^/]+)$/.exec(path)
  if (request?.[1]) return { name: 'request', id: decodeURIComponent(request[1]) }
  if (path === '/demandes') return { name: 'requests' }
  return { name: 'home' }
}

/** Dernier écran de liste visité (accueil, devis, clients…), pour le bouton retour d'un devis. */
let backHash = '#/devis'
function rememberBack(hash: string) {
  if (!/^#\/(devis|factures|depenses|heures|demandes)\/./.test(hash)) backHash = hash || '#/'
}
if (typeof window !== 'undefined') rememberBack(window.location.hash)

export function backTarget(): string {
  return backHash
}

export function navigate(path: string) {
  window.location.hash = path
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash))
  useEffect(() => {
    const onChange = (e: HashChangeEvent) => {
      rememberBack(new URL(e.oldURL).hash)
      setRoute(parseHash(window.location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
