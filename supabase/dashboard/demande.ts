// FICHIER GÉNÉRÉ (npm run push:bundle) : ne pas modifier ici, mais dans supabase/functions/demande et _shared.
// À coller tel quel dans Supabase → Edge Functions → fonction « demande » (Verify JWT désactivé).
import { createClient } from "npm:@supabase/supabase-js@2";
// supabase/functions/_shared/requestRules.ts
const LIMITS = {
	/** nombre de champs au plus */
	fields: 60,
	/** caractères par champ */
	fieldLength: 3e3,
	/** caractères en tout */
	total: 5e4,
	/** caractères du champ « Inventaire » (liste des objets en JSON, jusqu'à 150 objets) */
	inventoryLength: 3e4
};
/** Champs techniques du formulaire (Web3Forms, anti-robot) : jamais enregistrés. */
const IGNORED = /* @__PURE__ */ new Set([
	"access_key",
	"botcheck",
	"subject",
	"from_name",
	"redirect",
	"lien",
	"g-recaptcha-response",
	"h-captcha-response"
]);
function clean(v) {
	return (Array.isArray(v) ? v.map((x) => clean(x)).filter(Boolean).join(", ") : typeof v === "number" || typeof v === "boolean" ? String(v) : typeof v === "string" ? v : "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
}
function pick(data, ...keys) {
	for (const k of keys) {
		const hit = Object.keys(data).find((d) => d.toLowerCase() === k.toLowerCase());
		if (hit && data[hit]) return data[hit];
	}
	return "";
}
function parseRequest(payload) {
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) return {
		ok: false,
		spam: false,
		error: "Formulaire illisible"
	};
	const raw = payload;
	const bot = raw.botcheck;
	if (bot !== void 0 && bot !== null && bot !== false && clean(bot) !== "" && clean(bot) !== "false") return {
		ok: false,
		spam: true
	};
	const data = {};
	let total = 0;
	for (const [key, value] of Object.entries(raw)) {
		if (IGNORED.has(key)) continue;
		if (!/^[\p{L}\p{N}_ .'()-]{1,60}$/u.test(key)) return {
			ok: false,
			spam: false,
			error: `Champ inconnu : ${key.slice(0, 40)}`
		};
		const text = clean(value);
		if (!text) continue;
		if (text.length > (key === "Inventaire" ? LIMITS.inventoryLength : LIMITS.fieldLength)) return {
			ok: false,
			spam: false,
			error: `Champ « ${key} » trop long`
		};
		total += text.length;
		data[key] = text;
	}
	if (Object.keys(data).length > LIMITS.fields) return {
		ok: false,
		spam: false,
		error: "Trop de champs"
	};
	if (total > LIMITS.total) return {
		ok: false,
		spam: false,
		error: "Demande trop longue"
	};
	const name = pick(data, "Nom", "name", "Nom_complet");
	const phone = pick(data, "Telephone", "Téléphone", "phone", "tel");
	const email = pick(data, "email", "Email", "E-mail", "Courriel");
	if (!name) return {
		ok: false,
		spam: false,
		error: "Le nom est obligatoire"
	};
	if (!phone && !email) return {
		ok: false,
		spam: false,
		error: "Un téléphone ou un e-mail est obligatoire"
	};
	if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {
		ok: false,
		spam: false,
		error: "E-mail invalide"
	};
	if (phone && phone.replace(/\D/g, "").length < 6) return {
		ok: false,
		spam: false,
		error: "Téléphone invalide"
	};
	return {
		ok: true,
		request: {
			name: name.slice(0, 200),
			phone: phone.slice(0, 60),
			email: email.slice(0, 200),
			desiredDate: pick(data, "Date_souhaitee", "date").slice(0, 100),
			data
		}
	};
}
/** Notification « nouvelle demande » : nom, prestation et ville de départ, sans plus. */
function requestMessage(id, r) {
	const what = pick(r.data, "Prestation");
	const from = pick(r.data, "Adresse_depart");
	const to = pick(r.data, "Adresse_arrivee");
	const parts = [
		what,
		from && to ? `${from} → ${to}` : from || to,
		r.desiredDate ? `le ${r.desiredDate}` : ""
	].filter(Boolean);
	return {
		title: `Nouvelle demande : ${r.name}`.slice(0, 80),
		body: (parts.join(" · ") || "Demande de devis reçue depuis le site.").slice(0, 180),
		url: `#/demandes/${id}`,
		tag: `demande-${id}`
	};
}
/** Empreinte de l'adresse IP (SHA-256 salé), pour limiter les envois sans garder l'adresse. */
async function ipHash(ip, salt) {
	const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${ip}`)));
	return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** Origines autorisées (le site), modifiables par le secret ALLOWED_ORIGINS (séparées par des virgules). */
function allowedOrigins(env) {
	const list = (env ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
	return list.length ? list : ["https://ginier-co.ch", "https://www.ginier-co.ch"];
}
/** Jeton d'un lien de formulaire : 64 caractères hexadécimaux (voir request_links). */
function isLinkToken(t) {
	return /^[0-9a-f]{64}$/.test(t);
}
/** Photos jointes au formulaire envoyé par lien */
const PHOTO_LIMITS = {
	/** photos au plus par demande */
	count: 8,
	/** octets au plus par photo (JPEG réduit par le téléphone : ~200-500 Ko) */
	bytes: 5242880
};
/** Chemin d'une photo dans « request-photos » : <id du lien>/<uuid>.jpg */
function linkPhotoPath(linkId, uuid) {
	return `${linkId}/${uuid}.jpg`;
}
/** Le chemin désigne-t-il bien une photo de CE lien ? (jamais celle d'un autre lien) */
function isLinkPhotoPath(linkId, path) {
	if (typeof path !== "string" || !linkId) return false;
	const [folder, file, ...rest] = path.split("/");
	return rest.length === 0 && folder === linkId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/.test(file ?? "");
}
/** Chemins des photos envoyés avec le formulaire : ceux du lien, sans doublon, 8 au plus */
function linkPhotoPaths(linkId, raw) {
	if (!Array.isArray(raw)) return [];
	return [...new Set(raw.filter((p) => isLinkPhotoPath(linkId, p)))].slice(0, PHOTO_LIMITS.count);
}
/** Problème d'une photo envoyée (vide, trop lourde, pas un JPEG), ou null */
function photoProblem(bytes) {
	if (bytes.length === 0) return "Photo vide";
	if (bytes.length > PHOTO_LIMITS.bytes) return "Photo trop lourde (5 Mo au plus)";
	if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) return "Format non accepté (JPEG seulement)";
	return null;
}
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
const FUNCTION_VERSION = "41f3051e10ae";
// supabase/functions/demande/index.ts
/**
* Edge Function « demande » : reçoit le formulaire de devis du site (ginier-co.ch/devis.html),
* l'enregistre dans quote_requests et prévient les appareils abonnés (notification push).
*
* - POST, JSON ou formulaire classique. Pas de jeton : c'est un formulaire public.
* - Protections : origine du site seulement (navigateurs), case anti-robot, tailles limitées,
*   5 demandes par heure et par adresse IP (seule une empreinte est gardée), 60 par heure au total.
* - Lien de formulaire envoyé par l'app (?lien=<jeton>, table request_links) : GET → le lien est-il valable
*   (et pour qui), POST → la demande, acceptée depuis le formulaire de l'app. Un lien ne sert qu'une fois.
* - Photos du formulaire par lien (facultatives) : POST ?lien=<jeton>&photo (corps : JPEG) → { path },
*   DELETE ?lien=<jeton>&photo=<path> ; puis « photos »: [path…] dans le JSON de la demande. 8 au plus, 5 Mo chacune,
*   rangées dans le stockage privé « request-photos » sous <id du lien>/.
*
* Secrets : ceux de « notify » (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT) pour la notification ;
* ALLOWED_ORIGINS (facultatif) pour changer les adresses du site autorisées.
* Déploiement : supabase functions deploy demande --no-verify-jwt
*/
const PER_IP_PER_HOUR = 5;
const ALL_PER_HOUR = 60;
/** Stockage privé des photos jointes par le client (migration 20270106090000_request_photos.sql) */
const PHOTOS = "request-photos";
Deno.serve(async (req) => {
	const origins = allowedOrigins(Deno.env.get("ALLOWED_ORIGINS"));
	const origin = req.headers.get("Origin")?.replace(/\/$/, "") ?? "";
	const token = new URL(req.url).searchParams.get("lien") ?? "";
	const viaLink = token !== "";
	const cors = {
		"Access-Control-Allow-Origin": viaLink && origin ? origin : origins.includes(origin) ? origin : origins[0] ?? "",
		"Access-Control-Allow-Headers": "content-type",
		"Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
		Vary: "Origin"
	};
	const json = (body, status = 200) => new Response(JSON.stringify(body), {
		status,
		headers: {
			...cors,
			"Content-Type": "application/json; charset=utf-8"
		}
	});
	if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
	if (req.method === "GET" && !viaLink) return new Response(JSON.stringify({
		function: "demande",
		version: FUNCTION_VERSION
	}), { headers: {
		"Access-Control-Allow-Origin": "*",
		"Content-Type": "application/json; charset=utf-8"
	} });
	if (viaLink && !isLinkToken(token)) return json({ error: "Lien invalide" }, 404);
	if (req.method !== "POST" && !(viaLink && (req.method === "GET" || req.method === "DELETE"))) return json({ error: "méthode non prise en charge" }, 405);
	if (!viaLink && origin && !origins.includes(origin)) return json({ error: "origine non autorisée" }, 403);
	const sb = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
	let link = null;
	if (viaLink) {
		const res = await sb.from("request_links").select("id, name, phone, email, expires_at, used_at").eq("token", token).maybeSingle();
		if (res.error) return json({ error: "Lien indisponible pour le moment" }, 500);
		link = res.data;
		if (!link) return json({ error: "Lien invalide" }, 404);
		if (link.used_at) return json({
			error: "Ce formulaire a déjà été envoyé. Merci !",
			used: true
		}, 410);
		if (new Date(link.expires_at).getTime() < Date.now()) return json({
			error: "Ce lien a expiré",
			expired: true
		}, 410);
		if (req.method === "GET") {
			const data = (await sb.from("settings").select("data").eq("id", 1).maybeSingle()).data?.data;
			const company = data?.company;
			const cartons = Array.isArray(data?.cartons) ? data.cartons.filter((c) => !!c && typeof c === "object").map((c) => ({
				size: String(c.size ?? "").trim(),
				name: String(c.name ?? ""),
				dims: String(c.dims ?? ""),
				use: String(c.use ?? "")
			})).filter((c) => c.size).slice(0, 20) : null;
			return json({
				ok: true,
				name: link.name,
				phone: link.phone,
				email: link.email,
				company: {
					name: company?.name ?? "",
					phone: company?.phone ?? ""
				},
				cartons
			});
		}
	}
	const photoParam = new URL(req.url).searchParams.get("photo");
	if (link && photoParam !== null) {
		if (req.method === "DELETE") {
			if (!isLinkPhotoPath(link.id, photoParam)) return json({ error: "Photo inconnue" }, 404);
			if ((await sb.storage.from(PHOTOS).remove([photoParam])).error) return json({ error: "Suppression impossible pour le moment" }, 500);
			return json({ ok: true });
		}
		if (req.method !== "POST") return json({ error: "méthode non prise en charge" }, 405);
		if (Number(req.headers.get("Content-Length") ?? 0) > PHOTO_LIMITS.bytes) return json({ error: "Photo trop lourde (5 Mo au plus)" }, 413);
		const bytes = new Uint8Array(await req.arrayBuffer());
		const problem = photoProblem(bytes);
		if (problem) return json({ error: problem }, bytes.length > PHOTO_LIMITS.bytes ? 413 : 400);
		const existing = await sb.storage.from(PHOTOS).list(link.id, { limit: 100 });
		if (existing.error) return json({ error: "Envoi des photos indisponible pour le moment" }, 500);
		if ((existing.data ?? []).length >= PHOTO_LIMITS.count) return json({ error: `${PHOTO_LIMITS.count} photos au plus` }, 409);
		const path = linkPhotoPath(link.id, crypto.randomUUID());
		if ((await sb.storage.from(PHOTOS).upload(path, bytes, {
			contentType: "image/jpeg",
			upsert: false
		})).error) return json({ error: "Envoi de la photo impossible pour le moment" }, 500);
		return json({
			ok: true,
			path
		});
	}
	if (req.method === "DELETE") return json({ error: "méthode non prise en charge" }, 405);
	let payload;
	try {
		if ((req.headers.get("Content-Type") ?? "").includes("application/json")) {
			const text = await req.text();
			if (text.length > 64e3) return json({ error: "Demande trop longue" }, 413);
			payload = JSON.parse(text);
		} else {
			const form = await req.formData();
			const obj = {};
			for (const [k, v] of form.entries()) if (typeof v === "string") (obj[k] ??= []).push(v);
			payload = obj;
		}
	} catch {
		return json({ error: "Formulaire illisible" }, 400);
	}
	let photos = [];
	if (payload && typeof payload === "object" && !Array.isArray(payload)) {
		const p = payload;
		if (link) photos = linkPhotoPaths(link.id, p.photos);
		delete p.photos;
	}
	const parsed = parseRequest(payload);
	if (!parsed.ok) return parsed.spam ? json({ ok: true }) : json({ error: parsed.error }, 400);
	const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "";
	const salt = Deno.env.get("IP_SALT") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "ginier";
	const hash = ip ? await ipHash(ip, salt) : "";
	const hourAgo = (/* @__PURE__ */ new Date(Date.now() - 36e5)).toISOString();
	const all = await sb.from("quote_requests").select("id", {
		count: "exact",
		head: true
	}).gte("created_at", hourAgo);
	if (all.error) return json({ error: "Enregistrement impossible pour le moment" }, 500);
	if ((all.count ?? 0) >= ALL_PER_HOUR) return json({ error: "Trop de demandes en ce moment, réessayez plus tard" }, 429);
	if (hash) {
		const mine = await sb.from("quote_requests").select("id", {
			count: "exact",
			head: true
		}).eq("ip_hash", hash).gte("created_at", hourAgo);
		if (mine.error) return json({ error: "Enregistrement impossible pour le moment" }, 500);
		if ((mine.count ?? 0) >= PER_IP_PER_HOUR) return json({ error: "Trop de demandes envoyées, réessayez plus tard" }, 429);
	}
	const r = parsed.request;
	if (link) {
		const claim = await sb.from("request_links").update({ used_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", link.id).is("used_at", null).select("id");
		if (claim.error) return json({ error: "Enregistrement impossible pour le moment" }, 500);
		if (!claim.data?.length) return json({
			error: "Ce formulaire a déjà été envoyé. Merci !",
			used: true
		}, 410);
	}
	if (link && photos.length) {
		const listed = await sb.storage.from(PHOTOS).list(link.id, { limit: 100 });
		const present = new Set((listed.data ?? []).map((o) => `${link.id}/${o.name}`));
		photos = listed.error ? [] : photos.filter((p) => present.has(p));
	}
	const row = {
		name: r.name,
		phone: r.phone,
		email: r.email,
		desired_date: r.desiredDate,
		data: r.data,
		ip_hash: hash,
		source: link ? "lien" : "site"
	};
	let ins = await sb.from("quote_requests").insert(photos.length ? {
		...row,
		photos
	} : row).select("id").single();
	if (ins.error && photos.length) ins = await sb.from("quote_requests").insert(row).select("id").single();
	if (ins.error || !ins.data) {
		if (link) await sb.from("request_links").update({ used_at: null }).eq("id", link.id);
		return json({ error: "Enregistrement impossible pour le moment" }, 500);
	}
	const id = ins.data.id;
	if (link) await sb.from("request_links").update({ request_id: id }).eq("id", link.id);
	const publicKey = Deno.env.get("VAPID_PUBLIC_KEY")?.trim();
	const privateKey = Deno.env.get("VAPID_PRIVATE_KEY")?.trim();
	const subject = Deno.env.get("VAPID_SUBJECT")?.trim();
	let notified = 0;
	if (publicKey && privateKey && subject) {
		const subs = await sb.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("requests", true);
		const message = requestMessage(id, r);
		const gone = [];
		for (const sub of subs.data ?? []) try {
			const res = await sendPush(sub, message, {
				publicKey,
				privateKey,
				subject
			});
			if (res.ok) notified++;
			else if (res.gone) gone.push(sub.id);
		} catch {}
		if (gone.length) await sb.from("push_subscriptions").delete().in("id", gone);
	}
	return json({
		ok: true,
		id,
		notified
	});
});
