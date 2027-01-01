import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

async function substance(page: Page, cas: string) {
  await page.goto('/substances')
  const form = page.locator('form')
  await form.getByLabel('CAS number or exact name').fill(cas)
  await form.getByRole('button', { name: 'Search' }).click()
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

async function create(page: Page, kind: 'material' | 'product', code: string, rows: string) {
  await page.goto(`/${kind}s`)
  await page.getByRole('button', { name: `New ${kind}` }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Code', { exact: true }).fill(code)
  await dialog.getByLabel('Name', { exact: true }).fill(`${code} name`)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: `${code} ${code} name` })).toBeVisible()
  await page.getByLabel(/^Paste rows/).fill(rows)
  await page.getByRole('button', { name: 'Add pasted rows' }).click()
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('Issued versions do not change.')).toBeVisible()
}

async function importDataset(page: Page, name: string, file: string) {
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Registry snapshot (JSON)').setInputFiles(`tests/fixtures/${file}.json`)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page.getByRole('cell', { name, exact: true })).toBeVisible()
}

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click()
  await page.getByRole('option', { name: option }).click()
}

async function importList(page: Page, customer: string, csv: string) {
  await page.getByLabel('Customer', { exact: true }).first().fill(customer)
  await page.getByLabel('List name').fill('limits')
  await page.getByLabel('Table (.xlsx, .csv, .tsv)').setInputFiles({ name: 'rules.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await page.getByRole('button', { name: 'Save list' }).click()
  await expect(page.getByText(`${customer} · limits`)).toBeVisible()
}

test('a list change is traced to products, and customer rules stay apart', async ({ page }, info) => {
  // The fixture's new entry applies from 2027-01-01, so the day is held before it.
  await page.clock.setFixedTime(new Date('2026-12-30T03:00:00Z'))
  await page.goto('/products')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Impact')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  for (const cas of ['108-88-3', '67-64-1', '64-17-5']) await substance(page, cas)
  await create(page, 'material', 'M1', '108-88-3\t50\n64-17-5\t50')
  await create(page, 'material', 'M2', '108-88-3\t100')
  await create(page, 'product', 'P', 'M1\t60\nM2\t40')
  await create(page, 'product', 'Q', '67-64-1\t100')

  // Losing M1 would reach P and nothing else.
  await page.goto('/materials')
  await page.getByRole('button', { name: 'M1', exact: true }).click()
  await page.getByRole('tab', { name: 'Where used' }).click()
  const loss = page.getByRole('region', { name: 'If this material is discontinued' })
  await expect(loss).toContainText('Affected: 1 product(s), 0 material(s)')
  await expect(loss.getByRole('link', { name: 'P P name' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('discontinuation.png'), fullPage: true })

  await page.goto('/regulations/datasets')
  await importDataset(page, 'Old', 'registry-old')
  await importDataset(page, 'New', 'registry-new')
  await choose(page, 'Earlier edition', 'Old')
  await choose(page, 'Later edition', 'New')
  await page.getByRole('button', { name: 'Compare and trace impact' }).click()

  // P is one product although toluene reaches it through two materials; Q loses a listing.
  await expect(page.getByRole('button', { name: 'Needs review: 2' })).toBeVisible()
  await expect(page.getByText('Difference between lists')).toBeVisible()
  await expect(page.getByText(/not yet in force/)).toBeVisible()
  await page.getByRole('button', { name: 'P P name' }).click()
  const detail = page.getByRole('region', { name: 'P P name' })
  await expect(detail).toContainText('M1 v1')
  await expect(detail).toContainText('M2 v1')
  await detail.getByLabel('Memo').fill('confirmed with the supplier')
  await detail.getByRole('button', { name: 'Mark handled' }).click()
  await expect(page.getByRole('button', { name: 'Handled: 1' })).toBeVisible()
  await expect(detail.getByRole('list', { name: 'History' })).toContainText('confirmed with the supplier')
  await page.screenshot({ path: info.outputPath('impact.png'), fullPage: true })

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const csv = readFileSync(await (await download).path(), 'utf8')
  expect(csv).toContain('confirmed with the supplier')
  expect(csv).toContain('Synthetic list new')

  // Importing another edition leaves what was found before.
  await page.goto('/regulations/datasets')
  await importDataset(page, 'Again', 'registry-old')
  await page.goto('/')
  await page.getByRole('link', { name: 'Handled: 1' }).click()
  await expect(page.getByRole('button', { name: 'P P name' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Q Q name' })).toBeHidden()

  await create(page, 'product', 'R', '64-17-5\t0.05')

  await page.goto('/customer-lists')
  await importList(page, 'Customer A', 'CAS,type,threshold,unit\n108-88-3,prohibited,,\n64-17-5,threshold,1,%\n')
  await importList(page, 'Customer B', 'CAS,type\n67-64-1,report\n')
  const results = page.getByRole('region', { name: 'Check products against a customer' })
  await results.getByLabel('Customer').click()
  await page.getByRole('option', { name: 'Customer A' }).click()
  await expect(results.getByRole('cell', { name: 'Prohibited' })).toBeVisible()
  // Ethanol is 30 % in P against a threshold of 1 %.
  await expect(results.getByRole('cell', { name: /Over the threshold/ })).toBeVisible()
  // R names 0.05 % ethanol and nothing else, so it can be neither cleared nor left out.
  await expect(results.getByRole('cell', { name: /the unknown part could take it over/ })).toBeVisible()
  await expect(results.getByTestId('unchecked')).toContainText('R R name')
  await expect(results.getByRole('cell', { name: 'Report required' })).toBeHidden()
  // P holds M1 at 60 % and M2 at 40 %: toluene 30 + 40 %, ethanol 30 %.
  await expect(results.getByRole('cell', { name: '70 %', exact: true })).toBeVisible()
  await expect(results.getByRole('cell', { name: '30 %', exact: true })).toBeVisible()
  // The bundled lists answer in their own column.
  await expect(results.getByRole('cell', { name: '…' })).toHaveCount(0, { timeout: 15_000 })
  await page.screenshot({ path: info.outputPath('customer.png'), fullPage: true })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: info.outputPath('customer-phone.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
