/**
 * Edge Function « demande » : reçoit le formulaire de devis du site (ginier-co.ch/devis.html),
 * l'enregistre dans quote_requests et prévient les appareils abonnés (notification push).
 *
 * - POST, JSON ou formulaire classique. Pas de jeton : c'est un formulaire public.
 * - Protections : origine du site seulement (navigateurs), case anti-robot, tailles limitées,
 *   5 demandes par heure et par adresse IP (seule une empreinte est gardée), 60 par heure au total.
 *
 * Secrets : ceux de « notify » (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT) pour la notification ;
 * ALLOWED_ORIGINS (facultatif) pour changer les adresses du site autorisées.
 * Déploiement : supabase functions deploy demande --no-verify-jwt
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import { allowedOrigins, ipHash, parseRequest, requestMessage } from '../_shared/requestRules.ts'
import { sendPush } from '../_shared/webpush.ts'

const PER_IP_PER_HOUR = 5
const ALL_PER_HOUR = 60

Deno.serve(async (req) => {
  const origins = allowedOrigins(Deno.env.get('ALLOWED_ORIGINS'))
  const origin = req.headers.get('Origin')?.replace(/\/$/, '') ?? ''
  const cors: Record<string, string> = {
    'Access-Control-Allow-Origin': origins.includes(origin) ? origin : (origins[0] ?? ''),
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'méthode non prise en charge' }, 405)
  // un navigateur envoie toujours son origine : une autre page web ne peut pas utiliser ce formulaire
  if (origin && !origins.includes(origin)) return json({ error: 'origine non autorisée' }, 403)

  let payload: unknown
  try {
    const type = req.headers.get('Content-Type') ?? ''
    if (type.includes('application/json')) {
      const text = await req.text()
      if (text.length > 64_000) return json({ error: 'Demande trop longue' }, 413)
      payload = JSON.parse(text)
    } else {
      const form = await req.formData()
      const obj: Record<string, string[]> = {}
      for (const [k, v] of form.entries()) if (typeof v === 'string') (obj[k] ??= []).push(v)
      payload = obj
    }
  } catch {
    return json({ error: 'Formulaire illisible' }, 400)
  }

  const parsed = parseRequest(payload)
  if (!parsed.ok) return parsed.spam ? json({ ok: true }) : json({ error: parsed.error }, 400)

  const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || ''
  const salt = Deno.env.get('IP_SALT') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'ginier'
  const hash = ip ? await ipHash(ip, salt) : ''
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()

  const all = await sb.from('quote_requests').select('id', { count: 'exact', head: true }).gte('created_at', hourAgo)
  if (all.error) return json({ error: 'Enregistrement impossible pour le moment' }, 500)
  if ((all.count ?? 0) >= ALL_PER_HOUR) return json({ error: 'Trop de demandes en ce moment, réessayez plus tard' }, 429)
  if (hash) {
    const mine = await sb
      .from('quote_requests')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', hash)
      .gte('created_at', hourAgo)
    if (mine.error) return json({ error: 'Enregistrement impossible pour le moment' }, 500)
    if ((mine.count ?? 0) >= PER_IP_PER_HOUR) return json({ error: 'Trop de demandes envoyées, réessayez plus tard' }, 429)
  }

  const r = parsed.request
  const ins = await sb
    .from('quote_requests')
    .insert({ name: r.name, phone: r.phone, email: r.email, desired_date: r.desiredDate, data: r.data, ip_hash: hash })
    .select('id')
    .single()
  if (ins.error || !ins.data) return json({ error: 'Enregistrement impossible pour le moment' }, 500)
  const id = (ins.data as { id: string }).id

  // notification : un échec ne doit pas faire échouer la demande, déjà enregistrée
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')?.trim()
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')?.trim()
  const subject = Deno.env.get('VAPID_SUBJECT')?.trim()
  let notified = 0
  if (publicKey && privateKey && subject) {
    const subs = await sb.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('requests', true)
    const message = requestMessage(id, r)
    const gone: string[] = []
    for (const sub of (subs.data ?? []) as { id: string; endpoint: string; p256dh: string; auth: string }[]) {
      try {
        const res = await sendPush(sub, message, { publicKey, privateKey, subject })
        if (res.ok) notified++
        else if (res.gone) gone.push(sub.id)
      } catch {
        // appareil injoignable : tant pis, la demande est dans l'app
      }
    }
    if (gone.length) await sb.from('push_subscriptions').delete().in('id', gone)
  }
  return json({ ok: true, id, notified })
})
