// The licence texts of everything that is shipped, served with the app.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const parts = []
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || entry.dev || !existsSync(`${path}/package.json`)) continue
  const { name, version, license } = JSON.parse(readFileSync(`${path}/package.json`, 'utf8'))
  const texts = readdirSync(path)
    .filter((f) => /^(licen[cs]e|notice|copying)/i.test(f))
    .sort()
    .map((f) => readFileSync(`${path}/${f}`, 'utf8').trim())
  parts.push([`${name} ${version} (${license ?? entry.license ?? 'see package'})`, ...texts].join('\n\n'))
}
writeFileSync('public/third-party-licenses.txt', `${parts.sort().join(`\n\n${'-'.repeat(72)}\n\n`)}\n`)
