/**
 * Edge Function « notify » : notifications push du matin (devis à relancer, factures en retard).
 *
 * - GET                          → { publicKey } : clé VAPID publique, pour abonner un appareil.
 * - POST + en-tête x-cron-secret → envoi du matin (tâche planifiée, voir supabase/cron_notify.sql).
 *                                  ?dry=1 : liste ce qui serait envoyé, sans rien envoyer ni écrire.
 * - POST + jeton d'un membre     → notification d'essai sur ses propres appareils.
 *
 * Secrets : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (« https://ginier-co.ch », simple identifiant), CRON_SECRET.
 * Déploiement : supabase functions deploy notify --no-verify-jwt (le contrôle est fait ici).
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  invoiceDue,
  invoiceKey,
  invoicesMessage,
  quoteDue,
  quoteKey,
  quotesMessage,
  recentlyNotified,
  type NotifyInvoice,
  type NotifyQuote,
  type PushMessage,
} from '../_shared/notifyRules.ts'
import { sendPush, type VapidKeys } from '../_shared/webpush.ts'
import { FUNCTION_VERSION } from '../_shared/version.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

interface Sub {
  id: string
  endpoint: string
  p256dh: string
  auth: string
  quotes: boolean
  invoices: boolean
}

function vapid(): VapidKeys | null {
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')?.trim()
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')?.trim()
  const subject = Deno.env.get('VAPID_SUBJECT')?.trim()
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null
}

/** Envoie à chaque appareil ; supprime ceux que le service push déclare expirés. */
async function deliver(sb: SupabaseClient, keys: VapidKeys, jobs: { sub: Sub; message: PushMessage }[]) {
  const sent: { sub: string; tag: string }[] = []
  const failed: { sub: string; tag: string; error: string }[] = []
  const gone = new Set<string>()
  for (const { sub, message } of jobs) {
    try {
      const r = await sendPush(sub, message, keys)
      if (r.ok) sent.push({ sub: sub.id, tag: message.tag })
      else {
        if (r.gone) gone.add(sub.id)
        failed.push({ sub: sub.id, tag: message.tag, error: r.error ?? `HTTP ${r.status}` })
      }
    } catch (e) {
      failed.push({ sub: sub.id, tag: message.tag, error: e instanceof Error ? e.message : String(e) })
    }
  }
  if (gone.size) await sb.from('push_subscriptions').delete().in('id', [...gone])
  const ok = [...new Set(sent.map((s) => s.sub))]
  if (ok.length) await sb.from('push_subscriptions').update({ last_sent_at: new Date().toISOString() }).in('id', ok)
  return { sent, failed, removed: gone.size }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const keys = vapid()

  if (req.method === 'GET') {
    if (!keys) return json({ error: 'Notifications non configurées (secrets VAPID manquants)', version: FUNCTION_VERSION }, 503)
    return json({ publicKey: keys.publicKey, version: FUNCTION_VERSION })
  }
  if (req.method !== 'POST') return json({ error: 'méthode non prise en charge' }, 405)
  if (!keys) return json({ error: 'Notifications non configurées (secrets VAPID manquants)' }, 503)

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
  const secret = Deno.env.get('CRON_SECRET')
  const cronSecret = req.headers.get('x-cron-secret')

  // ---- Notification d'essai : un membre connecté, sur ses propres appareils (RLS)
  if (!cronSecret) {
    const authorization = req.headers.get('Authorization') ?? ''
    if (!/^Bearer\s+\S+/.test(authorization)) return json({ error: 'non autorisé' }, 401)
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      auth: { persistSession: false },
      global: { headers: { Authorization: authorization } },
    })
    const { data, error } = await asUser.from('push_subscriptions').select('id, endpoint, p256dh, auth, quotes, invoices')
    if (error) return json({ error: error.message }, 401)
    const subs = (data ?? []) as Sub[]
    if (!subs.length) return json({ error: 'Aucun appareil abonné sur ce compte' }, 404)
    const message: PushMessage = {
      title: 'Notifications activées',
      body: 'Vous recevrez ici les devis à relancer, les factures en retard et les nouvelles demandes du site.',
      url: '#/',
      tag: 'essai',
    }
    const result = await deliver(service, keys, subs.map((sub) => ({ sub, message })))
    return json(result, result.sent.length ? 200 : 502)
  }

  // ---- Envoi du matin (tâche planifiée)
  if (!secret || cronSecret !== secret) return json({ error: 'non autorisé' }, 401)
  const dry = new URL(req.url).searchParams.get('dry') === '1'
  const now = new Date()

  const settingsRes = await service.from('settings').select('data').eq('id', 1).maybeSingle()
  if (settingsRes.error) return json({ error: settingsRes.error.message }, 500)
  const days = Math.max(1, Number((settingsRes.data?.data as { reminderDays?: number } | null)?.reminderDays) || 5)

  const subsRes = await service.from('push_subscriptions').select('id, endpoint, p256dh, auth, quotes, invoices')
  if (subsRes.error) return json({ error: subsRes.error.message }, 500)
  const subs = (subsRes.data ?? []) as Sub[]

  const quotesRes = await service
    .from('quotes')
    .select('id, number, status, total, no_reminder, sent_at, client:clients(name), quote_events(type, created_at)')
    .in('status', ['envoye', 'relance'])
    .eq('no_reminder', false)
  if (quotesRes.error) return json({ error: quotesRes.error.message }, 500)
  const invoicesRes = await service
    .from('invoices')
    .select('id, number, kind, status, total, due_date, client:clients(name), invoice_events(type, created_at)')
    .eq('kind', 'invoice')
    .eq('status', 'issued')
  if (invoicesRes.error) return json({ error: invoicesRes.error.message }, 500)

  type QRow = {
    id: string; number: string; status: string; total: number | string; no_reminder: boolean; sent_at: string | null
    client: { name: string } | null; quote_events: { type: string; created_at: string }[]
  }
  type IRow = {
    id: string; number: string; kind: string; status: string; total: number | string; due_date: string | null
    client: { name: string } | null; invoice_events: { type: string; created_at: string }[]
  }
  const quotes: NotifyQuote[] = ((quotesRes.data ?? []) as unknown as QRow[]).map((r) => ({
    id: r.id, number: r.number, status: r.status, noReminder: r.no_reminder, sentAt: r.sent_at,
    clientName: r.client?.name ?? '', total: Number(r.total),
    events: r.quote_events.map((e) => ({ type: e.type, at: e.created_at })),
  }))
  const invoices: NotifyInvoice[] = ((invoicesRes.data ?? []) as unknown as IRow[]).map((r) => ({
    id: r.id, number: r.number, kind: r.kind, status: r.status, dueDate: r.due_date,
    clientName: r.client?.name ?? '', total: Number(r.total),
    events: r.invoice_events.map((e) => ({ type: e.type, at: e.created_at })),
  }))

  const dueQuotes = quotes.filter((q) => quoteDue(q, days, now)).sort((a, b) => a.number.localeCompare(b.number))
  const dueInvoices = invoices.filter((i) => invoiceDue(i, days, now)).sort((a, b) => a.number.localeCompare(b.number))
  const keysToCheck = [...dueQuotes.map((q) => quoteKey(q.id)), ...dueInvoices.map((i) => invoiceKey(i.id))]
  const logRes = keysToCheck.length
    ? await service.from('push_log').select('item_key, notified_at').in('item_key', keysToCheck)
    : { data: [], error: null }
  if (logRes.error) return json({ error: logRes.error.message }, 500)
  const lastLog = new Map((logRes.data ?? []).map((l: { item_key: string; notified_at: string }) => [l.item_key, l.notified_at]))

  const newQuotes = dueQuotes.filter((q) => !recentlyNotified(lastLog.get(quoteKey(q.id)), days, now))
  const newInvoices = dueInvoices.filter((i) => !recentlyNotified(lastLog.get(invoiceKey(i.id)), days, now))
  const quoteMsg = quotesMessage(newQuotes)
  const invoiceMsg = invoicesMessage(newInvoices, now)

  const jobs: { sub: Sub; message: PushMessage }[] = []
  for (const sub of subs) {
    if (quoteMsg && sub.quotes) jobs.push({ sub, message: quoteMsg })
    if (invoiceMsg && sub.invoices) jobs.push({ sub, message: invoiceMsg })
  }
  const summary = {
    devices: subs.length,
    quotes: newQuotes.map((q) => q.number),
    invoices: newInvoices.map((i) => i.number),
    alreadyNotified: [
      ...dueQuotes.filter((q) => !newQuotes.includes(q)).map((q) => q.number),
      ...dueInvoices.filter((i) => !newInvoices.includes(i)).map((i) => i.number),
    ],
  }
  if (dry) return json({ dry: true, ...summary, messages: jobs.length })
  if (!jobs.length) return json({ ...summary, sent: [], failed: [], removed: 0 })

  const result = await deliver(service, keys, jobs)
  // on note seulement ce qui a atteint au moins un appareil
  const deliveredTags = new Set(result.sent.map((s) => s.tag))
  const logged = [
    ...(deliveredTags.has('devis') ? newQuotes.map((q) => quoteKey(q.id)) : []),
    ...(deliveredTags.has('factures') ? newInvoices.map((i) => invoiceKey(i.id)) : []),
  ]
  if (logged.length) {
    const at = now.toISOString()
    const up = await service.from('push_log').upsert(logged.map((item_key) => ({ item_key, notified_at: at })))
    if (up.error) return json({ ...summary, ...result, error: `journal non écrit : ${up.error.message}` }, 207)
  }
  return json({ ...summary, ...result }, result.failed.length ? 207 : 200)
})
