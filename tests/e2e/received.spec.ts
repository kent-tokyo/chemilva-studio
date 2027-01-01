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

test('a scanned PDF is recognised in the browser and every row is left to be checked', async ({ page }) => {
  test.setTimeout(90_000)
  const outside: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:4173') && /^https?:/.test(r.url())) outside.push(r.url())
  })
  await setUp(page)
  await page.goto('/sds/inbox')
  // A page that is only a picture: there is no text in the file to read.
  const jpeg = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 1240
      canvas.height = 400
      const context = canvas.getContext('2d')!
      context.fillStyle = '#fff'
      context.fillRect(0, 0, 1240, 400)
      context.fillStyle = '#000'
      context.font = '40px sans-serif'
      context.fillText('Product name: Test Thinner', 60, 100)
      context.fillText('Toluene    108-88-3    10-20%', 60, 220)
      return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]!
    }),
    'base64',
  )
  await page.getByLabel('File', { exact: true }).setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: imagePdf(jpeg, 1240, 400) })
  await page.getByLabel('Language of the document').click()
  await page.getByRole('option', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Recognise the text (OCR)' }).click()
  await expect(page.getByLabel('Product name', { exact: true })).toHaveValue('Test Thinner', { timeout: 60_000 })
  await page.getByLabel('Supplier product code').fill('SC-1')
  await page.getByRole('button', { name: 'Register' }).click()
  await expect(page.getByText('Read by character recognition', { exact: false })).toBeVisible()
  await expect(page.getByText('108-88-3').first()).toBeVisible()
  // The recognition engine and its data come from this site only.
  expect(outside).toEqual([])
})

function imagePdf(jpeg: Buffer, width: number, height: number): Buffer {
  const content = `q ${width / 2} 0 0 ${height / 2} 0 0 cm /I Do Q`
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width / 2} ${height / 2}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`),
    Buffer.concat([
      Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
      jpeg,
      Buffer.from('\nendstream'),
    ]),
    Buffer.from(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
  ]
  let file = Buffer.from('%PDF-1.4\n')
  const offsets = objects.map((body, i) => {
    const at = file.length
    file = Buffer.concat([file, Buffer.from(`${i + 1} 0 obj\n`), body, Buffer.from('\nendobj\n')])
    return at
  })
  const xref = file.length
  const table = offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  return Buffer.concat([file, Buffer.from(`xref\n0 6\n0000000000 65535 f \n${table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)])
}

test('lines of the composition section that are not read are shown until a person settles them', async ({ page }, info) => {
  await setUp(page)
  const original = docx(['Product name: Cleaner', '3. Composition/information on ingredients'], [
    ['Chemical name', 'CAS No.', 'Content (wt%)'],
    ['Toluene', '108-88-3', '10-20'],
    ['Ethanol', 'Trade secret', 'Balance'],
    ['see the supplier for details'],
  ])
  await upload(page, 'section.docx', original, 'S-9', '2026-01-10')
  await expect(page.getByText('Lines of the composition section not read: 1.', { exact: false })).toBeVisible()
  await expect(page.getByText('Stated as the balance; not calculated.')).toBeVisible()
  await expect(page.getByText('CAS number withheld by the supplier.')).toBeVisible()
  await page.screenshot({ path: info.outputPath('unread.png'), fullPage: true })
  await page.getByRole('region', { name: 'Lines not read' }).getByRole('button', { name: 'Not a component' }).click()
  await expect(page.getByRole('region', { name: 'Lines not read' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Stated as the balance; not calculated.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Lines not read' })).toHaveCount(0)
})

test('shows where on the page a candidate was read', async ({ page }, info) => {
  await setUp(page)
  await upload(page, 'text.pdf', pdf(['Toluene 108-88-3 10 - 20 %']), 'P-9', '')
  await page.getByRole('button', { name: 'p.1', exact: true }).click()
  await expect(page.getByTestId('source-mark')).toBeVisible()
  await page.screenshot({ path: info.outputPath('source.png') })
})
