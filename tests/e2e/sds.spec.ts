import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

async function setUp(page: Page) {
  await page.goto('/substances')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('SDS')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByLabel('CAS number or exact name').fill('108-88-3')
  await page.locator('form').getByRole('button', { name: 'Search' }).click()
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.goto('/products')
  await page.getByRole('button', { name: 'New product' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Code').fill('P-1')
  await dialog.getByLabel('Name', { exact: true }).fill('Thinner')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await page.getByLabel(/^Paste rows/).fill('108-88-3\t100')
  await page.getByRole('button', { name: 'Add pasted rows' }).click()
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('Issued versions do not change.')).toBeVisible()
}

async function importFile(page: Page, content: unknown) {
  await page.goto('/sds/new?from=file')
  await page
    .getByLabel('File', { exact: true })
    .setInputFiles({ name: 'sds.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) })
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page).toHaveURL(/\/sds\/.+\/edit/)
}

async function pdfText(data: Buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdf = await getDocument({ data: new Uint8Array(data), useSystemFonts: false }).promise
  const pages: string[] = []
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const content = await (await pdf.getPage(i)).getTextContent()
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(''))
  }
  // Kangxi and compatibility forms that some fonts map to are the same characters.
  return pages.map((p) => p.normalize('NFKC').replace(/\s/g, ''))
}

test('a draft from the product keeps 16 sections, saves and leads to each error', async ({ page }, info) => {
  await setUp(page)
  await page.goto('/sds')
  await page.getByRole('button', { name: 'New SDS' }).click()
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page).toHaveURL(/\/sds\/.+\/edit/)

  const headings = page.getByTestId('sds-sheet').locator('h2')
  await page.getByRole('tab', { name: 'Preview' }).click()
  for (let n = 1; n <= 16; n += 1) await expect(headings.nth(n - 1)).toHaveText(new RegExp(`^${n}\\. `))
  await expect(page.getByTestId('sds-sheet')).toContainText('108-88-3')

  // Errors stop the issue and lead to their section.
  await page.getByRole('tab', { name: 'Checks' }).click()
  await expect(page.getByTestId('sds-outcome')).toContainText(/[1-9]\d* errors/)
  await page.getByRole('button', { name: /sections\.4:/ }).first().click()
  await expect(page.locator('legend')).toHaveText('4. First-aid measures')
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByRole('alert')).toContainText('errors remain')

  await page.getByLabel('Reason', { exact: true }).fill('Not yet reviewed')
  await expect(page.getByTestId('save-state')).toContainText('Saved')
  await page.reload()
  await page.getByRole('button', { name: /^4\. First-aid/ }).click()
  await expect(page.getByLabel('Reason', { exact: true })).toHaveValue('Not yet reviewed')
  await page.screenshot({ path: info.outputPath('sds-edit.png'), fullPage: true })

  // A later run of the candidates does not select what was typed by hand.
  await page.getByRole('button', { name: /^1\. Identification/ }).click()
  await page.getByLabel('Content').fill('Written by hand')
  await page.getByRole('button', { name: 'Update from product' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Compare' }).click()
  await expect(page.getByRole('dialog').getByRole('checkbox', { name: /1\. Identification \(edited by hand\)/ })).not.toBeChecked()
  await page.keyboard.press('Escape')

  await page.getByRole('tab', { name: 'Preview' }).click()
  for (const [width, height] of [[1440, 900], [1024, 768]] as const) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    await page.screenshot({ path: info.outputPath(`sds-${width}.png`) })
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Sections', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: /^16\. / })).toBeVisible()
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: info.outputPath('sds-phone.png'), fullPage: true })
})

test('JSON round trip, issue, revision and an unchanged issued print', async ({ page }) => {
  const fixture = JSON.parse(readFileSync('tests/fixtures/sds-synthetic.json', 'utf8'))
  await setUp(page)
  await importFile(page, fixture)
  await expect(page.getByTestId('sds-outcome')).toContainText('0 errors')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON' }).click()
  const written = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  expect(written).toEqual(fixture)

  await page.getByRole('button', { name: 'Export MHLW format' }).click()
  await expect(page.getByRole('dialog')).toContainText('composition.complete')
  const mhlw = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Download' }).click()
  const exported = readFileSync(await (await mhlw).path(), 'utf8')

  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('This version is issued and cannot change.')).toBeVisible()
  await page.getByRole('link', { name: 'Print / save as PDF' }).click()
  const printUrl = page.url()
  const before = await page.getByTestId('sds-sheet').innerText()

  await page.getByRole('link', { name: 'Back to editing' }).click()
  await page.getByRole('button', { name: 'New version' }).click()
  await page.getByLabel('Reason for revision').fill('Supplier changed')
  await page.getByRole('dialog').getByRole('button', { name: 'New version' }).click()
  await expect(page.getByText('Reason for revision: Supplier changed')).toBeVisible()
  await page.getByRole('button', { name: /^16\. / }).click()
  await page.getByLabel('Content').fill('Changed in version 2')
  await expect(page.getByTestId('save-state')).toContainText('Saved')
  await page.goto(printUrl)
  expect(await page.getByTestId('sds-sheet').innerText()).toBe(before)

  // The MHLW file that was written can be read back, with its limits listed first.
  await page.goto('/sds/new?from=file')
  await page.getByLabel('File format').click()
  await page.getByRole('option', { name: /MHLW/ }).click()
  await page.getByLabel('File', { exact: true }).setInputFiles({ name: 'm.json', mimeType: 'application/json', buffer: Buffer.from(exported) })
  await expect(page.getByRole('alert')).toContainText('kept only as text')
})

