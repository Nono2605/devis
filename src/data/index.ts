/**
 * Point d'entrée unique des données pour l'app.
 * - Supabase configuré (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY) → Supabase.
 * - Sinon, en développement → mode démo (stockage local).
 * - Sinon, en production → erreur de configuration (voir App).
 */
import { createLocalStore } from './local'
import { createSupabaseStore } from './supabase'
import { supabase } from './supabaseClient'
import type { DataStore } from './types'

export type DataMode = 'supabase' | 'demo' | 'unconfigured'

export const dataMode: DataMode = supabase ? 'supabase' : import.meta.env.DEV ? 'demo' : 'unconfigured'

type Listener = () => void
const listeners = new Set<Listener>()

/** Prévient les écrans qu'il faut recharger (après une écriture, ou au retour sur l'app). */
export function notifyChange() {
  listeners.forEach((l) => l())
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const MUTATIONS = [
  'createQuote',
  'saveQuote',
  'deleteQuote',
  'addEvent',
  'createClient',
  'updateClient',
  'saveSettings',
  'importQuote',
  'createInvoice',
  'saveInvoiceDraft',
  'deleteInvoiceDraft',
  'issueInvoice',
  'setInvoicePaid',
  'addInvoiceEvent',
  'createExpense',
  'saveExpense',
  'deleteExpense',
  'createWorkEntries',
  'saveWorkEntry',
  'deleteWorkEntry',
  'addEmployeeDocument',
  'deleteEmployeeDocument',
  'setRequestStatus',
  'deleteRequest',
  'createRequestLink',
  'deleteRequestLink',
] as const satisfies readonly (keyof DataStore)[]

function withNotifications(store: DataStore): DataStore {
  const wrapped: DataStore = { ...store }
  for (const key of MUTATIONS) {
    const fn = store[key] as (...args: unknown[]) => Promise<unknown>
    ;(wrapped as unknown as Record<string, unknown>)[key] = async (...args: unknown[]) => {
      const result = await fn(...args)
      notifyChange()
      return result
    }
  }
  return wrapped
}

const base: DataStore = supabase ? createSupabaseStore(supabase) : createLocalStore()

export const data: DataStore = withNotifications(base)

// Synchronisation entre appareils : on recharge quand l'app revient au premier plan.
if (typeof window !== 'undefined') {
  let last = Date.now()
  const refresh = () => {
    if (document.visibilityState !== 'visible') return
    if (Date.now() - last < 2000) return
    last = Date.now()
    notifyChange()
  }
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('focus', refresh)
  window.addEventListener('online', refresh)
  // en mode démo, synchronisation entre onglets
  window.addEventListener('storage', (e) => e.key?.startsWith('ginier.') && notifyChange())
}

export type { DataStore } from './types'
