import { readFileSync } from 'node:fs'
import { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } from '@zxing/library'
import { expect, test, type Locator, type Page } from '@playwright/test'

test.use({ deviceScaleFactor: 4, viewport: { width: 1440, height: 900 } })

const statement = '引火性の高い液体及び蒸気（試験用の架空の文言）'

function fixture() {
  const data = JSON.parse(readFileSync('tests/fixtures/sds-synthetic.json', 'utf8'))
  data.product = { ...data.product, id: 'SYN-A-001', name: '試験用洗浄剤（長い名称の架空製品）' }
  const classification = data.ghs[0].record.classifications[0]
  classification.hazard_statements = [{ code: 'H225', text: statement }]
  classification.signal_words = ['危険']
  return data
}

async function setUp(page: Page) {
  await page.goto('/substances')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Labels')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByLabel('CAS number or exact name').fill('108-88-3')
  await page.locator('form').getByRole('button', { name: 'Search' }).click()
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  // An SDS belongs to a product.
  await page.goto('/products')
  await page.getByRole('button', { name: 'New product' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Code').fill('P-1')
  await dialog.getByLabel('Name', { exact: true }).fill('Cleaner')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await page.getByLabel(/^Paste rows/).fill('108-88-3\t100')
  await page.getByRole('button', { name: 'Add pasted rows' }).click()
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('Issued versions do not change.')).toBeVisible()
  await page.goto('/sds/new?from=file')
  await page
    .getByLabel('File', { exact: true })
    .setInputFiles({ name: 'sds.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture())) })
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page).toHaveURL(/\/sds\/.+\/edit/)
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('This version is issued and cannot change.')).toBeVisible()
}

async function newLabel(page: Page, size: string) {
  await page.goto('/labels')
  await page.getByLabel('SDS version').click()
  await page.getByRole('option').first().click()
  await page.getByLabel('Label size').click()
  await page.getByRole('option', { name: size }).click()
  await page.getByRole('button', { name: 'Create label' }).click()
  await expect(page).toHaveURL(/\/labels\/lbl_/)
}

/** Reads the code in a screenshot of an element, as a scanner would. */
async function scan(page: Page, target: Locator, format: BarcodeFormat) {
  const png = (await target.screenshot()).toString('base64')
  const image = await page.evaluate(async (data) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    // A white border stands for the paper around the code.
    const canvas = document.createElement('canvas')
    canvas.width = img.width + 80
    canvas.height = img.height + 80
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(img, 40, 40)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    const grey: number[] = []
    for (let i = 0; i < pixels.length; i += 4) grey.push(pixels[i]!)
    return { grey, width: canvas.width, height: canvas.height }
  }, png)
  const source = new RGBLuminanceSource(new Uint8ClampedArray(image.grey), image.width, image.height)
  const reader = new MultiFormatReader()
  reader.setHints(new Map<DecodeHintType, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [format]], [DecodeHintType.TRY_HARDER, true], [DecodeHintType.CHARACTER_SET, 'UTF-8']]))
  return reader.decode(new BinaryBitmap(new HybridBinarizer(source))).getText()
}

async function pdfPages(data: Buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdf = await getDocument({ data: new Uint8Array(data) }).promise
  const pages: { widthMm: number; heightMm: number; text: string }[] = []
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i)
    const [, , w, h] = page.view
    const content = await page.getTextContent()
    pages.push({
      widthMm: (w! / 72) * 25.4,
      heightMm: (h! / 72) * 25.4,
      text: content.items.map((item) => ('str' in item ? item.str : '')).join('').normalize('NFKC').replace(/\s/g, ''),
    })
  }
  return pages
}

