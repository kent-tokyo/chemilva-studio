import { expect, test } from '@playwright/test'

test('custom fields are renamed per language and names follow the language', async ({ page }, info) => {
  await page.goto('/suppliers')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Fields')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Custom fields' }).click()
  await dialog.getByRole('button', { name: 'Add field' }).click()
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await dialog.getByLabel('Field name (English)').fill('Contact person')
  await dialog.getByLabel('Field name (日本語)').fill('担当者')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'New supplier' }).click()
  await dialog.getByLabel('Code').fill('S-1')
  await dialog.getByLabel('Name', { exact: true }).fill('Acme')
  await dialog.getByText('Names in other languages').click()
  await dialog.getByLabel('Name (日本語)').fill('アクメ')
  await dialog.getByLabel('Contact person').fill('Sato')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('columnheader', { name: 'Contact person' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Acme', exact: true })).toBeVisible()

  // The filter finds a name written in another language.
  await page.getByRole('textbox', { name: 'Filter' }).fill('アクメ')
  await expect(page.getByRole('cell', { name: 'Sato', exact: true })).toBeVisible()

  await page.goto('/settings')
  await page.getByLabel('Language').click()
  await page.getByRole('option', { name: '日本語' }).click()
  await page.goto('/suppliers')
  await expect(page.getByRole('columnheader', { name: '担当者' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'アクメ', exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('fields.png'), fullPage: true })

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})
