import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const routes = [
  '/', '/substances', '/suppliers', '/materials', '/products', '/masters', '/sds', '/sds/inbox', '/sds/new', '/labels',
  '/regulations', '/regulations/datasets', '/impact', '/customer-lists', '/inventory', '/safety', '/safety/new', '/reports/contents', '/reports/contents/new', '/reports/prtr', '/trade', '/transport', '/imports', '/ghs', '/settings',
]

test('no serious accessibility violation on any main screen', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Check')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  const found: string[] = []
  for (const route of routes) {
    await page.goto(route)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // Colours are judged at rest: a button that has just been enabled is still fading in.
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' })
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    for (const v of violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')) {
      found.push(`${route} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
    }
  }
  expect(found).toEqual([])
})

test('a project can be made and the search used with the keyboard alone', async ({ page }) => {
  await page.goto('/')
  const create = page.getByRole('button', { name: 'New project' })
  for (let i = 0; i < 40 && !(await create.evaluate((e) => e === document.activeElement)); i += 1) await page.keyboard.press('Tab')
  await expect(create).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Keys')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('Enter that confirms an IME conversion does not submit', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).click()
  const name = page.getByRole('dialog').getByRole('textbox')
  const session = await page.context().newCDPSession(page)
  await name.focus()
  // Text still being composed, as a Japanese input method leaves it before Enter.
  await session.send('Input.imeSetComposition', { text: 'にほん', selectionStart: 3, selectionEnd: 3 })
  await session.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', windowsVirtualKeyCode: 229 })
  await expect(page.getByRole('dialog')).toBeVisible()
  await session.send('Input.insertText', { text: '日本' })
  await expect(name).toHaveValue('日本')
})
