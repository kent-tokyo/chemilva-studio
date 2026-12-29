import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const dialog = (page: Page) => page.getByRole('dialog')
const save = async (page: Page) => {
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page)).toBeHidden()
}

async function setUp(page: Page) {
  await page.goto('/masters')
  await page.getByRole('button', { name: 'New project' }).click()
  await dialog(page).getByRole('textbox').fill('Masters')
  await save(page)
  await page.getByRole('button', { name: 'New custom master' }).click()
  await dialog(page).getByLabel('Master name').fill('部門')
  await dialog(page).getByRole('button', { name: 'Add field' }).click()
  await dialog(page).getByLabel('Field name 1').fill('Code')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page)).toContainText('already exist on every record')
  await dialog(page).getByLabel('Field name 1').fill('責任者')
  await dialog(page).getByRole('button', { name: 'Add field' }).click()
  await dialog(page).getByLabel('Field name 2').fill('人数')
  await dialog(page).getByLabel('Type of field 2').click()
  await page.getByRole('option', { name: 'Number' }).click()
  await save(page)
  await expect(page.getByRole('heading', { name: '部門' })).toBeVisible()
}

async function addRecord(page: Page, code: string, name: string, boss: string, count: string) {
  await page.getByRole('button', { name: 'New record' }).click()
  await dialog(page).getByLabel('Code', { exact: true }).fill(code)
  await dialog(page).getByLabel('Name', { exact: true }).fill(name)
  await dialog(page).getByLabel('責任者').fill(boss)
  await dialog(page).getByLabel('人数').fill(count)
}

test('define a master, choose its record on a product and restore it from a backup', async ({ page, browser }, info) => {
  await setUp(page)
  await addRecord(page, 'D-01', '開発部', '架空 太郎', 'many')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page)).toContainText('Enter a number')
  await dialog(page).getByLabel('人数').fill('１２')
  await save(page)
  await addRecord(page, 'D-02', '製造部', '', '')
  await save(page)
  await expect(page.getByRole('row', { name: /D-01/ })).toContainText('12')

  // The product form offers it, and the choice survives a reload.
  await page.goto('/products')
  await page.getByRole('button', { name: 'New product' }).click()
  await dialog(page).getByLabel('Code', { exact: true }).fill('P-1')
  await dialog(page).getByLabel('Name', { exact: true }).fill('Thinner')
  await dialog(page).getByLabel('部門').click()
  await page.getByRole('option', { name: 'D-01 開発部' }).click()
  await page.screenshot({ path: info.outputPath('product-form.png') })
  await save(page)
  await expect(page.getByText('D-01 開発部')).toBeVisible()
  await page.reload()
  await expect(page.getByText('D-01 開発部')).toBeVisible()

  // An archived record stays where it is chosen and is offered nowhere else.
  await page.getByRole('link', { name: '部門' }).click()
  await expect(page.getByRole('row', { name: /D-01/ }).getByRole('cell', { name: '1', exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('records.png') })
  await page.getByRole('button', { name: 'Actions for D-01' }).click()
  await page.getByRole('menuitem', { name: 'Archive' }).click()
  await expect(page.getByRole('row', { name: /D-01/ })).toBeHidden()
  // The list updates before the write is finished; leaving now would drop it.
  await expect(page.getByTestId('save-state')).toHaveText('Saved')
  await page.goto('/products')
  await expect(page.getByRole('row', { name: /P-1/ })).toContainText('開発部')
  await page.getByRole('button', { name: 'P-1', exact: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(dialog(page).getByLabel('部門')).toContainText('D-01 開発部 (archived)')
  await dialog(page).getByLabel('Name', { exact: true }).fill('Thinner 2')
  await save(page)
  await expect(page.getByText('D-01 開発部')).toBeVisible()

  // Renaming and hiding fields.
  await page.getByRole('link', { name: '部門' }).click()
  await page.getByRole('button', { name: 'Edit definition' }).click()
  await expect(dialog(page).getByLabel('Type of field 2')).toBeDisabled()
  await dialog(page).getByLabel('Field name 1').fill('部長')
  await dialog(page).getByRole('button', { name: 'Hide field 2' }).click()
  await page.screenshot({ path: info.outputPath('definition.png') })
  await save(page)
  await page.getByLabel('Show archived').check()
  await expect(page.getByRole('columnheader', { name: '部長' })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: '人数' })).toBeHidden()
  await expect(page.getByRole('row', { name: /D-01/ })).toContainText('架空 太郎')

  await page.goto('/settings')
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()])
  const context = await browser.newContext()
  const other = await context.newPage()
  await other.goto('/settings')
  await other.getByLabel('Backup file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: await readFile(await file.path()) })
  await other.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(dialog(other)).toBeHidden()
  await other.goto('/')
  await other.getByTestId('project-switcher').click()
  await other.getByRole('menuitem', { name: 'Masters', exact: true }).click()
  await other.getByRole('link', { name: 'Products' }).click()
  await expect(other.getByRole('row', { name: /P-1/ })).toContainText('開発部')
  await context.close()
})

test('import a file after checking it, export it, and use a phone', async ({ page }, info) => {
  await setUp(page)
  const choose = async (text: string) =>
    dialog(page).getByLabel(/CSV, TSV/).setInputFiles({ name: 'd.csv', mimeType: 'text/csv', buffer: Buffer.from(text) })
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await choose('コード,名称,人数\n001,開発部,x\n')
  await expect(dialog(page)).toContainText('Row 2, 人数: Enter a number')
  await expect(dialog(page).getByRole('button', { name: 'Import', exact: true })).toBeDisabled()
  await choose('コード,名称,人数\n001,とても長い名前の架空化学工業株式会社東日本営業本部第一販売部,3\n002,製造部,\n')
  await expect(dialog(page)).toContainText('To add: 2. To update: 0.')
  await dialog(page).getByRole('button', { name: 'Import', exact: true }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(page.getByRole('cell', { name: '001', exact: true })).toBeVisible()

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()])
  expect(file.suggestedFilename()).toBe('部門.csv')
  expect(await readFile(await file.path(), 'utf8')).toContain('002,製造部,,')

  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  for (const size of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size)
    expect(await overflow()).toBeLessThanOrEqual(0)
  }
  await page.screenshot({ path: info.outputPath('phone.png') })
  await page.getByRole('button', { name: 'Edit definition' }).click()
  await expect(dialog(page).getByLabel('Field name 1')).toBeInViewport()
  await page.screenshot({ path: info.outputPath('phone-definition.png') })
})