test('a long multilingual SDS prints every character, with repeated table headings', async ({ page }, info) => {
  const fixture = JSON.parse(readFileSync('tests/fixtures/sds-synthetic.json', 'utf8'))
  const names = Array.from({ length: 90 }, (_, i) => `合成成分${i + 1}番トルエン髙﨑`)
  fixture.language = 'ja'
  fixture.composition.components = names.map((name, i) => ({ ...fixture.composition.components[0], id: `c${i}`, name, cas: null }))
  fixture.composition.complete = false
  fixture.sections[1].text = '日本語の危険有害性。\n中文：易燃液体和蒸气。\nEnglish: highly flammable.\n'.repeat(20)
  await setUp(page)
  await importFile(page, fixture)
  await page.getByRole('link', { name: 'Print / save as PDF' }).click()
  await page.getByTestId('sds-sheet').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: info.outputPath('sds-print.png'), fullPage: true })
  const pdf = await page.pdf({ preferCSSPageSize: true, path: info.outputPath('sds.pdf') })
  const pages = await pdfText(pdf)
  const all = pages.join('')
  expect(pages.length).toBeGreaterThan(2)
  for (const name of names) expect(all).toContain(name)
  for (const phrase of ['易燃液体和蒸气', '危険有害性の要約', '下書き']) expect(all).toContain(phrase)
  expect(pages.filter((p) => p.includes('濃度(%)')).length).toBeGreaterThan(1)
  expect(pages[1]).toContain(`2/${pages.length}`)
})

test('a newer formulation is listed and drafted, with the reason written out', async ({ page }, info) => {
  const fixture = JSON.parse(readFileSync('tests/fixtures/sds-synthetic.json', 'utf8'))
  await setUp(page)
  await importFile(page, fixture)
  await expect(page.getByTestId('sds-outcome')).toContainText('0 errors')
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('This version is issued and cannot change.')).toBeVisible()
  await page.goto('/sds')
  await expect(page.getByRole('region', { name: 'SDS to revise' })).toHaveCount(0)

  await page.goto('/products')
  await page.getByRole('button', { name: 'P-1', exact: true }).click()
  await page.getByRole('button', { name: 'New version' }).click()
  await page.getByRole('button', { name: 'Issue this version' }).click()
  await expect(page.getByText('Issued versions do not change.')).toBeVisible()

  await page.goto('/sds')
  const updates = page.getByRole('region', { name: 'SDS to revise' })
  await expect(updates).toContainText('Formulation v1 → v2')
  await page.screenshot({ path: info.outputPath('sds-updates.png'), fullPage: true })
  await updates.getByRole('button', { name: 'Create drafts (1)' }).click()
  await expect(updates.getByRole('status')).toHaveText('Drafts created: 1')
  await page.getByRole('table').getByRole('link').first().click()
  await expect(page.getByText('Reason for revision: Formulation P-1 v1 → v2', { exact: false })).toBeVisible()
  // The imported text was not generated here, so it is named for checking and left as it was.
  await expect(page.getByText('To be checked by hand', { exact: false })).toBeVisible()
})

test('a trade secret is withheld with a kept record, and saved phrases are reused', async ({ page }, info) => {
  const fixture = JSON.parse(readFileSync('tests/fixtures/sds-synthetic.json', 'utf8'))
  fixture.jurisdiction = 'JP'
  await setUp(page)
  await importFile(page, fixture)
  await page.getByRole('button', { name: /^3\. / }).click()
  await page.getByRole('button', { name: 'Withhold as a trade secret' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Substitute chemical name').fill('Alkyl benzene')
  const apply = dialog.getByRole('button', { name: 'Replace with the substitute name' })
  await expect(apply).toBeDisabled()
  for (const box of await dialog.getByRole('checkbox').all()) await box.click()
  await apply.click()
  await expect(page.getByText('Keep this record for five years', { exact: false })).toBeVisible()
  await page.screenshot({ path: info.outputPath('withheld.png'), fullPage: true })

  await page.getByRole('button', { name: /^16\. / }).click()
  await page.getByLabel('Content').fill('Ask the maker.')
  await page.getByRole('button', { name: 'Save this text as a phrase' }).click()
  await page.getByLabel('Content').fill('')
  await page.getByLabel('Saved phrases').click()
  await page.getByRole('option', { name: 'Ask the maker.' }).click()
  await page.getByRole('button', { name: 'Insert' }).click()
  await expect(page.getByLabel('Content')).toHaveValue('Ask the maker.')
  await expect(page.getByTestId('save-state')).toContainText('Saved')
  await page.reload()
  await page.getByRole('button', { name: /^3\. / }).click()
  await expect(page.getByText('Keep this record for five years', { exact: false })).toBeVisible()
})

test('the published wording of H and P codes is inserted into section 2', async ({ page }) => {
  await setUp(page)
  await importFile(page, JSON.parse(readFileSync('tests/fixtures/sds-synthetic.json', 'utf8')))
  await page.getByRole('button', { name: /^2\. / }).click()
  await page.getByLabel('H and P codes').fill('h225, P501 H999')
  await page.getByRole('button', { name: 'Insert the published wording' }).click()
  await expect(page.getByLabel('Content')).toHaveValue(/H225 Highly flammable liquid and vapour\./)
  await expect(page.getByText('No published wording for: H999')).toBeVisible()
  await expect(page.getByText('Complete the blank or choose the option in: P501')).toBeVisible()
})
