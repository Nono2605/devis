/**
 * Bulletin QR (QR-facture suisse) : swissqrbill produit un SVG de 210 × 105 mm ;
 * on le convertit en formes simples, en points PDF, pour le dessiner en vectoriel
 * avec les composants Svg de react-pdf (pas d'image, pas de police système).
 */
import { SwissQRBill } from 'swissqrbill/svg'
import type { Data } from 'swissqrbill/types'

export const MM = 72 / 25.4
export const BILL_WIDTH = 210 * MM
export const BILL_HEIGHT = 105 * MM

export type QrShape =
  | { type: 'path'; d: string; fill: string }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; dash?: number }
  | { type: 'text'; x: number; y: number; size: number; bold: boolean; anchor: 'start' | 'end'; text: string }

/** Longueur SVG → points PDF. Sans unité = pixels CSS (0.75 pt). */
function pt(v: string | undefined): number {
  if (!v) return 0
  const m = /^(-?[\d.]+)(mm|pt|px)?$/.exec(v.trim())
  if (!m?.[1]) return 0
  const n = Number(m[1])
  switch (m[2]) {
    case 'mm':
      return n * MM
    case 'pt':
      return n
    default:
      return n * 0.75
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

const r2 = (n: number) => Math.round(n * 1000) / 1000

/**
 * Applique translation + échelle à un tracé en coordonnées absolues (M, L, C, S, Q, T, Z),
 * car react-pdf (navigateur) ne gère pas l'attribut transform sur les groupes.
 */
export function bakePath(d: string, tx: number, ty: number, k: number): string {
  if (/[a-yA-Y]/.test(d.replace(/[MLCSQTZmlcsqtz]/g, '')) || /[mlcsqt]/.test(d)) {
    throw new Error('Tracé non pris en charge (commandes relatives ou arcs)')
  }
  return d.replace(/([MLCSQTZ])([^MLCSQTZ]*)/g, (_, cmd: string, args: string) => {
    const nums = (args.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number)
    const out = nums.map((n, i) => r2(i % 2 === 0 ? tx + n * k : ty + n * k))
    return cmd + out.join(' ')
  })
}

/** Convertit le SVG de swissqrbill en formes (coordonnées absolues en points). */
export function svgToShapes(svg: string): QrShape[] {
  const shapes: QrShape[] = []
  const frames: { x: number; y: number }[] = []
  type TextStyle = { size: number; bold: boolean; anchor: 'start' | 'end' }
  let text: { x: number; y: number; style: TextStyle } | null = null
  let tspan: TextStyle | null = null
  const styleOf = (a: Record<string, string>, base?: TextStyle): TextStyle => ({
    size: a['font-size'] ? pt(a['font-size']) : (base?.size ?? 8),
    bold: a['font-weight'] ? a['font-weight'] === 'bold' : (base?.bold ?? false),
    anchor: a['text-anchor'] ? (a['text-anchor'] === 'end' ? 'end' : 'start') : (base?.anchor ?? 'start'),
  })
  let rects: string[] = []
  let rectFill = ''

  const flushRects = () => {
    if (rects.length) shapes.push({ type: 'path', d: rects.join(''), fill: rectFill })
    rects = []
  }

  const re = /<(\/?)([a-zA-Z]+)((?:\s+[^\s=>/]+="[^"]*")*)\s*(\/?)>|([^<]+)/g
  for (const m of svg.matchAll(re)) {
    const [, closing, tag, rawAttrs, selfClosing, content] = m
    const frame = frames[frames.length - 1] ?? { x: 0, y: 0 }

    if (content !== undefined) {
      if (text && content.trim()) {
        const st = tspan ?? text.style
        flushRects()
        shapes.push({ type: 'text', x: r2(text.x), y: r2(text.y), size: st.size, bold: st.bold, anchor: st.anchor, text: decode(content) })
      }
      continue
    }

    const a: Record<string, string> = {}
    for (const am of (rawAttrs ?? '').matchAll(/([^\s=]+)="([^"]*)"/g)) if (am[1]) a[am[1]] = am[2] ?? ''

    if (closing) {
      if (tag === 'svg') frames.pop()
      if (tag === 'text') text = null
      if (tag === 'tspan') tspan = null
      continue
    }

    switch (tag) {
      case 'svg':
        frames.push({ x: frame.x + pt(a.x), y: frame.y + pt(a.y) })
        if (selfClosing) frames.pop()
        break
      case 'rect': {
        if ((a.width ?? '').endsWith('%')) break // fond blanc de la page
        const fill = a.fill ?? 'black'
        if (fill !== rectFill) flushRects()
        rectFill = fill
        const x = r2(frame.x + pt(a.x))
        const y = r2(frame.y + pt(a.y))
        rects.push(`M${x} ${y}h${r2(pt(a.width))}v${r2(pt(a.height))}h${-r2(pt(a.width))}z`)
        break
      }
      case 'line':
        flushRects()
        shapes.push({
          type: 'line',
          x1: r2(frame.x + pt(a.x1)),
          y1: r2(frame.y + pt(a.y1)),
          x2: r2(frame.x + pt(a.x2)),
          y2: r2(frame.y + pt(a.y2)),
          width: pt(a['stroke-width'] ?? '1'),
          ...(a['stroke-dasharray'] ? { dash: pt(a['stroke-dasharray']) } : {}),
        })
        break
      case 'path':
        flushRects()
        // coordonnées en pixels du cadre courant (ciseaux)
        shapes.push({ type: 'path', d: bakePath(a.d ?? '', frame.x, frame.y, 0.75), fill: a.fill ?? 'black' })
        break
      case 'text':
        if (selfClosing) break
        text = { x: frame.x + pt(a.x), y: frame.y + pt(a.y) + pt(a.dy), style: styleOf(a) }
        break
      case 'tspan':
        if (!text) break
        if (a.x !== undefined) text.x = frame.x + pt(a.x)
        if (a.y !== undefined) text.y = frame.y + pt(a.y)
        if (a.dy !== undefined) text.y += pt(a.dy)
        tspan = styleOf(a, text.style)
        if (selfClosing) tspan = null
        break
    }
  }
  flushRects()
  return shapes
}

/** Formes du bulletin QR, en français, police Helvetica (incluse dans tout lecteur PDF). */
export function qrBillShapes(data: Data): QrShape[] {
  return svgToShapes(new SwissQRBill(data, { language: 'FR', fontName: 'Helvetica' }).toString())
}
