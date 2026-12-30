import { expect, test } from '@playwright/test'

// As during a deploy: one file of the app is missing the first time it is asked for.
for (const [name, path, file] of [
  ["the app's own script", '/', /\/assets\/index-.*\.js$/],
  ['the script of a page', '/substances', /\/assets\/SubstancesPage-.*\.js$/],
] as const) {
  test(`the page loads itself again when ${name} is missing once`, async ({ page }) => {
    let failed = 0
    await page.route(file, (route) => (failed++ ? route.continue() : route.fulfill({ status: 404, body: 'Not found' })))
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(failed).toBe(2)
  })

  test(`a file that stays missing does not reload for ever: ${name}`, async ({ page }) => {
    let failed = 0
    await page.route(file, (route) => {
      failed++
      return route.fulfill({ status: 404, body: 'Not found' })
    })
    await page.goto(path)
    await page.waitForTimeout(2000)
    expect(failed).toBe(2)
  })
}
