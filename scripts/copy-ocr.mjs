// Copie dans public/ocr les fichiers de lecture des tickets (Tesseract), servis par l'app elle-même :
// aucun envoi d'image ni de requête vers un service extérieur. Lancé avant `dev` et `build`.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public', 'ocr')
mkdirSync(out, { recursive: true })
const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  // modèle français compact (« best_int », ~700 Ko)
  ['node_modules/@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz', 'fra.traineddata.gz'],
]
for (const [from, to] of files) {
  const src = join(root, from)
  if (!existsSync(src)) {
    console.warn(`copy-ocr : ${from} introuvable (lecture des tickets indisponible)`)
    continue
  }
  copyFileSync(src, join(out, to))
}
