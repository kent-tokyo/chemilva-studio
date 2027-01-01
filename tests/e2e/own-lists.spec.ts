import { expect, test } from '@playwright/test'

test('an imported list is used by substance search', async ({ page }) => {
  await page.goto('/products')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('China')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.goto('/regulations/datasets')
  await page.getByLabel('Name', { exact: true }).fill('hazchem')
  await page.getByLabel('Registry snapshot (JSON)').setInputFiles(['tests/fixtures/hazchem-base.json', 'tests/fixtures/hazchem-add.json'])
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page.getByRole('cell', { name: /Catalogue of Hazardous Chemicals \(China\)$/ }).first()).toBeVisible()

  await page.goto('/regulations')
  await expect(page.getByText('From lists you imported: Catalogue of Hazardous Chemicals (China)')).toBeVisible()
  // The second file's entry is found too, so both were stored.
  await page.getByLabel('CAS number or exact name').fill('67-64-1')
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await expect(page.getByText('架空危険化学品B').first()).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('own-lists.png'), fullPage: true })
})
