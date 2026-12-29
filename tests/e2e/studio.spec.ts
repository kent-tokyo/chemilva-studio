import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function createProject(page: Page, name: string) {
  await page.getByRole('button', { name: 'New project' }).first().click()
  await page.getByLabel('Project name').fill(name)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

async function download(page: Page) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download backup' }).click(),
  ])
  return readFile(await file.path(), 'utf8')
}

const upload = (page: Page, content: string) =>
  page.getByLabel('Backup file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(content) })

const projectRows = (backup: string) =>
  (JSON.parse(backup).records.projects as { name: string; createdAt: string; updatedAt: string }[])
    .map(({ name, createdAt, updatedAt }) => ({ name, createdAt, updatedAt }))
    .sort((a, b) => a.name.localeCompare(b.name))

test('create, reload, rename, back up and restore in another browser context', async ({ page, browser }) => {
  await page.goto('/')
  await createProject(page, '洗浄剤A')
  await createProject(page, 'Adhesive B')
  await page.reload()
  await expect(page.getByTestId('project-switcher')).toHaveText('Adhesive B')

  await page.getByRole('button', { name: 'Actions for Adhesive B' }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByLabel('Project name').fill('Adhesive C')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('project-switcher')).toHaveText('Adhesive C')
  await expect(page.getByTestId('save-state')).toHaveText('Saved')

  await page.goto('/settings')
  const backup = await download(page)

  const context = await browser.newContext()
  const other = await context.newPage()
  await other.goto('/settings')
  await upload(other, backup)
  await expect(other.getByRole('dialog')).toContainText('Projects: 2')
  await other.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(other.getByRole('dialog')).toBeHidden()
  expect(projectRows(await download(other))).toEqual(projectRows(backup))
  await context.close()
})

test('bad files and a full disk leave existing data unchanged', async ({ page }) => {
  await page.goto('/')
  await createProject(page, 'Keep me')
  await page.goto('/settings')
  const backup = await download(page)
  const before = projectRows(backup)

  const cases: [string, string][] = [
    [backup.slice(0, -30), 'damaged or is not a backup'],
    [JSON.stringify({ ...JSON.parse(backup), formatVersion: 99 }), 'newer version'],
    [backup.replace('Keep me', 'Changed'), 'changed or damaged'],
  ]
  for (const [content, message] of cases) {
    await upload(page, content)
    await expect(page.getByRole('alert')).toContainText(message)
  }

  await page.evaluate(() => {
    IDBObjectStore.prototype.add = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await upload(page, backup)
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('not enough storage')

  await page.reload()
  expect(projectRows(await download(page))).toEqual(before)
})

test('a failed save keeps the input and says so', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    IDBObjectStore.prototype.add = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Project name').fill('Unsaved')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('not saved')
  await expect(page.getByLabel('Project name')).toHaveValue('Unsaved')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('save-state')).toHaveText('Save failed')
})

test('English is the default and a chosen language survives a reload', async ({ browser }) => {
  // A Japanese browser still starts in English.
  const context = await browser.newContext({ locale: 'ja-JP' })
  const page = await context.newPage()
  await page.goto('/settings')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings')
  for (const [option, heading, lang] of [
    ['日本語', '設定', 'ja'],
    ['简体中文', '设置', 'zh-CN'],
    ['English', 'Settings', 'en'],
  ] as const) {
    await page.locator('#language').click()
    await page.getByRole('option', { name: option }).click()
    await expect(page.getByTestId('save-state')).toHaveAttribute('role', 'status')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
  }
  await context.close()
})

test('sample data is kept apart from real data', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try the sample' }).click()
  await expect(page.getByText('You are viewing sample data')).toBeVisible()
  await expect(page.getByTestId('project-switcher')).toContainText('Sample:')
  await page.getByRole('button', { name: 'Leave the sample' }).click()
  await expect(page.getByText('No projects yet')).toBeVisible()
})

test('keyboard search navigates and returns focus', async ({ page }) => {
  await page.goto('/')
  await createProject(page, 'Alpha')
  await createProject(page, 'Beta')
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByPlaceholder('Type a page').fill('Alpha')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('project-switcher')).toHaveText('Alpha')
  // The first palette must be gone: reopened while it closes, it keeps its old return target.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const search = page.getByRole('button', { name: 'Search' })
  await search.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search).toBeFocused()
})

test('the real engine matches and nothing leaves the app', async ({ page, baseURL }) => {
  const requests: { url: string; body: string | null }[] = []
  page.context().on('request', (r) => requests.push({ url: r.url(), body: r.postData() }))
  await page.goto('/')
  await createProject(page, 'SECRET-FORMULA-123')
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Run engine check' }).click()
  await expect(page.getByText('Matches the expected result')).toBeVisible()
  await expect(page.getByText('ベンゼン (71-43-2)')).toBeVisible()

  expect(requests.some((r) => r.url.endsWith('.wasm'))).toBe(true)
  for (const request of requests) {
    expect(request.url.startsWith(baseURL!) || /^(data|blob):/.test(request.url), request.url).toBe(true)
    expect(request.body).toBeNull()
    expect(decodeURIComponent(request.url)).not.toMatch(/SECRET|71-43-2/)
  }
})

test('engine load failure can be retried and backup still works', async ({ page }) => {
  await page.goto('/')
  await createProject(page, 'Offline')
  await page.goto('/settings')
  await page.context().route('**/*.wasm', (route) => route.abort())
  await page.getByRole('button', { name: 'Run engine check' }).click()
  await expect(page.getByRole('alert')).toContainText('could not be loaded')
  expect(projectRows(await download(page))).toHaveLength(1)
  await page.context().unroute('**/*.wasm')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('Matches the expected result')).toBeVisible()
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
  // 1440×900 at 200% zoom
  { width: 720, height: 450 },
]) {
  test(`layout at ${viewport.width}x${viewport.height} has no page scroll sideways`, async ({ page }, info) => {
    await page.setViewportSize(viewport)
    await page.goto('/')
    await createProject(page, 'とても長い名前のプロジェクト：洗浄剤および接着剤の含有化学物質確認と顧客向け回答資料の準備 2026年度版')
    const check = async (name: string) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, name).toBeLessThanOrEqual(0)
      const path = info.outputPath(`${name}-${viewport.width}.png`)
      await page.screenshot({ path, fullPage: true })
      await info.attach(`${name}-${viewport.width}`, { path, contentType: 'image/png' })
    }
    await check('projects-en')
    await page.goto('/settings')
    await page.getByRole('button', { name: 'Run engine check' }).click()
    await expect(page.getByText('Matches the expected result')).toBeVisible()
    await check('settings-en')
    await page.locator('#language').click()
    await page.getByRole('option', { name: '日本語' }).click()
    await check('settings-ja')
  })
}
