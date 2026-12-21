import { useCallback, useEffect, useRef, useState } from 'react'
import type { Client, Expense, WorkEntry, Invoice, Member, QuoteRequest, QuoteSummary, RequestLink, Settings } from '../types'
import { data, subscribe } from '.'
import { DEFAULT_SETTINGS } from './defaults'
import type { ClientEvent } from './types'

export interface Loaded<T> {
  data: T
  loading: boolean
  error: string | null
  reload: () => void
}

/** Charge des données et les recharge après chaque modification (ou retour sur l'app). */
export function useData<T>(load: () => Promise<T>, initial: T, deps: unknown[]): Loaded<T> {
  const [state, setState] = useState<{ data: T; loading: boolean; error: string | null }>({
    data: initial,
    loading: true,
    error: null,
  })
  const loadRef = useRef(load)
  loadRef.current = load
  const seq = useRef(0)

  const reload = useCallback(() => {
    const n = ++seq.current
    loadRef
      .current()
      .then((d) => n === seq.current && setState({ data: d, loading: false, error: null }))
      .catch(
        (e: unknown) =>
          n === seq.current &&
          setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : 'Erreur de chargement' })),
      )
  }, [])

  useEffect(() => {
    setState((s) => ({ ...s, loading: true }))
    reload()
    return subscribe(reload)
  }, deps)

  return { ...state, reload }
}

export function useQuotes(): Loaded<QuoteSummary[]> {
  return useData(() => data.listQuotes(), [], [])
}

export function useClientQuotes(clientId: string): Loaded<QuoteSummary[]> {
  return useData(() => data.listClientQuotes(clientId), [], [clientId])
}

export function useClients(search: string): Loaded<Client[]> {
  return useData(() => data.listClients(search), [], [search])
}

export function useClientEvents(clientId: string): Loaded<ClientEvent[]> {
  return useData(() => data.listClientEvents(clientId), [], [clientId])
}

export function useInvoices(): Loaded<Invoice[]> {
  return useData(() => data.listInvoices(), [], [])
}

export function useClientInvoices(clientId: string): Loaded<Invoice[]> {
  return useData(() => data.listClientInvoices(clientId), [], [clientId])
}

export function useQuoteInvoices(quoteId: string): Loaded<Invoice[]> {
  return useData(() => data.listQuoteInvoices(quoteId), [], [quoteId])
}

export function useExpenses(): Loaded<Expense[]> {
  return useData(() => data.listExpenses(), [], [])
}

export function useQuoteExpenses(quoteId: string): Loaded<Expense[]> {
  return useData(() => data.listQuoteExpenses(quoteId), [], [quoteId])
}

export function useWorkEntries(): Loaded<WorkEntry[]> {
  return useData(() => data.listWorkEntries(), [], [])
}

export function useQuoteWorkEntries(quoteId: string): Loaded<WorkEntry[]> {
  return useData(() => data.listQuoteWorkEntries(quoteId), [], [quoteId])
}

export function useSettings(): Loaded<Settings> & { settings: Settings } {
  const r = useData(() => data.getSettings(), DEFAULT_SETTINGS, [])
  return { ...r, settings: r.data }
}

/** Noms des membres, pour afficher qui a fait quoi dans l'historique. */
export function useMemberNames(): Map<string, string> {
  const { data: members } = useData<Member[]>(() => data.listMembers(), [], [])
  return new Map(members.map((m) => [m.userId, m.name]))
}

/** Valeur qui ne change qu'après `delay` ms sans modification (recherche). */
export function useDebounced<T>(value: T, delay = 250): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return v
}

export function useRequests(): Loaded<QuoteRequest[]> {
  return useData(() => data.listRequests(), [], [])
}

export function useRequest(id: string): Loaded<QuoteRequest | null> {
  return useData(() => data.getRequest(id), null, [id])
}

export function useQuoteRequest(quoteId: string): Loaded<QuoteRequest | null> {
  return useData(() => data.getQuoteRequest(quoteId), null, [quoteId])
}

export function useRequestLinks(): Loaded<RequestLink[]> {
  return useData(() => data.listRequestLinks(), [], [])
}
