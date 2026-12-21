/**
 * Notifications push côté app : abonnement de cet appareil, préférences, essai.
 * La clé publique VAPID est fournie par l'Edge Function « notify » (rien à configurer dans Vercel).
 */
import { supabase } from '../data/supabaseClient'

export interface PushPrefs {
  quotes: boolean
  invoices: boolean
  /** Nouvelles demandes du formulaire du site */
  requests: boolean
}

export type PushSupport =
  | 'ok'
  /** iPhone/iPad dans Safari : il faut l'app ajoutée à l'écran d'accueil */
  | 'ios-browser'
  | 'unsupported'
  /** mode démo, sans Supabase */
  | 'demo'

export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function pushSupport(): PushSupport {
  if (!supabase) return 'demo'
  const capable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  if (isIOS() && !isStandalone()) return 'ios-browser'
  return capable ? 'ok' : 'unsupported'
}

function deviceLabel(): string {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad'
  if (/Android/.test(ua)) return 'Android'
  if (/Macintosh/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'PC Windows'
  return 'Navigateur'
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.getRegistration()
  if (reg) return navigator.serviceWorker.ready
  throw new Error('L’app n’est pas encore installée sur cet appareil : rechargez la page puis réessayez.')
}

async function functionError(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const body = (await ctx.json().catch(() => null)) as { error?: string } | null
    if (body?.error) return body.error
  }
  if (error instanceof Error && /Failed to send|fetch/i.test(error.message))
    return 'Fonction « notify » introuvable sur Supabase (voir README, notifications).'
  return error instanceof Error ? error.message : 'Erreur inconnue'
}

/** Abonnement actuel de cet appareil (ou null) et ses préférences enregistrées. */
export async function currentPush(): Promise<{ endpoint: string; prefs: PushPrefs } | null> {
  if (pushSupport() !== 'ok' || !supabase) return null
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return null
  const { data } = await supabase
    .from('push_subscriptions')
    .select('quotes, invoices, requests')
    .eq('endpoint', sub.endpoint)
    .maybeSingle()
  // abonné côté navigateur mais inconnu de la base (autre compte, appareil supprimé) : à refaire
  if (!data) return null
  const row = data as { quotes: boolean; invoices: boolean; requests?: boolean }
  return { endpoint: sub.endpoint, prefs: { quotes: row.quotes, invoices: row.invoices, requests: row.requests ?? true } }
}

/** Demande l'autorisation puis abonne cet appareil. À appeler depuis un toucher (exigé par iOS). */
export async function enablePush(prefs: PushPrefs): Promise<void> {
  if (!supabase) throw new Error('Notifications indisponibles en mode démo.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted')
    throw new Error(
      permission === 'denied'
        ? 'Notifications refusées. Réglages de l’iPhone → Notifications → Devis Ginier → Autoriser.'
        : 'Autorisation non donnée.',
    )
  const { data, error } = await supabase.functions.invoke<{ publicKey: string }>('notify', { method: 'GET' })
  if (error || !data?.publicKey) throw new Error(await functionError(error))

  const reg = await registration()
  let sub = await reg.pushManager.getSubscription()
  const wanted = keyBytes(data.publicKey)
  const current = sub?.options.applicationServerKey
  if (sub && current && !sameKey(new Uint8Array(current), wanted)) {
    await sub.unsubscribe()
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted })
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
  const res = await supabase.rpc('save_push_subscription', {
    p_endpoint: json.endpoint ?? sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_device: deviceLabel(),
    p_quotes: prefs.quotes,
    p_invoices: prefs.invoices,
  })
  if (res.error) throw new Error(res.error.message)
  // (la fonction d'enregistrement ne connaît que devis et factures : les demandes à part)
  await supabase.from('push_subscriptions').update({ requests: prefs.requests }).eq('endpoint', json.endpoint ?? sub.endpoint)
}

function sameKey(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

export async function savePushPrefs(endpoint: string, prefs: PushPrefs): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('push_subscriptions').update(prefs).eq('endpoint', endpoint)
  if (error) throw new Error(error.message)
}

/** Désabonne cet appareil (navigateur et base). */
export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  if (supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

/** Envoie une notification d'essai à tous les appareils de ce compte. */
export async function testPush(): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.functions.invoke('notify', { method: 'POST', body: { test: true } })
  if (error) throw new Error(await functionError(error))
}

/** Toucher une notification avec l'app déjà ouverte : le service worker demande d'ouvrir l'écran. */
export function listenPushNavigation(): void {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ type?: string; hash?: string }>) => {
    const hash = e.data?.hash
    if (e.data?.type === 'open-hash' && typeof hash === 'string' && hash.startsWith('#/')) window.location.hash = hash
  })
}
