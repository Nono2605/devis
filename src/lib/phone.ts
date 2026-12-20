/**
 * Normalise un numéro pour wa.me (chiffres uniquement, indicatif inclus).
 * Numéros suisses saisis en national (079…, 022…) → 41…
 * Renvoie null si le numéro est inutilisable.
 */
export function normalizePhoneForWhatsApp(input: string): string | null {
  if (!input) return null
  let s = input.trim().replace(/[\s.\-()/]/g, '')
  if (s.startsWith('+')) s = s.slice(1)
  else if (s.startsWith('00')) s = s.slice(2)
  else if (s.startsWith('0')) s = `41${s.slice(1)}`
  else if (/^[1-9]\d{8}$/.test(s)) s = `41${s}` // 791234567
  if (!/^\d+$/.test(s)) return null
  // "+41 (0)79…" → enlève le 0 après l'indicatif suisse
  if (s.startsWith('410')) s = `41${s.slice(3)}`
  if (s.startsWith('41') && s.length !== 11) return null
  if (s.length < 8 || s.length > 15) return null
  return s
}

export function whatsappUrl(phone: string, text: string): string {
  const n = normalizePhoneForWhatsApp(phone)
  const q = `text=${encodeURIComponent(text)}`
  return n ? `https://wa.me/${n}?${q}` : `https://wa.me/?${q}`
}

export function mailtoUrl(email: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
