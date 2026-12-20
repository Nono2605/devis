import { useEffect, useState } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'list' }
  | { name: 'quote'; id: string; action?: 'relancer' }
  | { name: 'clients' }
  | { name: 'client'; id: string }
  | { name: 'settings' }
  | { name: 'invoices' }
  | { name: 'invoice'; id: string }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  const quote = /^\/devis\/([^/]+)(\/relancer)?$/.exec(path)
  if (quote?.[1])
    return { name: 'quote', id: decodeURIComponent(quote[1]), ...(quote[2] ? { action: 'relancer' as const } : {}) }
  if (path === '/devis') return { name: 'list' }
  const client = /^\/clients\/([^/]+)$/.exec(path)
  if (client?.[1]) return { name: 'client', id: decodeURIComponent(client[1]) }
  if (path === '/clients') return { name: 'clients' }
  if (path === '/parametres') return { name: 'settings' }
  const invoice = /^\/factures\/([^/]+)$/.exec(path)
  if (invoice?.[1]) return { name: 'invoice', id: decodeURIComponent(invoice[1]) }
  if (path === '/factures') return { name: 'invoices' }
  return { name: 'home' }
}

/** Dernier écran de liste visité (accueil, devis, clients…), pour le bouton retour d'un devis. */
let backHash = '#/devis'
function rememberBack(hash: string) {
  if (!/^#\/(devis|factures)\/./.test(hash)) backHash = hash || '#/'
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
