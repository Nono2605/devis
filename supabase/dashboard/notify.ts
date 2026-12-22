// FICHIER GÉNÉRÉ (npm run push:bundle) : ne pas modifier ici, mais dans supabase/functions/notify et _shared.
// À coller tel quel dans Supabase → Edge Functions → fonction « notify » (Verify JWT désactivé).
import { createClient } from "npm:@supabase/supabase-js@2";
// supabase/functions/_shared/reminderRules.ts
/** Date du jour à Genève (yyyy-mm-dd), pour comparer avec la validité du devis. */
function todayInZurich(now) {
	return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(now);
}
function formatCHF(value) {
	const scaled = Number((Math.abs(value) * 100).toFixed(6));
	const [int = "0", dec = "00"] = (Math.round(scaled) / 100).toFixed(2).split(".");
	return `CHF ${value < 0 ? "-" : ""}${int.replace(/\B(?=(\d{3})+(?!\d))/g, "'")}.${dec}`;
}
// supabase/functions/_shared/notifyRules.ts
/**
* Règles des notifications du matin (sans dépendance : Edge Function « notify » sous Deno,
* testée avec Vitest).
* - Devis à relancer : mêmes règles que la liste « À relancer » de l'app (src/lib/reminders.ts).
* - Facture en retard : émise, non payée, échéance dépassée, sans rappel de paiement depuis N jours.
* Un même devis ou une même facture n'est signalé qu'une fois tous les N jours (N = « Relancer après »).
*/
const DAY = 864e5;
const SLACK = 36e5;
function latest(events, types) {
	let last = null;
	for (const e of events) if (types.includes(e.type) && (!last || e.at > last)) last = e.at;
	return last;
}
function olderThan(iso, days, now) {
	return now.getTime() - new Date(iso).getTime() >= days * DAY - SLACK;
}
/** Devis envoyé ou relancé, sans contact depuis au moins `days` jours (comme « À relancer »). */
function quoteDue(q, days, now) {
	if (q.status !== "envoye" && q.status !== "relance") return false;
	if (q.noReminder) return false;
	const last = latest(q.events, ["sent", "reminder"]) ?? q.sentAt;
	if (!last) return false;
	return now.getTime() - new Date(last).getTime() >= days * DAY;
}
/** Facture émise non payée, échéance dépassée, sans rappel de paiement depuis `days` jours. */
function invoiceDue(inv, days, now) {
	if (inv.kind !== "invoice" || inv.status !== "issued" || !inv.dueDate) return false;
	if (!(inv.dueDate < todayInZurich(now))) return false;
	const lastReminder = latest(inv.events, ["payment_reminder"]);
	return !lastReminder || olderThan(lastReminder, days, now);
}
/** Déjà signalé il y a moins de `days` jours ? */
function recentlyNotified(lastNotifiedAt, days, now) {
	return Boolean(lastNotifiedAt) && !olderThan(lastNotifiedAt, days, now);
}
function names(items) {
	const shown = items.slice(0, 3).map((i) => `${i.number}${i.clientName.trim() ? ` (${i.clientName.trim()})` : ""}`);
	const more = items.length - shown.length;
	return shown.join(", ") + (more > 0 ? ` et ${more} autre${more > 1 ? "s" : ""}` : "");
}
function quotesMessage(quotes) {
	const first = quotes[0];
	if (!first) return null;
	if (quotes.length === 1) return {
		title: "Devis à relancer",
		body: `${names(quotes)} · ${formatCHF(first.total)}. Pas de réponse depuis l'envoi.`,
		url: `#/devis/${first.id}`,
		tag: "devis"
	};
	return {
		title: `${quotes.length} devis à relancer`,
		body: names(quotes),
		url: "#/",
		tag: "devis"
	};
}
function invoicesMessage(invoices, now) {
	const first = invoices[0];
	if (!first) return null;
	const total = invoices.reduce((s, i) => s + i.total, 0);
	if (invoices.length === 1) {
		const late = first.dueDate ? Math.max(1, Math.round((now.getTime() - (/* @__PURE__ */ new Date(`${first.dueDate}T00:00:00Z`)).getTime()) / DAY)) : 0;
		return {
			title: "Facture en retard",
			body: `${names(invoices)} · ${formatCHF(first.total)}, échue depuis ${late} jour${late > 1 ? "s" : ""}.`,
			url: `#/factures/${first.id}`,
			tag: "factures"
		};
	}
	return {
		title: `${invoices.length} factures en retard`,
		body: `${names(invoices)} · ${formatCHF(total)} au total.`,
		url: "#/factures",
		tag: "factures"
	};
}
const quoteKey = (id) => `quote:${id}`;
const invoiceKey = (id) => `invoice:${id}`;
// supabase/functions/_shared/webpush.ts
const enc = new TextEncoder();
function b64urlEncode(bytes) {
	let s = "";
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(text) {
	const b64 = text.trim().replace(/-/g, "+").replace(/_/g, "/");
	const bin = atob(b64 + "=".repeat((4 - b64.length % 4) % 4));
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}
function concat(...parts) {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let o = 0;
	for (const p of parts) {
		out.set(p, o);
		o += p.length;
	}
	return out;
}
const buf = (u) => u.slice().buffer;
async function hmac(key, data) {
	const k = await crypto.subtle.importKey("raw", buf(key), {
		name: "HMAC",
		hash: "SHA-256"
	}, false, ["sign"]);
	return new Uint8Array(await crypto.subtle.sign("HMAC", k, buf(data)));
}
/** Chiffre `payload` pour un appareil (corps de la requête push, format aes128gcm). */
async function encryptPayload(target, payload, opts = {}) {
	const uaPublic = b64urlDecode(target.p256dh);
	const authSecret = b64urlDecode(target.auth);
	if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("Clé p256dh invalide");
	if (authSecret.length < 16) throw new Error("Secret auth invalide");
	const server = opts.serverKeys ?? await crypto.subtle.generateKey({
		name: "ECDH",
		namedCurve: "P-256"
	}, true, ["deriveBits"]);
	const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", server.publicKey));
	const uaKey = await crypto.subtle.importKey("raw", buf(uaPublic), {
		name: "ECDH",
		namedCurve: "P-256"
	}, false, []);
	const ikm = await hmac(await hmac(authSecret, new Uint8Array(await crypto.subtle.deriveBits({
		name: "ECDH",
		public: uaKey
	}, server.privateKey, 256))), concat(enc.encode("WebPush: info\0"), uaPublic, asPublic, new Uint8Array([1])));
	const salt = opts.salt ?? crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16));
	const prk = await hmac(salt, ikm);
	const cek = (await hmac(prk, enc.encode("Content-Encoding: aes128gcm\0"))).slice(0, 16);
	const nonce = (await hmac(prk, enc.encode("Content-Encoding: nonce\0"))).slice(0, 12);
	const aes = await crypto.subtle.importKey("raw", buf(cek), "AES-GCM", false, ["encrypt"]);
	const cipher = new Uint8Array(await crypto.subtle.encrypt({
		name: "AES-GCM",
		iv: buf(nonce)
	}, aes, buf(concat(payload, new Uint8Array([2])))));
	if (cipher.length + 86 > 4096) throw new Error("Message trop long pour une notification");
	return concat(concat(salt, new Uint8Array([
		0,
		0,
		16,
		0
	]), new Uint8Array([asPublic.length]), asPublic), cipher);
}
async function vapidKey(keys) {
	const pub = b64urlDecode(keys.publicKey);
	if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID_PUBLIC_KEY invalide");
	return crypto.subtle.importKey("jwk", {
		kty: "EC",
		crv: "P-256",
		d: keys.privateKey.trim(),
		x: b64urlEncode(pub.slice(1, 33)),
		y: b64urlEncode(pub.slice(33, 65)),
		ext: false
	}, {
		name: "ECDSA",
		namedCurve: "P-256"
	}, false, ["sign"]);
}
/** En-tête Authorization VAPID pour un service push (audience = origine de l'endpoint). */
async function vapidAuthorization(endpoint, keys, now = Date.now()) {
	const unsigned = `${b64urlEncode(enc.encode(JSON.stringify({
		typ: "JWT",
		alg: "ES256"
	})))}.${b64urlEncode(enc.encode(JSON.stringify({
		aud: new URL(endpoint).origin,
		exp: Math.floor(now / 1e3) + 43200,
		sub: keys.subject
	})))}`;
	return `vapid t=${unsigned}.${b64urlEncode(new Uint8Array(await crypto.subtle.sign({
		name: "ECDSA",
		hash: "SHA-256"
	}, await vapidKey(keys), buf(enc.encode(unsigned)))))}, k=${keys.publicKey.trim()}`;
}
/** Envoie une notification (JSON) à un appareil. */
async function sendPush(target, message, keys, opts = {}) {
	const body = await encryptPayload(target, enc.encode(JSON.stringify(message)));
	const res = await (opts.fetchImpl ?? fetch)(target.endpoint, {
		method: "POST",
		headers: {
			Authorization: await vapidAuthorization(target.endpoint, keys),
			"Content-Encoding": "aes128gcm",
			"Content-Type": "application/octet-stream",
			TTL: String(opts.ttl ?? 86400),
			Urgency: "normal"
		},
		body: buf(body)
	});
	const gone = res.status === 404 || res.status === 410;
	const ok = res.status >= 200 && res.status < 300;
	const error = ok ? void 0 : (await res.text().catch(() => "")).slice(0, 200) || `HTTP ${res.status}`;
	return {
		ok,
		status: res.status,
		gone,
		error
	};
}
// supabase/functions/_shared/version.ts
/**
* Version de la fonction déployée. « npm run push:bundle » remplace la valeur par une empreinte du code
* (supabase/dashboard/*.ts) et l'écrit aussi dans src/lib/functionVersions.ts : l'app compare les deux
* (Réglages → Sauvegarde → Vérifier l'installation) pour savoir si la fonction collée dans Supabase est à jour.
*/
const FUNCTION_VERSION = "61bbe5c1726d";
// supabase/functions/notify/index.ts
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
const CORS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
	"Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
