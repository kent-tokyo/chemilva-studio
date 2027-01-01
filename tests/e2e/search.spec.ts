import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function createProject(page: Page, name: string) {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).first().click()
  await page.getByLabel('Project name').fill(name)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

const nav = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).click()
const lawRow = (page: Page, law: string) => page.getByRole('row').filter({ hasText: law })
const PRTR = 'PRTR Act (Japan)'

test('search a substance, register it, reload, and open its regulations', async ({ page }) => {
  await createProject(page, 'P1')
  await nav(page, 'Substances')
  await page.getByLabel('CAS number or exact name').fill('７１－４３－２')
  await page.getByLabel('Basis date').fill('2026-12-27')
  await page.locator('form').getByRole('button', { name: 'Search' }).click()
  await expect(lawRow(page, PRTR)).toContainText('Listed: review')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Benzene')
  await page.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('already registered')
  await page.keyboard.press('Escape')

  await page.reload()
  await expect(page.getByRole('cell', { name: 'Benzene', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Check regulations: Benzene' }).click()
  await expect(page.getByLabel('CAS number or exact name')).toHaveValue('71-43-2')
  expect(page.url()).not.toContain('71-43-2')
  await page.getByLabel('Basis date').fill('2026-12-27')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(lawRow(page, PRTR)).toContainText('Listed: review')
  await expect(page.getByText('CLP Regulation')).toHaveCount(0)

  await page.getByRole('button', { name: `Evidence for ${PRTR}` }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet).toContainText('nite-jp-kakanho')
  await expect(sheet).toContainText('NITE')
  await expect(sheet).toContainText('0.13.0')
  await page.keyboard.press('Escape')
})

test('a name search offers candidates and picks none itself', async ({ page }) => {
  await page.goto('/substances')
  await page.getByLabel('CAS number or exact name').fill('キシレン')
  await page.locator('form').getByRole('button', { name: 'Search' }).click()
  await expect(page.getByText('matches several CAS numbers')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: '95-47-6' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Register', exact: true }).first()).toBeDisabled()
})

test('an invalid number is explained and keeps the input', async ({ page }) => {
  await page.goto('/regulations')
  await page.getByLabel('CAS number or exact name').fill('71-43-3')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('not a valid CAS number')
  await expect(page.getByLabel('CAS number or exact name')).toHaveValue('71-43-3')
})

const mixed = [
  'code\tCAS',
  '00012\t71-43-2',
  '00013\t7732-18-5',
  '00014\t71-43-3',
  '00015\t',
  '00016\t71-43-2',
].join('\n')

async function paste(page: Page, text: string) {
  await page.getByLabel('Or paste cells').fill(text)
  await page.getByRole('button', { name: 'Read pasted cells' }).click()
}

async function csvDownload(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()])
  return (await readFile(await file.path(), 'utf8')).trim().split('\r\n')
}

test('batch check returns every row in order and exports it', async ({ page, baseURL }) => {
  const outside: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL!) && !/^(blob|data):/.test(r.url())) outside.push(r.url())
  })
  await page.goto('/imports')
  await paste(page, mixed)
  await expect(page.getByTestId('batch-summary')).toContainText('Rows: 5. Different inputs: 3. Repeated rows: 1. Rows without input: 1.')
  await page.getByLabel('Basis date').fill('2026-12-27')
  await page.getByRole('button', { name: 'Run check' }).click()
  await expect(page.getByText('Rows: 5 · Selected: 0')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: '71-43-3' })).toContainText('Invalid CAS number')

  const lines = await csvDownload(page)
  expect(lines).toHaveLength(6)
  expect(lines.slice(1).map((l) => l.split(',')[1])).toEqual(['00012', '00013', '00014', '00015', '00016'])
  expect(lines[1]).toContain('Listed: review')
  expect(lines[1]!.split(',').slice(2)).toEqual(lines[5]!.split(',').slice(2))

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Excel' }).click()])
  expect((await readFile(await file.path())).subarray(0, 2).toString()).toBe('PK')

  // Changing the question removes the old results.
  await page.getByLabel('Basis date').fill('2026-12-26')
  await expect(page.getByRole('button', { name: 'Download CSV' })).toBeHidden()
  expect(outside).toEqual([])
})

/** Distinct, valid CAS numbers, so that nothing is deduplicated away. */
function casNumbers(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const digits = String(100000 + i)
    const check = [...digits].reverse().reduce((sum, d, n) => sum + Number(d) * (n + 1), 0) % 10
    return `${digits.slice(0, -2)}-${digits.slice(-2)}-${check}`
  })
}

test('1,000 rows: cancel leaves nothing behind, then the full run completes', async ({ page }, info) => {
  await page.goto('/imports')
  await paste(page, `CAS\tid\n${casNumbers(1000).map((c, i) => `${c}\t${i}`).join('\n')}`)
  const run = page.getByRole('button', { name: 'Run check' })
  // The run can end before a driver's click lands (WebKit on a CI runner), so the
  // page presses Cancel itself the moment the button is rendered.
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      const cancel = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')
      if (!cancel) return
      observer.disconnect()
      cancel.click()
    }).observe(document.body, { childList: true, subtree: true })
  })
  await run.click()
  await expect(page.getByText('Cancelled. No results were kept.')).toBeVisible()
  await page.waitForTimeout(1000)
  await expect(page.getByRole('button', { name: 'Download CSV' })).toBeHidden()

  const started = Date.now()
  await run.click()
  // The page stays usable while the worker runs.
  await page.getByRole('heading', { name: 'Batch check' }).click()
  await expect(page.getByText('Rows: 1000 · Selected: 0')).toBeVisible({ timeout: 60_000 })
  const elapsed = Date.now() - started
  info.annotations.push({ type: 'batch-1000-ms', description: String(elapsed) })
  console.log(`1,000 distinct rows against 7 regulations: ${elapsed} ms`)
  expect(await csvDownload(page)).toHaveLength(1001)
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
  { width: 720, height: 450 },
]) {
  test(`search screens at ${viewport.width}x${viewport.height} do not scroll sideways`, async ({ page }, info) => {
    await page.setViewportSize(viewport)
    await createProject(page, 'Layout')
    const check = async (name: string) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, name).toBeLessThanOrEqual(0)
      const path = info.outputPath(`${name}-${viewport.width}.png`)
      await page.screenshot({ path, fullPage: true, animations: 'disabled' })
      await info.attach(`${name}-${viewport.width}`, { path, contentType: 'image/png' })
    }
    await page.goto('/substances')
    await page.getByLabel('CAS number or exact name').fill('71-43-2')
    await page.locator('form').getByRole('button', { name: 'Search' }).click()
    await expect(lawRow(page, PRTR)).toBeVisible()
    await check('substances')
    await page.goto('/regulations')
    await page.getByLabel('CAS number or exact name').fill('71-43-2')
    await page.getByLabel('Basis date').fill('2026-12-27')
    await page.getByRole('button', { name: 'Check', exact: true }).click()
    await expect(lawRow(page, PRTR)).toBeVisible()
    await check('regulations')
    await page.getByRole('button', { name: `Evidence for ${PRTR}` }).click()
    await expect(page.getByRole('dialog')).toContainText('nite-jp-kakanho')
    await check('evidence')
    await page.goto('/imports')
    await paste(page, mixed)
    await page.getByRole('button', { name: 'Run check' }).click()
    await expect(page.getByRole('button', { name: 'Download CSV' })).toBeVisible()
    await check('imports')
  })
}
