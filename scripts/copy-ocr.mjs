// Text recognition for scanned documents, served from this site like every other part of the app.
// Fetched only when someone asks for it (the service worker then keeps it).
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'

const to = 'public/ocr'
rmSync(to, { recursive: true, force: true })
mkdirSync(to, { recursive: true })
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', `${to}/worker.min.js`)
// The library picks the build that fits the browser's processor features.
for (const build of ['lstm', 'simd-lstm', 'relaxedsimd-lstm']) {
  copyFileSync(`node_modules/tesseract.js-core/tesseract-core-${build}.wasm.js`, `${to}/tesseract-core-${build}.wasm.js`)
}
for (const language of ['jpn', 'eng', 'chi_sim']) {
  const file = `${language}.traineddata.gz`
  copyFileSync(`node_modules/@tesseract.js-data/${language}/4.0.0_best_int/${file}`, `${to}/${file}`)
}
