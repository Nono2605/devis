/**
 * Edge Function « reminders » : relance automatique par e-mail (Resend).
 * Appelée chaque jour par pg_cron (voir supabase/cron_reminders.sql).
 *
 * N'envoie que si :
 * - la relance auto est activée dans Paramètres ;
 * - le devis est « envoyé » ou « relancé », coché « relance auto », pas « ne plus relancer » ;
 * - le client a un e-mail, le devis n'est pas expiré, et le dernier contact date d'au moins N jours ;
 * - moins de 2 relances automatiques ont déjà été envoyées pour ce devis.
 * Chaque envoi écrit un événement « reminder » (canal e-mail, meta.auto = true).
 *
 * Secrets : RESEND_API_KEY, REMINDER_FROM (« Ginier & Co <devis@domaine-verifie> »), CRON_SECRET.
 * Paramètre ?dry=1 : liste ce qui serait envoyé, sans rien envoyer ni écrire.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import { decide, reminderEmail, type ReminderCandidate } from '../_shared/reminderRules.ts'

const MAX_AUTO = 2

interface Row {
  id: string
  number: string
  status: string
  total: number | string
  valid_until: string | null
  move_date: string | null
  no_reminder: boolean
  auto_reminder: boolean
  sent_at: string | null
  client: { name: string; email: string } | null
  quote_events: { type: string; created_at: string; meta: { auto?: boolean } | null }[]
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET')
  if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ error: 'non autorisé' }, 401)

  const dry = new URL(req.url).searchParams.get('dry') === '1'
  const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })

  const { data: settingsRow, error: settingsError } = await sb.from('settings').select('data').eq('id', 1).maybeSingle()
  if (settingsError) return json({ error: settingsError.message }, 500)
  const settings = (settingsRow?.data ?? {}) as {
    autoReminder?: { enabled?: boolean }
    reminderDays?: number
    messages?: { reminder?: string }
    company?: { name?: string; email?: string }
  }
  if (!settings.autoReminder?.enabled) return json({ enabled: false, sent: [] })

  const template = settings.messages?.reminder?.trim()
  const company = settings.company?.name?.trim() || 'Ginier & Co'
  if (!template) return json({ error: 'Message de relance vide dans Paramètres' }, 400)

  const { data, error } = await sb
    .from('quotes')
    .select(
      'id, number, status, total, valid_until, move_date, no_reminder, auto_reminder, sent_at, ' +
        'client:clients(name, email), quote_events(type, created_at, meta)',
    )
    .in('status', ['envoye', 'relance'])
    .eq('auto_reminder', true)
    .eq('no_reminder', false)
  if (error) return json({ error: error.message }, 500)

  const now = new Date()
  const days = Math.max(1, Number(settings.reminderDays) || 5)
  const decisions = (data as unknown as Row[]).map((r) =>
    decide(
      {
        id: r.id,
        number: r.number,
        status: r.status,
        total: Number(r.total),
        validUntil: r.valid_until,
        moveDate: r.move_date,
        noReminder: r.no_reminder,
        autoReminder: r.auto_reminder,
        sentAt: r.sent_at,
        clientName: r.client?.name ?? '',
        clientEmail: r.client?.email ?? '',
        events: r.quote_events.map((e) => ({ type: e.type, at: e.created_at, auto: e.meta?.auto === true })),
      } satisfies ReminderCandidate,
      { days, max: MAX_AUTO, now },
    ),
  )

  const toSend = decisions.filter((d) => d.send)
  const skipped = decisions.filter((d) => !d.send).map((d) => ({ number: d.quote.number, reason: d.reason }))
  if (dry) return json({ enabled: true, dry: true, wouldSend: toSend.map((d) => d.quote.number), skipped })

  const apiKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('REMINDER_FROM')
  if (!apiKey || !from) return json({ error: 'RESEND_API_KEY ou REMINDER_FROM manquant' }, 500)
  const resendUrl = Deno.env.get('RESEND_API_URL') ?? 'https://api.resend.com/emails'

  const sent: string[] = []
  const failed: { number: string; error: string }[] = []
  for (const { quote } of toSend) {
    const { subject, text } = reminderEmail(quote, template, company)
    try {
      const res = await fetch(resendUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from,
          to: [quote.clientEmail.trim()],
          subject,
          text,
          ...(settings.company?.email ? { reply_to: settings.company.email } : {}),
        }),
      })
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string }
      if (!res.ok) throw new Error(body.message ?? `Resend ${res.status}`)

      const ev = await sb.from('quote_events').insert({
        quote_id: quote.id,
        type: 'reminder',
        channel: 'email',
        message: text,
        meta: { auto: true, resend_id: body.id ?? null },
      })
      if (ev.error) throw new Error(`e-mail envoyé mais historique non écrit : ${ev.error.message}`)
      const up = await sb.from('quotes').update({ status: 'relance' }).eq('id', quote.id).eq('status', quote.status)
      if (up.error) throw new Error(`e-mail envoyé mais statut non mis à jour : ${up.error.message}`)
      sent.push(quote.number)
    } catch (e) {
      failed.push({ number: quote.number, error: e instanceof Error ? e.message : String(e) })
    }
  }

  return json({ enabled: true, sent, failed, skipped }, failed.length ? 207 : 200)
})
