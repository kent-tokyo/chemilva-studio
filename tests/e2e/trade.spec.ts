import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { watchTextareas } from './diag'

watchTextareas()

async function createProject(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Trade')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

test('tariff candidates: import and export, out of scope, several candidates, keeping a reason', async ({ page }) => {
  await createProject(page)
  await page.goto('/trade')
  const search = page.getByRole('form', { name: 'Search the schedule' })
  await search.getByRole('textbox').fill('2902.30')
  await search.getByRole('button', { name: 'Search' }).click()
  const hierarchy = page.getByRole('region', { name: 'Hierarchy' })
  await expect(hierarchy).toContainText('290230')
  await hierarchy.getByRole('button', { name: 'Add 290230 to the comparison' }).click()

  // A chapter that is not held is said to be so, with nothing filled in.
  await search.getByRole('textbox').fill('7208')
  await search.getByRole('button', { name: 'Search' }).click()
  await expect(hierarchy).toContainText('This chapter is not held')

  await search.getByRole('textbox').fill('2902')
  await search.getByRole('button', { name: 'Search' }).click()
  await hierarchy.getByRole('button', { name: 'Add 2902 to the comparison' }).click()
  const comparison = page.getByRole('region', { name: 'Compare candidates' })
  await expect(comparison.getByRole('row')).toHaveCount(3)

  const keep = comparison.getByRole('button', { name: 'Keep as a report' })
  await expect(keep).toBeDisabled()
  await comparison.getByRole('combobox', { name: 'Adopted code' }).click()
  await page.getByRole('option').first().click()
  await comparison.getByLabel('Reason for the choice (required)').fill('Single compound')
  await page.screenshot({ path: 'test-results/trade.png', fullPage: true })
  await keep.click()
  await comparison.getByRole('link', { name: 'Open the report' }).click()
  await expect(page.getByRole('article')).toContainText('Single compound')
  await expect(page.getByRole('article')).toContainText('does not determine a tariff classification')

  // Switching direction clears what the other table answered.
  await page.goto('/trade')
  await search.getByRole('textbox').fill('2902.30')
  await search.getByRole('button', { name: 'Search' }).click()
  await expect(hierarchy).toBeVisible()
  await page.getByRole('combobox', { name: 'Direction' }).click()
  await page.getByRole('option', { name: 'Export' }).click()
  await expect(hierarchy).toHaveCount(0)
  await expect(search.getByRole('textbox')).toHaveValue('')
})

test('transport: unknown UN number, section 14 mismatch, missing quantity', async ({ page }) => {
  await createProject(page)
  const document = JSON.parse(readFileSync('tests/fixtures/sds-synthetic.json', 'utf8')) as Record<string, unknown>
  document.schema_version = 2
  document.details = {
    transport: { regulated: true, un_number: '1294', proper_shipping_name: 'Toluene', hazard_class: '3', packing_group: 'III' },
  }
  // An SDS needs an issued product.
  await page.goto('/substances')
  await page.getByLabel('CAS number or exact name').fill('108-88-3')
  await page.locator('form').getByRole('button', { name: 'Search' }).click()
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.goto('/products')
  await page.getByRole('button', { name: 'New product' }).click()
  await page.getByRole('dialog').getByLabel('Code').fill('P-1')
  await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Thinner')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await page.getByLabel(/^Paste rows/).fill('108-88-3\t100')
  await page.getByRole('button', { name: 'Add pasted rows' }).click()
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('Issued versions do not change.')).toBeVisible()

  await page.goto('/sds/new?from=file')
  await page.getByLabel('File', { exact: true }).setInputFiles({
    name: 'sds.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(document)),
  })
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page).toHaveURL(/\/sds\/(?!new)/)

  await page.goto('/transport')
  const un = page.getByRole('region', { name: 'UN number and loading list' })
  await un.getByRole('textbox').fill('UN9999')
  await un.getByRole('button', { name: 'Search' }).click()
  await expect(un).toContainText('No entry is in the US table')

  await un.getByRole('textbox').fill('1294')
  await un.getByRole('button', { name: 'Search' }).click()
  await un.getByRole('button', { name: /Add UN1294/ }).click()
  await un.getByRole('textbox').fill('UN1830')
  await un.getByRole('button', { name: 'Search' }).click()
  await un.getByRole('button', { name: /Add UN1830/ }).click()
  await un.getByRole('button', { name: 'Check segregation (highway)' }).click()
  await expect(un).toContainText('UN1294')

  const section = page.getByRole('region', { name: 'SDS section 14 against the US table' })
  await section.getByRole('combobox').click()
  await page.getByRole('option').first().click()
  await section.getByRole('button', { name: 'Check section 14' }).click()
  await expect(page.getByTestId('section-check')).toContainText('The packing group differs.')
  await page.screenshot({ path: 'test-results/transport-us.png', fullPage: true })

  await page.getByRole('tab', { name: 'Japan (road)' }).click()
  await expect(page.getByTestId('section-check')).toHaveCount(0)
  await page.getByRole('button', { name: 'Check the load' }).click()
  await expect(page.getByText('A missing quantity is not taken as zero')).toBeVisible()
  await page.getByRole('combobox', { name: 'Category' }).click()
  await page.getByRole('option', { name: 'Class 1 petroleums' }).click()
  await page.getByLabel('Quantity').fill('300')
  await page.getByRole('combobox', { name: 'Water soluble (class 4)' }).click()
  await page.getByRole('option', { name: 'No', exact: true }).click()
  await page.getByRole('button', { name: 'Check the load' }).click()
  await expect(page.getByTestId('road-result')).toContainText('Total multiple of the designated quantity: 1.5')
  await page.screenshot({ path: 'test-results/transport-jp.png', fullPage: true })
  await page.getByRole('button', { name: 'Keep as a report' }).click()
  await page.getByRole('link', { name: 'Open the report' }).click()
  await expect(page.getByRole('article')).toContainText('Class 1 petroleums')

  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['/trade', '/transport']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await page.evaluate(() => window.document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  }
})
