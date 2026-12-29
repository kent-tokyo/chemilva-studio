import { expect, test, type Page } from '@playwright/test'

async function product(page: Page) {
  await page.goto('/substances')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Stock')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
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
  await page.goto('/sds/new')
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page).toHaveURL(/\/sds\/.+\/edit/)
}

async function choose(page: Page, label: string, option: string | RegExp) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: option, exact: typeof option === 'string' }).click()
}

test('stock of a container, the SDS from a phone, and independent work records', async ({ page }) => {
  // No camera permission is given: the number can be typed.
  await product(page)
  await page.goto('/inventory')
  for (const name of ['Shelf', 'Yard']) {
    await page.getByRole('button', { name: 'New storage location' }).click()
    await page.getByLabel('Site').fill('Plant')
    await page.getByLabel('Storage location', { exact: true }).fill(name)
    await page.getByRole('form', { name: 'New storage location' }).getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('form', { name: 'New storage location' })).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'New container' }).click()
  await page.getByLabel('Container number', { exact: true }).fill('C-001')
  await choose(page, 'Product version', /P-1/)
  await page.getByLabel('Expiry date').fill('2026-01-01')
  await page.getByRole('form', { name: 'New container' }).getByRole('button', { name: 'Save' }).click()
  await expect(page).toHaveURL(/\/inventory\/cnt_/)

  const form = page.getByRole('form', { name: 'Record' })
  const record = form.getByRole('button', { name: 'Record' })
  await form.getByLabel('Quantity').fill('10')
  await choose(page, 'To', 'Plant / Shelf')
  await record.click()
  await expect(page.getByTestId('total')).toHaveText('10 kg')

  await choose(page, 'Movement', 'Move')
  await form.getByLabel('Quantity').fill('4')
  await choose(page, 'From', 'Plant / Shelf')
  await choose(page, 'To', 'Plant / Yard')
  await record.click()
  await expect(page.getByRole('definition').filter({ hasText: '6 kg' })).toBeVisible()
  await expect(page.getByTestId('total')).toHaveText('10 kg')

  await choose(page, 'Movement', 'Issue')
  await form.getByLabel('Quantity').fill('7')
  await record.click()
  await expect(form.getByRole('alert')).toContainText('not that much')
  await form.getByLabel('Quantity').fill('1')
  await choose(page, 'Unit', 'L')
  await record.click()
  await expect(form.getByRole('alert')).toContainText('cannot be converted')
  await expect(page.getByTestId('total')).toHaveText('10 kg')

  // Home collects what needs attention.
  await page.goto('/')
  const attention = page.getByRole('region', { name: 'Stock and work to review' })
  await expect(attention).toContainText('Expired containers: 1')

  // Two works with one product are separate, and neither is called safe.
  for (const title of ['Cleaning', 'Filling']) {
    await page.goto('/safety/new')
    await page.getByLabel('Work name').fill(title)
    await choose(page, 'Product version', /P-1/)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page).toHaveURL(/\/safety\/wrk_/)
    await expect(page.getByTestId('work-status')).toContainText('Information missing')
  }
  await page.getByLabel('What is done').fill('Fill cans')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.goto('/safety')
  const works = page.getByRole('list', { name: 'Work', exact: true })
  await expect(works.getByRole('listitem')).toHaveCount(2)
  await expect(works).not.toContainText(/\bsafe\b/i)
  await page.screenshot({ path: 'test-results/safety.png', fullPage: true })

  // A narrow screen: from the number to the SDS in two steps.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/inventory')
  await page.getByLabel('Container number, lot or product').fill('C-001')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: 'test-results/inventory-phone.png', fullPage: true })
  await page.getByRole('link', { name: 'Open draft SDS' }).click()
  await expect(page.getByTestId('sds-sheet')).toBeVisible()
})
