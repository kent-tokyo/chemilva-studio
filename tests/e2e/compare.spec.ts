import { expect, test, type Page } from '@playwright/test'

async function project(page: Page) {
  await page.goto('/products')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Compare')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

async function substance(page: Page, cas: string) {
  await page.goto('/substances')
  await page.getByLabel('CAS number or exact name').fill(cas)
  await page.locator('form').getByRole('button', { name: 'Search' }).click()
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

test('compare plans, confirm data, discard and adopt', async ({ page }, info) => {
  await project(page)
  await substance(page, '108-88-3')
  await substance(page, '67-64-1')

  await page.goto('/products')
  await page.getByRole('button', { name: 'New product' }).click()
  await page.getByRole('dialog').getByLabel('Code', { exact: true }).fill('P')
  await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Thinner')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await page.getByLabel(/^Paste rows/).fill('108-88-3\t0.5\n67-64-1\t99.5')
  await page.getByRole('button', { name: 'Add pasted rows' }).click()
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await page.getByRole('link', { name: 'Compare formulations' }).click()

  const ghs = page.getByTestId('ghs-results')
  const row = ghs.getByRole('row').filter({ hasText: /carcinogen/i })
  // Without confirmed data nothing is called safe.
  await expect(row).toContainText('Undetermined')

  // Register a dataset, then confirm each candidate.
  const compareUrl = page.url()
  await page.getByRole('link', { name: 'GHS data' }).last().click()
  await expect(page.getByLabel('Dataset file (JSON)')).toBeDisabled()
  await page.getByLabel(/checked the source terms/).check()
  await page.getByLabel('Dataset file (JSON)').setInputFiles('tests/fixtures/ghs-synthetic.json')
  await expect(page.getByText('synthetic-qa')).toBeVisible()
  await page.goto(compareUrl)
  // The synthetic data was retrieved on this day.
  await page.getByLabel('Basis date').fill('2026-12-27')
  for (const cas of ['108-88-3', '67-64-1']) {
    const review = page.getByRole('listitem').filter({ hasText: cas })
    await review.getByRole('button', { name: 'Find GHS candidates' }).click()
    await review.locator('summary').click()
    await review.getByRole('button', { name: 'Use this record' }).click()
    await expect(review.getByText('GHS confirmed')).toBeVisible()
  }
  await page.getByLabel('The lines list every ingredient').click()
  await expect(page.getByLabel('The lines list every ingredient')).toBeChecked()
  await expect(row).toContainText('Not classified')

  await page.getByRole('button', { name: 'Start plan A' }).click()
  await page.getByRole('button', { name: 'Start plan B' }).click()
  await page.getByRole('tab', { name: 'Plan A' }).click()
  await page.getByLabel('Value 1').fill('1')
  await page.getByLabel('Value 2').fill('99')
  await expect(row).toContainText('Category 2')
  await expect(row).toContainText('Changed')
  await page.screenshot({ path: info.outputPath('compare.png'), fullPage: true })

  await page.getByRole('tab', { name: 'Plan B' }).click()
  await page.getByRole('button', { name: 'Discard plan' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard plan' }).click()
  await expect(page.getByRole('tab', { name: 'Plan B' })).toBeHidden()

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: info.outputPath('compare-phone.png'), fullPage: true })
  await page.setViewportSize({ width: 1280, height: 720 })

  await page.getByRole('button', { name: 'Adopt as new version' }).click()
  await expect(page.getByRole('combobox', { name: 'Version' })).toContainText('v2 Issued')
  await page.getByRole('combobox', { name: 'Version' }).click()
  await page.getByRole('option', { name: 'v1 Issued' }).click()
  await expect(page.getByRole('cell', { name: '0.5 %', exact: true })).toBeVisible()
})
