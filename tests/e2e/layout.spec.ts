import { expect, test } from '@playwright/test'

// A click made while the bundled lists load must not be lost because the row moves under the pointer.
test('registered substances stay in place when the lists arrive', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).first().click()
  await page.getByLabel('Project name').fill('P1')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByRole('link', { name: 'Substances', exact: true }).click()
  await page.getByLabel('CAS number or exact name').fill('71-43-2')
  await page.locator('form').getByRole('button', { name: 'Search' }).click()
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Benzene')
  await page.getByRole('dialog').getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.context().route('**/*.wasm', async (route) => {
    await held
    await route.continue()
  })
  await page.reload()
  const button = page.getByRole('button', { name: 'Check regulations: Benzene' })
  const loading = page.getByText('Loading the bundled lists')
  await expect(button).toBeVisible()
  await expect(loading).toBeVisible()
  const before = await button.boundingBox()
  release()
  await expect(loading).toBeHidden()
  expect((await button.boundingBox())?.y).toBe(before?.y)
})
