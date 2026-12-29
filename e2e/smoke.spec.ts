import { expect, test } from '@playwright/test'
import { expectPicture } from './viewer.js'

test('the demo club opens and renders without errors', async ({ page }) => {
  test.setTimeout(180_000) // room for the slow loading below
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  // A first visit: no venues (other tests make theirs on the same server).
  const venues = (await (await page.request.get('/api/venues')).json()) as { id: string }[]
  for (const { id } of venues) expect((await page.request.delete(`/api/venues/${id}`)).ok()).toBe(true)

  await page.goto('/')
  // With no venues yet, the Venues window opens and offers the demo club.
  const model = page.waitForResponse((res) => res.url().includes('/model.glb') && res.ok())
  await page.getByRole('button', { name: 'Open the demo club' }).click()
  await model
  await expect(page.getByRole('tab', { name: /Lights\s*18/ })).toBeVisible()
  // With the full look, drawn in software, this can take longer than the usual 30 s on a slow CI computer.
  await expect(page.getByText('Loading venue…')).toBeHidden({ timeout: 90_000 })

  await expectPicture(page)
  expect(errors).toEqual([])
})
