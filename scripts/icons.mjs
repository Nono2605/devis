// Génère les icônes PNG (PWA, iOS, logo PDF) à partir de public/mascotte.svg.
// Usage : node scripts/icons.mjs (nécessite Playwright + Chromium installés)
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
import { readFileSync } from 'node:fs'

const svg = readFileSync(new URL('../public/mascotte.svg', import.meta.url), 'utf8')
const targets = [
  ['public/pwa-192.png', 192],
  ['public/pwa-512.png', 512],
  ['public/apple-touch-icon.png', 180],
  ['src/assets/mascotte.png', 512],
]
const browser = await chromium.launch()
const page = await browser.newPage()
for (const [file, size] of targets) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  )
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } })
  console.log('✓', file)
}
await browser.close()
