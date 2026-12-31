import { expect, test } from '@playwright/test'
import { collectErrors } from './viewer.js'

/** The website (site/), opened as a file: it has no server or build of its own. */
const site = new URL('../site/index.html', import.meta.url).href

let errors: string[]
test.beforeEach(async ({ page }) => {
  errors = collectErrors(page)
  await page.goto(site)
})
test.afterEach(() => expect(errors).toEqual([]))

test('the divider between plan and show follows a drag', async ({ page }) => {
  const box = (await page.locator('.hero').boundingBox())!
  const y = box.y + box.height * 0.6
  await page.mouse.move(box.x + box.width * 0.46, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.2, y, { steps: 5 })
  await page.mouse.up()
  const divider = (await page.locator('.divider').boundingBox())!
  expect((divider.x - box.x) / box.width).toBeCloseTo(0.2, 1)
})

test('a camera from the list shows its picture and its values, and opens large with both', async ({ page }) => {
  await page.getByRole('button', { name: /At the bar Does/ }).click()
  const shot = page.getByRole('button', { name: 'Enlarge camera 4, At the bar' })
  await expect(shot.locator('img')).toHaveAttribute('src', 'images/camera-4.jpg')
  await expect(shot).toContainText('H 1.65 m')
  await shot.click()
  const large = page.getByRole('dialog')
  await expect(large).toContainText('CAM 4')
  // the overlay has to lie exactly on the picture
  const picture = (await large.locator('img').boundingBox())!
  const overlay = (await large.locator('.monitor').boundingBox())!
  for (const side of ['x', 'y', 'width', 'height'] as const) expect(overlay[side]).toBeCloseTo(picture[side], 0)
  await page.keyboard.press('Escape')
  await expect(large).toBeHidden()
})

for (const [name, file] of [
  ['fixture picker', 'fixture-picker'],
  ['light settings', 'light-settings'],
  ['artists on stage', 'artists'],
  ['Export window', 'export'],
  ['camera sheet', 'camera-sheet'],
])
  test(`the ${name} opens large without the camera overlay and closes with its button`, async ({ page }) => {
    await page.getByRole('button', { name: `Enlarge the ${name}` }).click()
    const large = page.getByRole('dialog')
    await expect(large.locator('img')).toHaveAttribute('src', `images/${file}.jpg`)
    await expect.poll(() => large.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    await expect(large.locator('.monitor')).toHaveCount(0)
    await large.getByRole('button', { name: 'Close' }).click()
    await expect(large).toBeHidden()
  })

for (const width of [360, 820, 2560])
  test(`nothing is wider than the page at ${width} px, and the content stops at 1280 px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    for (const box of await page.locator('.wide, .hero').all()) expect((await box.boundingBox())!.width).toBeLessThanOrEqual(1280)
  })
