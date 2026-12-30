// Temporary: reproduces the WebKit timeout in CI. Removed before review.
import { expect, test } from '@playwright/test'

test('diag: paste rows right after creating a product', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { log: string[] }
    w.log = []
    const note = (m: string) => w.log.push(`${performance.now().toFixed(1)} ${location.pathname} ${m}`)
    const name = (e: EventTarget | null) => {
      const el = e as HTMLElement | null
      return `${el?.tagName}#${el?.id} ${(el?.textContent ?? '').slice(0, 20)}`
    }
    for (const type of ['focusin', 'focusout', 'input'])
      addEventListener(type, (e) => note(`${type} ${name(e.target)}`), true)
    let area: Element | null = null
    new MutationObserver(() => {
      const now = document.querySelector('textarea')
      if (now !== area) note(now ? (area ? 'textarea replaced' : 'textarea appears') : 'textarea gone')
      area = now
    }).observe(document, { subtree: true, childList: true })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Trade')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.goto('/products')
  await page.getByRole('button', { name: 'New product' }).click()
  await page.getByRole('dialog').getByLabel('Code').fill('P-1')
  await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Thinner')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await page.getByLabel(/^Paste rows/).fill('108-88-3\t100')
  try {
    await expect(page.getByRole('button', { name: 'Add pasted rows' })).toBeEnabled({ timeout: 3000 })
  } catch (error) {
    console.log('VALUE', JSON.stringify(await page.getByLabel(/^Paste rows/).inputValue()))
    console.log((await page.evaluate(() => (window as unknown as { log: string[] }).log)).slice(-30).join('\n'))
    throw error
  }
})
