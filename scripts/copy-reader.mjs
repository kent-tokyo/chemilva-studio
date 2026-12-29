// fumi loads its worker, decoders and WASM by address, which a bundler does not follow.
// Its files are served as they are, from this site.
import { copyFileSync, cpSync, rmSync } from 'node:fs'

const from = 'node_modules/fumi-reader'
const to = 'public/fumi'
rmSync(to, { recursive: true, force: true })
cpSync(`${from}/dist`, to, { recursive: true })
for (const licence of ['LICENSE-MIT', 'LICENSE-APACHE']) copyFileSync(`${from}/${licence}`, `${to}/${licence}`)

// Stand-in for Latin text in PDFs that name a standard font without embedding it.
for (const file of ['LiberationSans-Regular.ttf', 'LICENSE_LIBERATION']) {
  copyFileSync(`node_modules/pdfjs-dist/standard_fonts/${file}`, `${to}/${file}`)
}