test('a label from an issued SDS: placing by keyboard, export, print and codes', async ({ page }, info) => {
  await setUp(page)
  await newLabel(page, '100 × 70 mm')
  const label = page.getByTestId('label')
  await expect(label).toContainText('H225')
  await expect(label.locator('image[data-pictogram="GHS02"]')).toHaveCount(1)

  // Keyboard only: focus a part, move it, undo.
  const handle = label.locator('[data-handle="product"]')
  const x = Number(await handle.getAttribute('x'))
  await handle.focus()
  await page.keyboard.press('ArrowRight')
  await expect(handle).toHaveAttribute('x', String(x + 1))
  await page.keyboard.press('Control+z')
  await expect(handle).toHaveAttribute('x', String(x))
  await page.keyboard.press('ArrowRight')

  await page.getByLabel('Add a part').selectOption('barcode')
  await page.getByLabel('Left (mm)').fill('30')
  await page.getByLabel('Top (mm)').fill('20')
  await expect(page.getByText('Barcode overlaps', { exact: false }).or(page.getByText('overlaps Barcode', { exact: false })).first()).toBeVisible()
  // Moved to free space beside the pictograms.
  // A value typed while the page is still applying the last change can be put back (React renders
  // before it has seen the typing), so each is typed until the label has it, as a person would.
  const barcode = label.locator('[data-handle="barcode"]')
  for (const [field, value, attribute] of [
    ['Left (mm)', '55', 'x'],
    ['Top (mm)', '7', 'y'],
    ['Height (mm)', '10', 'height'],
  ] as const) {
    await expect(async () => {
      await page.getByLabel(field).fill(value)
      await expect(barcode).toHaveAttribute(attribute, value, { timeout: 1000 })
    }).toPass()
  }
  await expect(page.getByTestId('save-state')).toContainText('Saved')
  await page.reload()
  await expect(label.locator('[data-handle="barcode"]')).toHaveAttribute('x', '55')
  await page.screenshot({ path: info.outputPath('label-editor.png'), scale: 'css' })

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'SVG' }).click()
  const svg = readFileSync(await (await download).path(), 'utf8')
  expect(svg).toContain('width="100mm"')
  expect(svg).toContain('data:image/svg+xml')
  expect(svg).toContain('H225')
  expect(svg).not.toContain('data-editor')

  await page.getByRole('link', { name: 'Print / PDF' }).click()
  const sheet = page.getByTestId('page').first()
  await expect(sheet).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const qr = await scan(page, sheet.locator('[data-element="qr"]').first(), BarcodeFormat.QR_CODE)
  expect(qr).toContain('SYN-A-001')
  expect(qr).not.toContain('108-88-3')
  expect(await scan(page, sheet.locator('[data-element="barcode"] svg').first(), BarcodeFormat.CODE_128)).toBe('SYN-A-001')

  const single = await pdfPages(await page.pdf({ preferCSSPageSize: true, path: info.outputPath('label.pdf') }))
  expect(single).toHaveLength(1)
  expect(single[0]!.widthMm).toBeCloseTo(100, 0)
  expect(single[0]!.heightMm).toBeCloseTo(70, 0)
  for (const phrase of ['H225', '危険', '試験用洗浄剤']) expect(single[0]!.text).toContain(phrase)
  expect(single[0]!.text).toContain(statement.normalize('NFKC'))

  // A4: two across and four down; from position 8, three labels take two pages.
  await page.getByLabel('Output').click()
  await page.getByRole('option', { name: 'A4 sheet' }).click()
  await page.getByLabel('Start position').fill('8')
  await page.getByLabel('Number of labels').fill('3')
  await expect(page.getByTestId('page')).toHaveCount(2)
  const imposed = await pdfPages(await page.pdf({ preferCSSPageSize: true, path: info.outputPath('sheet.pdf') }))
  expect(imposed.map((p) => Math.round(p.widthMm))).toEqual([210, 210])
  expect(imposed.map((p) => p.text.split('H225').length - 1)).toEqual([1, 2])
})

test('a second size, and a revised SDS leaves the old label alone', async ({ page }, info) => {
  await setUp(page)
  await newLabel(page, '50 × 80 mm')
  const old = page.url()
  await expect(page.getByTestId('label')).toContainText('H225')
  await page.getByRole('button', { name: 'Hazard statements', exact: true }).click()
  await page.getByRole('textbox', { name: 'Text' }).fill(statement.repeat(30))
  await expect(page.getByText('Hazard statements has more text than its box holds.')).toBeVisible()
  await expect(page.getByText('Hazard statements differs from the SDS.')).toBeVisible()
  await page.getByRole('button', { name: 'Use the SDS value' }).click()
  await expect(page.getByText('Hazard statements differs from the SDS.')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('label-50x80.png') })

  await page.goto('/sds')
  await page.locator('tbody a').first().click()
  await page.getByRole('button', { name: 'New version' }).click()
  await page.getByLabel('Reason for revision').fill('Changed')
  await page.getByRole('dialog').getByRole('button', { name: 'New version' }).click()
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('This version is issued and cannot change.')).toBeVisible()

  await page.goto(old)
  await expect(page.getByText('The SDS has a newer issued version (2). This label is not changed.')).toBeVisible()
  await page.getByRole('button', { name: 'Make an updated copy' }).click()
  await expect(page).not.toHaveURL(old)
  await expect(page.getByText('SDS v2 · Issued')).toBeVisible()
  await page.goto(old)
  await expect(page.getByText('SDS v1 · Issued')).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})
