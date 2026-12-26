/**
 * Lecture d'un ticket de caisse : à partir du texte reconnu (OCR), on cherche par simples règles
 * le total, la date, la TVA et le magasin. Rien n'est garanti : l'écran montre ce qui a été trouvé
 * et les champs restent modifiables.
 */

export interface ReceiptInfo {
  amount: number | null
  date: string | null
  vatAmount: number | null
  supplier: string | null
  /** Catégorie de Réglages qui semble correspondre (carburant, repas…) */
  category: string | null
}

/** Enseignes fréquentes en Suisse romande : reconnues n'importe où dans le texte */
const BRANDS = [
  'Migrol', 'Migros', 'Coop Pronto', 'Coop', 'Denner', 'Aldi', 'Lidl', 'Manor', 'Jumbo', 'Hornbach', 'Landi', 'OBI', 'Ikea',
  'Do it + Garden', 'Bauhaus', 'Brico Loisirs', 'Shell', 'BP', 'Avia', 'Socar', 'Tamoil', 'Esso', 'Agip', 'Eni', 'Ruedi Rüssel',
  'Volg', 'Spar', 'Otto’s', 'Interdiscount', 'Fust', 'Media Markt', 'McDonald’s', 'Burger King', 'Starbucks', 'Manor Food',
  'Placette', 'Gonset', 'Würth', 'Hertz', 'Europcar', 'Avis', 'Sixt', 'Mobility', 'Parking',
]

const AMOUNT = /(?<![\d.,'])(\d{1,3}(?:['’ ]\d{3})+|\d{1,6})[.,](\d{2})(?![\d])/g

/** Montants d'une ligne : « 1'234.50 », « 86,50 », « 12.00 » */
export function amountsIn(line: string): number[] {
  const out: number[] = []
  for (const m of line.matchAll(AMOUNT)) {
    const n = Number(`${(m[1] ?? '').replace(/['’ ]/g, '')}.${m[2]}`)
    if (Number.isFinite(n)) out.push(n)
  }
  return out
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Première date plausible (jj.mm.aa ou jj.mm.aaaa, avec . / ou -), pas dans le futur */
export function findDate(text: string, today: string): string | null {
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})\s?[./,-]\s?(\d{1,2})\s?[./,-]\s?(\d{4}|\d{2})(?!\d)/g)) {
    const d = Number(m[1])
    const mo = Number(m[2])
    let y = Number(m[3])
    if (y < 100) y += 2000
    if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 2000) continue
    const iso = `${y}-${pad(mo)}-${pad(d)}`
    const check = new Date(`${iso}T12:00:00`)
    if (check.getDate() !== d) continue
    if (iso > today) continue
    return iso
  }
  return null
}

const TOTAL_WORDS = /\b(total|totale|à payer|a payer|montant|summe|betrag|zu zahlen|endbetrag|gesamt|net à payer|total chf|chf total)\b/i
const NOT_TOTAL = /\b(sous[- ]?total|subtotal|zwischensumme|rendu|retour|monnaie|rückgeld|change|tva|tua|mwst|ttc incl|points|cumulus|supercard|eur|euro)\b|€/i
const VAT_WORDS = /\b(tva|tua|t\.v\.a|mwst|mw\.?st|iva|vat)/i

function findTotal(lines: string[]): number | null {
  const totalLines = lines.filter((l) => TOTAL_WORDS.test(l) && !NOT_TOTAL.test(l) && amountsIn(l).length)
  // « Total CHF » d'abord (un ticket peut aussi donner le total en euros)
  const chf = totalLines.filter((l) => /\bchf\b|\bfr\.?\b/i.test(l))
  const candidates: number[] = (chf.length ? chf : totalLines).flatMap(amountsIn)
  // « TOTAL » seul sur une ligne, montant sur la suivante
  if (!candidates.length) lines.forEach((line, i) => {
    if (TOTAL_WORDS.test(line) && !NOT_TOTAL.test(line) && amountsIn(line).length === 0) candidates.push(...amountsIn(lines[i + 1] ?? ''))
  })
  const plausible = (n: number) => n > 0 && n < 50000
  const best = candidates.filter(plausible)
  if (best.length) return Math.max(...best)
  const all = lines.flatMap(amountsIn).filter(plausible)
  return all.length ? Math.max(...all) : null
}

