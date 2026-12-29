import { expect, test, type Page } from '@playwright/test'
import { docx, pdf } from '../helpers/office'

async function setUp(page: Page) {
  await page.goto('/substances')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Received')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

async function upload(page: Page, name: string, data: Uint8Array, code: string, issued: string, reviewBy = '') {
  await page.goto('/sds/inbox')
  const form = page.getByRole('region', { name: 'Register a received document' })
  await form.getByLabel('File', { exact: true }).setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(data) })
  await form.getByLabel('Supplier product code').fill(code)
  await form.getByLabel('Product name').fill('Cleaner')
  await form.getByLabel('Issue date').fill(issued)
  await form.getByLabel('Next review').fill(reviewBy)
  await form.getByRole('button', { name: 'Register', exact: true }).click()
}

const sheet = (range: string) => docx(['Product name: Cleaner'], [['Toluene', '108-88-3', range]])

async function takeAndConfirm(page: Page) {
  await page.getByRole('button', { name: 'Take over all' }).click()
  await page.getByRole('button', { name: 'I checked these against the original' }).click()
}

test('receive, confirm, adopt and compare a new version', async ({ page }, info) => {
  const outside: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:4173') && /^https?:/.test(r.url())) outside.push(r.url())
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await setUp(page)

  // A renamed copy has the same bytes.
  const original = sheet('10-20%')
  await upload(page, 'v1.docx', original, 'S-1', '2026-01-10', '2026-01-31')
  await expect(page).toHaveURL(/\/sds\/inbox\/rcv_/)
  const first = page.url()
  // fumi shows the original itself.
  await expect(page.getByTestId('original').locator('fumi-reader')).toBeVisible()
  await page.screenshot({ path: info.outputPath('original.png') })
  await expect(page.getByTestId('original').frameLocator('iframe').getByText('Product name: Cleaner')).toBeVisible()
  await page.getByRole('button', { name: 'Take over', exact: true }).click()
  await expect(page.getByText('Confirm the composition to compare and adopt it.')).toBeVisible()
  await page.goto('/materials')
  await expect(page.getByRole('link', { name: 'S-1' })).toHaveCount(0)

  await page.goto(first)
  await page.getByRole('button', { name: 'I checked these against the original' }).click()
  await page.getByRole('button', { name: 'Adopt into a draft of the material' }).click()
  await expect(page.getByText('Products that use this material')).toBeVisible()

  // The same content under another name is refused.
  await upload(page, 'renamed.docx', original, 'S-1', '2026-01-10')
  await expect(page.getByText('The same content is already registered as v1.docx.')).toBeVisible()

  // The same name with other content is a new version.
  await upload(page, 'v1.docx', sheet('15-25%'), 'S-1', '2026-06-10')
  await takeAndConfirm(page)
  await expect(page.getByTestId('changes')).toContainText('Amount changed')
  await expect(page.getByTestId('changes')).toContainText('15')
  await page.screenshot({ path: info.outputPath('compare.png'), fullPage: true })
  await page.getByRole('button', { name: 'Adopt into a draft of the material' }).click()
  await expect(page.getByText('Products that use this material')).toBeVisible()

  await page.goto(first)
  await expect(page.getByTestId('original').frameLocator('iframe').getByText('10-20%')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download original' }).click()
  expect((await download).suggestedFilename()).toBe('v1.docx')

  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Documents to review' }).getByRole('link', { name: 'S-1 Cleaner' })).toBeVisible()
  expect(outside).toEqual([])
})

test('PDF originals, scans and broken files', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await setUp(page)

  await page.goto('/sds/inbox')
  await page.getByLabel('File', { exact: true }).setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') })
  await expect(page.getByText('The file cannot be read.', { exact: false })).toBeVisible()

  await upload(page, 'text.pdf', pdf(['Toluene 108-88-3 10 - 20 %']), 'P-1', '')
  await expect(page).toHaveURL(/\/sds\/inbox\/rcv_/)
  await expect(page.getByTestId('original').locator('.status')).toContainText('1')
  await expect(page.getByTestId('original').locator('img, canvas').first()).toBeVisible()
  await expect(page.getByText('p.1', { exact: false }).first()).toBeVisible()
  await expect(page.getByText('Some text uses fonts', { exact: false })).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('pdf.png'), fullPage: true })

  await upload(page, 'scan.pdf', pdf([]), 'P-2', '')
  await page.getByRole('tab', { name: 'Text with places' }).click()
  await expect(page.getByText('No text could be read', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Add row' }).click()
  await page.getByLabel('CAS 1').fill('64-17-5')
  await page.getByRole('button', { name: 'I checked these against the original' }).click()
  await expect(page.getByRole('button', { name: 'Adopt into a draft of the material' })).toBeEnabled()

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('narrow.png'), fullPage: true })
  expect(errors).toEqual([])
})
