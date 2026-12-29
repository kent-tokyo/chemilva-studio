import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'

test.use({ serviceWorkers: 'allow' })
// The update test rewrites dist/sw.js, so these run one at a time.
test.describe.configure({ mode: 'serial' })

async function offlineReady(page: Page) {
  await page.goto('/settings')
  await expect(page.getByText('Ready to work offline.')).toBeVisible({ timeout: 60_000 })
}

async function newProject(page: Page, name: string) {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill(name)
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

/** Every request the context makes to anywhere but the app itself. */
function outside(context: BrowserContext) {
  const found: string[] = []
  context.on('request', (request) => {
    const url = request.url()
    if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(url)) found.push(url)
  })
  return found
}

test('offline: restart, revise, check, SDS and label, back up and restore elsewhere', async ({ page, context, browser }) => {
  test.setTimeout(180_000)
  const sent = outside(context)
  await offlineReady(page)

  await context.setOffline(true)
  await page.close()
  const app = await context.newPage()
  await newProject(app, 'Offline')
  const notice = app.getByRole('region', { name: 'Where your data is kept' })
  await expect(notice).toContainText('only in this browser')
  await notice.getByRole('button', { name: 'Got it' }).click()
  await expect(notice).toHaveCount(0)

  await app.goto('/substances')
  await app.getByLabel('CAS number or exact name').fill('108-88-3')
  await app.locator('form').getByRole('button', { name: 'Search' }).click()
  await app.getByRole('button', { name: 'Register', exact: true }).click()
  await app.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
  await expect(app.getByRole('dialog')).toBeHidden()

  await app.goto('/products')
  await app.getByRole('button', { name: 'New product' }).click()
  await app.getByRole('dialog').getByLabel('Code').fill('P-1')
  await app.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Thinner')
  await app.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await app.getByLabel(/^Paste rows/).fill('108-88-3\t100')
  await app.getByRole('button', { name: 'Add pasted rows' }).click()
  await app.getByRole('button', { name: 'Issue this version' }).click()
  await expect(app.getByText('Issued versions do not change.')).toBeVisible()
  // Revise the formulation and issue the second version.
  await app.getByRole('button', { name: 'New version' }).click()
  await app.getByRole('button', { name: 'Issue this version' }).click()
  await expect(app.getByText('Issued versions do not change.')).toBeVisible()

  await app.goto('/regulations')
  await app.getByLabel('CAS number or exact name').fill('108-88-3')
  await app.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(app.getByRole('row').nth(1)).toBeVisible()

  await app.goto('/sds/new?from=file')
  await app.getByLabel('File', { exact: true }).setInputFiles('tests/fixtures/sds-synthetic.json')
  await app.getByRole('button', { name: 'Create draft' }).click()
  await expect(app).toHaveURL(/\/sds\/.+\/edit/)
  await app.getByRole('button', { name: 'Issue this version' }).click()
  await expect(app.getByText('This version is issued and cannot change.')).toBeVisible()

  await app.goto('/labels')
  await app.getByLabel('SDS version').click()
  await app.getByRole('option').first().click()
  await app.getByLabel('Label size').click()
  await app.getByRole('option', { name: '100 × 70 mm' }).click()
  await app.getByRole('button', { name: 'Create label' }).click()
  await expect(app.getByTestId('label')).toContainText('H225')
  const [svg] = await Promise.all([app.waitForEvent('download'), app.getByRole('button', { name: /SVG/ }).click()])
  expect(readFileSync(await svg.path(), 'utf8')).toContain('<svg')

  await app.goto('/settings')
  await expect(app.getByRole('list', { name: 'The download includes, for all projects:' })).toContainText('Formulation versions: 2')
  const [file] = await Promise.all([app.waitForEvent('download'), app.getByRole('button', { name: 'Download backup' }).click()])
  const backup = readFileSync(await file.path())

  const elsewhere = await browser.newContext({ serviceWorkers: 'block' })
  const sentElsewhere = outside(elsewhere)
  const other = await elsewhere.newPage()
  await other.goto('http://localhost:4173/settings')
  await other.locator('#backup-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup })
  await other.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(other.getByRole('dialog')).toBeHidden()
  const [again] = await Promise.all([other.waitForEvent('download'), other.getByRole('button', { name: 'Download backup' }).click()])
  const restored = JSON.parse(readFileSync(await again.path(), 'utf8')) as { manifest: Record<string, number> }
  const { manifest } = JSON.parse(backup.toString('utf8')) as typeof restored
  for (const table of ['projects', 'substances', 'items', 'revisions', 'sds', 'sdsRevisions', 'labels']) {
    expect(restored.manifest[table], table).toBe(manifest[table])
  }
  expect(manifest.labels).toBe(1)
  await elsewhere.close()

  expect([...sent, ...sentElsewhere]).toEqual([])
})

test('after another tab writes, this one stops saving until reloaded', async ({ page, context }) => {
  await newProject(page, 'First')
  await page.goto('/substances')
  await page.getByLabel('CAS number or exact name').fill('108-88-3')
  const second = await context.newPage()
  await newProject(second, 'Second')

  await expect(page.getByText('Data was changed in another tab.')).toBeVisible()
  // What was typed here is still there.
  await expect(page.getByLabel('CAS number or exact name')).toHaveValue('108-88-3')
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByText('Data was changed in another tab.')).toHaveCount(0)
})

test('a new build waits, is held while something is typed, and reloads only on request', async ({ page }) => {
  await offlineReady(page)
  const path = 'dist/sw.js'
  const original = readFileSync(path, 'utf8')
  try {
    await newProject(page, 'Update')
    await page.goto('/substances')
    writeFileSync(path, original.replace(/const BUILD = '[0-9a-f]+'/, "const BUILD = 'next'"))
    await page.getByLabel('CAS number or exact name').fill('108-88-3')
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update())
    const update = page.getByRole('alert').getByRole('button', { name: 'Update', exact: true })
    await expect(update).toBeDisabled({ timeout: 60_000 })
    await expect(page.getByLabel('CAS number or exact name')).toHaveValue('108-88-3')
    await page.goto('/settings')
    await expect(update).toBeEnabled()
    await Promise.all([page.waitForEvent('load'), update.click()])
    await expect(update).toHaveCount(0)
    expect(await page.evaluate(async () => (await caches.keys()).includes('studio-next'))).toBe(true)
  } finally {
    writeFileSync(path, original)
  }
})