function json(body, status = 200) {
	return new Response(JSON.stringify(body, null, 2), {
		status,
		headers: {
			...CORS,
			"Content-Type": "application/json; charset=utf-8"
		}
	});
}
function vapid() {
	const publicKey = Deno.env.get("VAPID_PUBLIC_KEY")?.trim();
	const privateKey = Deno.env.get("VAPID_PRIVATE_KEY")?.trim();
	const subject = Deno.env.get("VAPID_SUBJECT")?.trim();
	return publicKey && privateKey && subject ? {
		publicKey,
		privateKey,
		subject
	} : null;
}
/** Envoie à chaque appareil ; supprime ceux que le service push déclare expirés. */
async function deliver(sb, keys, jobs) {
	const sent = [];
	const failed = [];
	const gone = /* @__PURE__ */ new Set();
	for (const { sub, message } of jobs) try {
		const r = await sendPush(sub, message, keys);
		if (r.ok) sent.push({
			sub: sub.id,
			tag: message.tag
		});
		else {
			if (r.gone) gone.add(sub.id);
			failed.push({
				sub: sub.id,
				tag: message.tag,
				error: r.error ?? `HTTP ${r.status}`
			});
		}
	} catch (e) {
		failed.push({
			sub: sub.id,
			tag: message.tag,
			error: e instanceof Error ? e.message : String(e)
		});
	}
	if (gone.size) await sb.from("push_subscriptions").delete().in("id", [...gone]);
	const ok = [...new Set(sent.map((s) => s.sub))];
	if (ok.length) await sb.from("push_subscriptions").update({ last_sent_at: (/* @__PURE__ */ new Date()).toISOString() }).in("id", ok);
	return {
		sent,
		failed,
		removed: gone.size
	};
}
Deno.serve(async (req) => {
	if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
	const keys = vapid();
	if (req.method === "GET") {
		if (!keys) return json({
			error: "Notifications non configurées (secrets VAPID manquants)",
			version: FUNCTION_VERSION
		}, 503);
		return json({
			publicKey: keys.publicKey,
			version: FUNCTION_VERSION
		});
	}
	if (req.method !== "POST") return json({ error: "méthode non prise en charge" }, 405);
	if (!keys) return json({ error: "Notifications non configurées (secrets VAPID manquants)" }, 503);
	const url = Deno.env.get("SUPABASE_URL") ?? "";
	const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
	const secret = Deno.env.get("CRON_SECRET");
	const cronSecret = req.headers.get("x-cron-secret");
	if (!cronSecret) {
		const authorization = req.headers.get("Authorization") ?? "";
		if (!/^Bearer\s+\S+/.test(authorization)) return json({ error: "non autorisé" }, 401);
		const { data, error } = await createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
			auth: { persistSession: false },
			global: { headers: { Authorization: authorization } }
		}).from("push_subscriptions").select("id, endpoint, p256dh, auth, quotes, invoices");
		if (error) return json({ error: error.message }, 401);
		const subs = data ?? [];
		if (!subs.length) return json({ error: "Aucun appareil abonné sur ce compte" }, 404);
		const message = {
			title: "Notifications activées",
			body: "Vous recevrez ici les devis à relancer, les factures en retard et les nouvelles demandes du site.",
			url: "#/",
			tag: "essai"
		};
		const result = await deliver(service, keys, subs.map((sub) => ({
			sub,
			message
		})));
		return json(result, result.sent.length ? 200 : 502);
	}
	if (!secret || cronSecret !== secret) return json({ error: "non autorisé" }, 401);
	const dry = new URL(req.url).searchParams.get("dry") === "1";
	const now = /* @__PURE__ */ new Date();
	const settingsRes = await service.from("settings").select("data").eq("id", 1).maybeSingle();
	if (settingsRes.error) return json({ error: settingsRes.error.message }, 500);
	const days = Math.max(1, Number((settingsRes.data?.data)?.reminderDays) || 5);
	const subsRes = await service.from("push_subscriptions").select("id, endpoint, p256dh, auth, quotes, invoices");
	if (subsRes.error) return json({ error: subsRes.error.message }, 500);
	const subs = subsRes.data ?? [];
	const quotesRes = await service.from("quotes").select("id, number, status, total, no_reminder, sent_at, client:clients(name), quote_events(type, created_at)").in("status", ["envoye", "relance"]).eq("no_reminder", false);
	if (quotesRes.error) return json({ error: quotesRes.error.message }, 500);
	const invoicesRes = await service.from("invoices").select("id, number, kind, status, total, due_date, client:clients(name), invoice_events(type, created_at)").eq("kind", "invoice").eq("status", "issued");
	if (invoicesRes.error) return json({ error: invoicesRes.error.message }, 500);
	const quotes = (quotesRes.data ?? []).map((r) => ({
		id: r.id,
		number: r.number,
		status: r.status,
		noReminder: r.no_reminder,
		sentAt: r.sent_at,
		clientName: r.client?.name ?? "",
		total: Number(r.total),
		events: r.quote_events.map((e) => ({
			type: e.type,
			at: e.created_at
		}))
	}));
	const invoices = (invoicesRes.data ?? []).map((r) => ({
		id: r.id,
		number: r.number,
		kind: r.kind,
		status: r.status,
		dueDate: r.due_date,
		clientName: r.client?.name ?? "",
		total: Number(r.total),
		events: r.invoice_events.map((e) => ({
			type: e.type,
			at: e.created_at
		}))
	}));
	const dueQuotes = quotes.filter((q) => quoteDue(q, days, now)).sort((a, b) => a.number.localeCompare(b.number));
	const dueInvoices = invoices.filter((i) => invoiceDue(i, days, now)).sort((a, b) => a.number.localeCompare(b.number));
	const keysToCheck = [...dueQuotes.map((q) => quoteKey(q.id)), ...dueInvoices.map((i) => invoiceKey(i.id))];
	const logRes = keysToCheck.length ? await service.from("push_log").select("item_key, notified_at").in("item_key", keysToCheck) : {
		data: [],
		error: null
	};
	if (logRes.error) return json({ error: logRes.error.message }, 500);
	const lastLog = new Map((logRes.data ?? []).map((l) => [l.item_key, l.notified_at]));
	const newQuotes = dueQuotes.filter((q) => !recentlyNotified(lastLog.get(quoteKey(q.id)), days, now));
	const newInvoices = dueInvoices.filter((i) => !recentlyNotified(lastLog.get(invoiceKey(i.id)), days, now));
	const quoteMsg = quotesMessage(newQuotes);
	const invoiceMsg = invoicesMessage(newInvoices, now);
	const jobs = [];
	for (const sub of subs) {
		if (quoteMsg && sub.quotes) jobs.push({
			sub,
			message: quoteMsg
		});
		if (invoiceMsg && sub.invoices) jobs.push({
			sub,
			message: invoiceMsg
		});
	}
	const summary = {
		devices: subs.length,
		quotes: newQuotes.map((q) => q.number),
		invoices: newInvoices.map((i) => i.number),
		alreadyNotified: [...dueQuotes.filter((q) => !newQuotes.includes(q)).map((q) => q.number), ...dueInvoices.filter((i) => !newInvoices.includes(i)).map((i) => i.number)]
	};
	if (dry) return json({
		dry: true,
		...summary,
		messages: jobs.length
	});
	if (!jobs.length) return json({
		...summary,
		sent: [],
		failed: [],
		removed: 0
	});
	const result = await deliver(service, keys, jobs);
	const deliveredTags = new Set(result.sent.map((s) => s.tag));
	const logged = [...deliveredTags.has("devis") ? newQuotes.map((q) => quoteKey(q.id)) : [], ...deliveredTags.has("factures") ? newInvoices.map((i) => invoiceKey(i.id)) : []];
	if (logged.length) {
		const at = now.toISOString();
		const up = await service.from("push_log").upsert(logged.map((item_key) => ({
			item_key,
			notified_at: at
		})));
		if (up.error) return json({
			...summary,
			...result,
			error: `journal non écrit : ${up.error.message}`
		}, 207);
	}
	return json({
		...summary,
		...result
	}, result.failed.length ? 207 : 200);
});
