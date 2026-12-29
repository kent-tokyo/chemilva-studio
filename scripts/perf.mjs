// Times the two large jobs in Chromium against a built app: npm run build && npm run preview,
// then node scripts/perf.mjs. It prints one JSON report.
import os from 'node:os'
import { chromium } from '@playwright/test'

const base = process.env.BASE ?? 'http://localhost:4173'
const browser = await chromium.launch()
const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage()
await page.addInitScript(() => {
  window.longest = 0
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.longest = Math.max(window.longest, e.duration)
  }).observe({ entryTypes: ['longtask'] })
})
const cdp = await page.context().newCDPSession(page)
await cdp.send('Performance.enable')

async function measure(run) {
  await page.evaluate(() => (window.longest = 0))
  const start = Date.now()
  await run()
  const { metrics } = await cdp.send('Performance.getMetrics')
  const heap = metrics.find((m) => m.name === 'JSHeapUsedSize').value
  return {
    seconds: (Date.now() - start) / 1000,
    longestTaskMs: Math.round(await page.evaluate(() => window.longest)),
    mainHeapMB: Math.round(heap / 1e6),
  }
}

await page.goto(base)
await page.getByRole('button', { name: 'New project' }).click()
await page.getByRole('dialog').getByRole('textbox').fill('Perf')
await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
await page.getByRole('dialog').waitFor({ state: 'hidden' })

// 10,000 rows with 10,000 different CAS numbers (valid check digits) through the batch check.
const casNumber = (n) => {
  const digits = String(n)
  const check = [...digits].reverse().reduce((sum, d, i) => sum + Number(d) * (i + 1), 0) % 10
  return `${digits.slice(0, -2)}-${digits.slice(-2)}-${check}`
}
const csv = ['CAS', ...Array.from({ length: 10_000 }, (_, i) => casNumber(100_000 + i))].join('\n')
await page.goto(`${base}/imports`)
await page.locator('input[type=file]').setInputFiles({ name: 'rows.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
await page.getByRole('button', { name: 'Run check' }).waitFor()
const batch = await measure(async () => {
  await page.getByRole('button', { name: 'Run check' }).click()
  await page.getByText(/Selected: 0/).first().waitFor({ timeout: 600_000 })
})

console.error((await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(-700))

// 1,000 products, written straight into the database, then traced after a list change.
await page.goto(`${base}/substances`)
await page.getByLabel('CAS number or exact name').fill('108-88-3')
await page.locator('form').getByRole('button', { name: 'Search' }).click()
await page.getByRole('button', { name: 'Register', exact: true }).click()
await page.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
await page.getByRole('dialog').waitFor({ state: 'hidden' })
await page.goto(`${base}/products`)
await page.getByRole('button', { name: 'New product' }).click()
await page.getByRole('dialog').getByLabel('Code').fill('P-0')
await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Product 0')
await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
await page.getByLabel(/^Paste rows/).fill('108-88-3\t100')
await page.getByRole('button', { name: 'Add pasted rows' }).click()
await page.getByRole('button', { name: 'Issue this version' }).click()
await page.getByText('Issued versions do not change.').waitFor()
await page.evaluate(
  () =>
    new Promise((resolve, reject) => {
      const open = indexedDB.open('chemilva-studio')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const tx = open.result.transaction(['items', 'revisions'], 'readwrite')
        const items = tx.objectStore('items')
        const revisions = tx.objectStore('revisions')
        items.getAll().onsuccess = (e) => {
          const item = e.target.result[0]
          revisions.getAll().onsuccess = (r) => {
            const revision = r.target.result[0]
            for (let i = 1; i < 1000; i += 1) {
              items.add({ ...item, id: `${item.id}-${i}`, code: `P-${i}`, name: `Product ${i}` })
              revisions.add({ ...revision, id: `${revision.id}-${i}`, itemId: `${item.id}-${i}` })
            }
          }
        }
        tx.oncomplete = resolve
        tx.onerror = () => reject(tx.error)
      }
    }),
)
await page.goto(`${base}/regulations/datasets`)
for (const [name, file] of [['old', 'registry-old'], ['new', 'registry-new']]) {
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Registry snapshot (JSON)').setInputFiles(`tests/fixtures/${file}.json`)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByRole('cell', { name, exact: true }).waitFor()
}
await page.getByLabel('Earlier edition', { exact: true }).click()
await page.getByRole('option').filter({ hasText: 'old' }).click()
await page.getByLabel('Later edition', { exact: true }).click()
await page.getByRole('option').filter({ hasText: 'new' }).click()
const impact = await measure(async () => {
  await page.getByRole('button', { name: 'Compare and trace impact' }).click()
  await page.waitForURL(/\/impact\/.+/, { timeout: 600_000 })
  await page.getByRole('button', { name: /^P-/ }).first().waitFor({ timeout: 600_000 })
})

const shown = (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(-900)
console.error(shown)
console.log(
  JSON.stringify(
    {
      environment: { cpu: os.cpus()[0].model, cores: os.cpus().length, memoryGB: Math.round(os.totalmem() / 1e9), browser: browser.version() },
      batch10000: batch,
      impact1000: impact,
    },
    null,
    2,
  ),
)
await browser.close()
