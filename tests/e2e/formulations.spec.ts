import { expect, test, type Page } from '@playwright/test'
import { watchTextareas } from './diag'

watchTextareas()

async function register(page: Page, name: string) {
  await page.goto('/products')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill(name)
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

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
}

async function issue(page: Page) {
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('Issued versions do not change.')).toBeVisible()
}

test('materials in a product, revision and switch draft', async ({ page }, info) => {
  await register(page, 'Coatings')
  for (const cas of ['108-88-3', '67-64-1', '71-43-2']) await substance(page, cas)

  await create(page, 'material', 'A', '108-88-3\t70\n67-64-1\t30')
  await issue(page)
  await create(page, 'material', 'B', '108-88-3\t20\n71-43-2\t80')
  await issue(page)
  await create(page, 'product', 'P', 'A\t60\nB\t40\nundisclosed\t非開示')

  // Undo, redo and persistence.
  await expect(page.getByTestId('line')).toHaveCount(3)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('line')).toHaveCount(0)
  await page.getByRole('button', { name: 'Redo' }).click()
  await page.getByLabel('Value 1').fill('101')
  await expect(page.getByText('The amount is above 100 %.')).toBeVisible()
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('fix every row')).toBeVisible()
  await page.getByLabel('Value 1').fill('60')
  // A reload while the write is still under way would lose it.
  await expect(page.getByTestId('save-state')).toContainText('Saved')
  await page.reload()
  await expect(page.getByLabel('Value 1')).toHaveValue('60')
  await page.screenshot({ path: info.outputPath('editor.png'), fullPage: true })
  await issue(page)

  await page.getByRole('tab', { name: 'Structure' }).click()
  const bySubstance = page.getByTestId('by-substance')
  // An undisclosed line without an amount is unknown, not zero.
  await expect(page.getByTestId('totals')).toContainText('0–100 %')
  await expect(bySubstance).toContainText('not an upper limit')
  await bySubstance.getByText(/108-88-3.*Routes: 2/).click()
  await expect(bySubstance.getByText(/A v1 A name 60 %.*70 %/)).toBeVisible()
  await expect(bySubstance.getByText(/Undisclosed or unknown · Routes/)).toBeVisible()
  await page.screenshot({ path: info.outputPath('structure.png'), fullPage: true })

  // The acceptance case: A 60 % and B 40 %, nothing else.
  await create(page, 'product', 'Q', 'A\t60\nB\t40')
  await issue(page)
  await page.getByRole('tab', { name: 'Structure' }).click()
  const total = (cas: string) => page.getByTestId('totals').getByRole('row').filter({ hasText: cas })
  const expected = [['108-88-3', '50 %'], ['67-64-1', '18 %'], ['71-43-2', '32 %']] as const
  for (const [cas, value] of expected) await expect(total(cas)).toContainText(value)
  await page.screenshot({ path: info.outputPath('totals.png'), fullPage: true })
  const productQ = page.url()

  // A product made of materials is evaluated and written into an SDS from the engine's totals.
  await page.getByRole('link', { name: 'Compare formulations' }).click()
  await expect(page.getByTestId('ghs-results').getByRole('row').filter({ hasText: /carcinogen/i })).toContainText('Undetermined')
  await page.goto('/sds/new')
  await page.getByLabel('Issued product version').click()
  await page.getByRole('option', { name: /^Q / }).click()
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page).toHaveURL(/\/sds\/.+\/edit/)
  await page.getByRole('tab', { name: 'Preview' }).click()
  const composition = page.getByTestId('sds-sheet').getByRole('row')
  for (const [cas, value] of expected) await expect(composition.filter({ hasText: cas })).toContainText(value.replace(' %', ''))

  // Revising A leaves the issued product on v1 until its draft is issued.
  await page.goto('/materials')
  await page.getByRole('button', { name: 'A', exact: true }).click()
  await page.getByRole('button', { name: 'New version' }).click()
  await page.getByLabel('Value 1').fill('50')
  await issue(page)
  await page.getByRole('tab', { name: 'Where used' }).click()
  await page.getByRole('listitem').filter({ hasText: 'P v1' }).getByRole('button', { name: 'Draft a switch to v2' }).click()
  await expect(page.getByRole('heading', { name: 'P P name' })).toBeVisible()
  await expect(page.getByLabel('Component 1')).toContainText('A v2')
  await page.getByRole('combobox', { name: 'Version' }).click()
  await page.getByRole('option', { name: 'v1 Issued' }).click()
  await expect(page.getByRole('cell', { name: 'A v1 A name' })).toBeVisible()

  // The product issued with A v1 keeps its totals.
  await page.goto(productQ)
  await page.getByRole('tab', { name: 'Structure' }).click()
  for (const [cas, value] of expected) await expect(total(cas)).toContainText(value)

  // A version in use cannot be deleted.
  await page.goto('/materials')
  await page.getByRole('button', { name: 'A', exact: true }).click()
  await page.getByRole('combobox', { name: 'Version' }).click()
  await page.getByRole('option', { name: 'v1 Issued' }).click()
  await page.getByRole('button', { name: 'Delete version' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete version' }).click()
  await expect(page.getByText(/Used by: .*P v1/)).toBeVisible()
})

test('suppliers, duplicate codes, archive and phone width', async ({ page }, info) => {
  await register(page, 'Raw materials')
  await page.goto('/suppliers')
  const add = async (code: string) => {
    await page.getByRole('button', { name: 'New supplier' }).click()
    await page.getByRole('dialog').getByLabel('Code', { exact: true }).fill(code)
    await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('とても長い名前の架空化学工業株式会社東日本営業本部第一販売部')
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  }
  await add('S-1')
  await expect(page.getByRole('dialog')).toBeHidden()
  await add('S-1')
  await expect(page.getByRole('dialog')).toContainText('already used')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Actions/ }).click()
  await page.getByRole('menuitem', { name: 'Archive' }).click()
  await expect(page.getByRole('cell', { name: 'S-1' })).toBeHidden()
  await page.getByLabel('Show archived').check()
  await expect(page.getByRole('cell', { name: 'S-1' })).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await create(page, 'product', 'LONG-CODE-0000000001', 'undisclosed\t10')
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(await overflow()).toBeLessThanOrEqual(0)
  await page.screenshot({ path: info.outputPath('phone.png'), fullPage: true })
})
