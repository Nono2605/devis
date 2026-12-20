// Génère les images PNG à partir des SVG de public/ :
//  - icônes PWA / iPhone : public/icone.svg (personnage seul) sur fond crème
//  - logo par défaut du PDF : public/logo.svg
// Usage : node scripts/icons.mjs (nécessite Playwright + Chromium installés)
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8')
const icone = read('icone.svg')
const logo = read('logo.svg')
const CREME = '#F5EBDB'

// [fichier, largeur, hauteur, svg, marge (fraction), fond]
const targets = [
  ['public/pwa-192.png', 192, 192, icone, 0.06, CREME],
  ['public/pwa-512.png', 512, 512, icone, 0.06, CREME],
  // « maskable » : Android peut découper l'icône en cercle, le dessin doit tenir dans 80 %
  ['public/pwa-maskable-512.png', 512, 512, icone, 0.16, CREME],
  ['public/apple-touch-icon.png', 180, 180, icone, 0.06, CREME],
  ['src/assets/logo.png', 900, 360, logo, 0, null],
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [file, w, h, svg, pad, bg] of targets) {
  await page.setViewportSize({ width: w, height: h })
  const p = Math.round(Math.min(w, h) * pad)
  await page.setContent(
    `<html><body style="margin:0;width:${w}px;height:${h}px;background:${bg ?? 'transparent'};` +
      `display:flex;align-items:center;justify-content:center">` +
      `<div style="width:${w - 2 * p}px;height:${h - 2 * p}px">` +
      svg.replace('<svg ', '<svg width="100%" height="100%" preserveAspectRatio="xMidYMid meet" ') +
      `</div></body></html>`,
  )
  await page.screenshot({ path: file, omitBackground: !bg, clip: { x: 0, y: 0, width: w, height: h } })
  console.log('✓', file)
}
await browser.close()
