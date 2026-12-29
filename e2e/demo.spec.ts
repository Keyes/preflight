import { expect, test } from '@playwright/test'
import { SITE_PORT } from './playwright.config.js'
import { clickInList, collectErrors, expectPicture, lightsOf, setStoreState, storeState } from './viewer.js'

/** The website with the demo in it, built and served as plain files under /preflight/, as GitHub Pages does: there is no pre(f)light server behind it. */
const site = `http://localhost:${SITE_PORT}/preflight/`

test('the demo opens from the website, takes changes, saves none of them and offers nothing that needs the server', async ({ page }) => {
  test.setTimeout(180_000) // room for loading twice on a slow CI computer
  const errors = collectErrors(page)
  const outside: string[] = [] // requests that failed or left the published folder
  page.on('requestfailed', (request) => outside.push(`${request.url()} failed`))
  page.on('response', (response) => {
    const url = response.url()
    if (response.status() >= 400 || !(url.startsWith(site) || /^(data|blob):/.test(url))) outside.push(`${url} ${response.status()}`)
  })

  await page.goto(site)
  await page.getByRole('link', { name: 'Open the demo club' }).click()
  await expect(page).toHaveURL(`${site}demo/`)
  const lights = page.getByRole('tab', { name: /^Lights/ })
  await expect(lights).toHaveText(/18$/)
  // The smoke test looks at the full look; here a cheap one keeps software rendering fast (see openDemoClub).
  await setStoreState(page, 'settings', { shadows: false, softBeams: false, bloom: 0, animate: false, renderRest: 0.25, renderMoving: 0.25 })
  await expect(page.getByText('Loading venue…')).toBeHidden({ timeout: 90_000 })
  await expectPicture(page)
  await expect(page.getByText('Nothing you change is saved')).toBeVisible()

  // no way to a file upload, another venue or a rider
  await expect(page.getByRole('button', { name: 'Venue Demo club' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'More ways to add lights' })).toHaveCount(0)
  await expect(page.locator('input[type=file]')).toHaveCount(0)

  const view = (await page.locator('canvas').boundingBox())!
  const middle = [view.x + view.width / 2, view.y + view.height / 2] as const

  await page.getByRole('button', { name: '+ Place light' }).click()
  await page.getByRole('searchbox', { name: 'Search fixtures' }).fill('robin 600e spot')
  await page
    .getByRole('dialog', { name: 'Choose a fixture' })
    .getByRole('button', { name: /^Place / })
    .click()
  await page.mouse.click(...middle)
  await expect(lights).toHaveText(/19$/)
  await page.keyboard.press('Escape')

  const beam = async () => (await lightsOf(page, 'demo-club')).find((light) => light.name === 'Beam 1')!.values
  const before = await beam()
  await clickInList(page, 'Beam 1')
  await page.keyboard.press('t')
  await page.waitForTimeout(350) // Babylon takes two clicks within 300 ms as a double tap
  await page.mouse.click(...middle)
  await expect.poll(beam).not.toEqual(before)

  await page.keyboard.press('Escape')
  await page.keyboard.press('2')
  await expect.poll(async () => (await storeState<{ activeId: string | null }>(page, 'cameras')).activeId).toBeTruthy()

  // longer than the autosave waits, then a reload: everything is as it was
  await page.waitForTimeout(700)
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0)
  await page.reload()
  await expect(lights).toHaveText(/18$/)
  expect(await beam()).toEqual(before)

  expect(errors).toEqual([])
  expect(outside).toEqual([])
})