/** Taux de TVA suisses (actuels et anciens) : jamais pris pour un montant */
const SWISS_RATES = [8.1, 7.7, 8, 2.6, 2.5, 3.8, 3.7]

function findVat(lines: string[], total: number | null): number | null {
  const below = (n: number) => n > 0 && (total === null || n < total / 2)
  // ligne « Total TVA » d'abord
  for (const line of lines) {
    if (VAT_WORDS.test(line) && /\b(total|summe|montant)\b/i.test(line)) {
      const a = amountsIn(line).filter(below)
      if (a.length) return Math.min(...a)
    }
  }
  let sum = 0
  lines.forEach((line, i) => {
    if (!VAT_WORDS.test(line)) return
    // tableau TVA : en-tête sans montant, chiffres sur la ligne suivante
    const target = amountsIn(line).length ? line : (lines[i + 1] ?? '')
    if (target !== line && VAT_WORDS.test(target)) return
    // les taux (8.1 %, 2.6 % ; « % » souvent lu « à ») ne sont pas des montants
    const rates = [...target.matchAll(/(\d{1,2}[.,]\d{1,2})\s?[%àa&]/g)].map((m) => Number((m[1] ?? '').replace(',', '.')))
    const a = amountsIn(target).filter((n) => below(n) && !rates.includes(n) && !SWISS_RATES.includes(n))
    if (a.length) sum += Math.min(...a)
  })
  return sum > 0 ? Math.round(sum * 100) / 100 : null
}

function findSupplier(text: string, lines: string[]): string | null {
  const lower = text.toLowerCase()
  for (const b of BRANDS) {
    const re = new RegExp(`(^|[^a-zà-ü])${b.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-zà-ü]|$)`)
    if (re.test(lower)) return b
  }
  for (const line of lines.slice(0, 6)) {
    const t = line.replace(/[^\p{L}\p{N}&'’ .-]/gu, '').replace(/\s+/g, ' ').trim()
    const letters = (t.match(/\p{L}/gu) ?? []).length
    if (letters < 3 || letters < t.length * 0.6) continue
    if (/\b(ticket|quittung|reçu|recu|facture|bienvenue|willkommen|merci|danke|caisse|kasse|tel|www|rue|strasse)\b/i.test(t)) continue
    return t.length > 40 ? t.slice(0, 40).trim() : t
  }
  return null
}

const CATEGORY_HINTS: [RegExp, RegExp][] = [
  [/carbur|essence|fuel|benzin/i, /\b(diesel|essence|sans plomb|bleifrei|benzin|carburant|litres?|liter|migrol|shell|avia|socar|tamoil|esso|agip|eni|bp)\b/i],
  [/repas|restau|nourri/i, /\b(restaurant|café|cafe|menu|boisson|sandwich|pizza|mcdonald|burger|starbucks|kebab)\b/i],
  [/camion|location|véhicule|vehicule/i, /\b(location de|hertz|europcar|avis|sixt|mobility|camion|utilitaire)\b/i],
  [/parking|stationnement/i, /\b(parking|parcage|parkhaus|stationnement)\b/i],
  [/matériel|materiel|fourniture/i, /\b(hornbach|jumbo|obi|bauhaus|landi|do it|brico|würth|ruban|carton|sangle)\b/i],
]

function guessCategory(text: string, categories: string[]): string | null {
  for (const [cat, words] of CATEGORY_HINTS) {
    if (!words.test(text)) continue
    const match = categories.find((c) => cat.test(c))
    if (match) return match
  }
  return null
}

/** Ce qu'on peut tirer du texte d'un ticket */
export function parseReceipt(text: string, today: string, categories: string[] = []): ReceiptInfo {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const amount = findTotal(lines)
  return {
    amount,
    date: findDate(text, today),
    vatAmount: findVat(lines, amount),
    supplier: findSupplier(text, lines),
    category: guessCategory(text, categories),
  }
}

/** Texte du ticket, reconnu sur l'appareil (fichiers servis par l'app, rien n'est envoyé ailleurs) */
export async function readReceiptText(image: Blob, onProgress?: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('fra', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/',
    langPath: '/ocr/',
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(m.progress)
    },
  })
  try {
    const { data } = await worker.recognize(image)
    return data.text
  } finally {
    await worker.terminate()
  }
}
