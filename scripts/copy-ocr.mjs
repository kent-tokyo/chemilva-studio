// Text recognition for scanned documents, served from this site like every other part of the app.
// Fetched only when someone asks for it (the service worker then keeps it).
import { cpSync, readFileSync, rmSync } from 'node:fs'

const from = 'node_modules/@kent-tokyo/mojifolia'
// The version is in the path, so files kept from an earlier one are never mixed in.
const { version } = JSON.parse(readFileSync(`${from}/package.json`, 'utf8'))
rmSync('public/ocr', { recursive: true, force: true })
for (const part of ['mojifolia.js', 'mojifolia_bg.wasm', 'models']) cpSync(`${from}/${part}`, `public/ocr/${version}/${part}`, { recursive: true })
