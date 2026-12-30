import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import {
  cameraAtRest,
  cameraPosition,
  clickAt,
  clickInList,
  collectErrors,
  lightsOf,
  openDemoClub,
  rounded,
  screenPoint,
  setStoreState,
  storeState,
  venueOnServer,
  type DevWindow,
  type Vec3,
} from './viewer.js'

// What the 3D view does with clicks and keys, in the demo club: the floor is at y = 0, the dance floor runs from x -6.5 to
// 6.5 and z 0.3 to 6, and saved view 1 looks at it from behind.

let errors: string[]
let venueId: string

test.beforeEach(async ({ page }) => {
  errors = collectErrors(page)
  venueId = await openDemoClub(page)
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

test('the camera starts at saved view 1, and the view buttons and number keys move it', async ({ page }) => {
  await expect.poll(async () => rounded(await cameraPosition(page))).toEqual([0, 4.6, 9.3])
  await page.keyboard.press('3') // "From the stage"
  await expect.poll(async () => rounded(await cameraPosition(page))).toEqual([0, 2.8, -6.6])
  await page.getByRole('button', { name: 'Inside' }).click()
  await expect.poll(async () => rounded(await cameraPosition(page))[1]).toBe(1.7) // eye height over the floor
  // the venue opens again where the camera was left
  await cameraAtRest(page)
  const left = rounded(await cameraPosition(page))
  await page.waitForTimeout(700) // the pose is written half a second after the camera stops
  await page.reload()
  await expect.poll(async () => rounded(await cameraPosition(page))).toEqual(left)
})

/** Types a value into a field of the camera panel. */
async function type(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).fill(value)
  await page.keyboard.press('Enter')
}

test('a saved camera is set in its panel: height over what is below it, rotation and zoom, each saved at once', async ({ page }) => {
  const camera = async () => (await venueOnServer(page, venueId)).views!.find((v) => v.name === 'From the stage')!
  await page.keyboard.press('3') // "From the stage"
  await expect(page.getByText('above “Stage”')).toBeVisible() // the stage is 1 m high
  await type(page, 'Height above the surface below', '20cm')
  await expect.poll(async () => rounded(await cameraPosition(page), 2)).toEqual([0, 1.2, -6.6])
  await type(page, 'Height above the surface below', '1.5m')
  await type(page, 'Rotation in degrees', '45')
  await type(page, 'Focal length in millimeters', '50')
  await expect.poll(async () => rounded((await camera()).position, 2)).toEqual([0, 2.5, -6.6])
  await expect.poll(async () => rounded([(await camera()).rotation[2], (await camera()).focalLength!], 2)).toEqual([-0.79, 50])

  // with the stage switched off, the camera is measured from what is under it
  await page.getByRole('tab', { name: /Scene/ }).click()
  await page.getByRole('button', { name: 'Hide Stage' }).click()
  await expect(page.getByText('above “Floor”')).toBeVisible()
  await expect(page.getByLabel('Height above the surface below')).toHaveValue('2.50')
})

test('the info on a camera is shown when it is clicked, and typing it moves nothing', async ({ page }) => {
  await page.getByRole('tab', { name: /Cameras/ }).click()
  await page.getByRole('button', { name: /From the stage/ }).click()
  await cameraAtRest(page)
  const before = rounded(await cameraPosition(page))
  await page.getByLabel('Operator', { exact: true }).pressSequentially('wasd 1')
  await page.getByLabel('Notes', { exact: true }).fill('Power from stage left')
  await expect.poll(async () => (await venueOnServer(page, venueId)).views![2].info).toEqual({ operator: 'wasd 1', notes: 'Power from stage left' })
  expect(rounded(await cameraPosition(page))).toEqual(before)

  await page.getByRole('button', { name: /Front row/ }).click()
  await expect(page.getByLabel('Operator', { exact: true })).toHaveValue('')
  await page.getByRole('button', { name: /From the stage/ }).click()
  await expect(page.getByLabel('Operator', { exact: true })).toHaveValue('wasd 1')
})

test('a saved camera is focused on what is clicked, and everything is sharp again when that is turned off', async ({ page }) => {
  const focus = async () => (await venueOnServer(page, venueId)).views![2].focus
  await page.keyboard.press('3') // "From the stage"
  await cameraAtRest(page)
  await page.getByRole('button', { name: 'Click to focus' }).click()
  await expect(page.getByText('Click what should be sharp.')).toBeVisible()
  await clickAt(page, [0, 0, 8])
  await expect.poll(async () => (await focus()) ?? 0).toBeGreaterThan(5) // the room is 14 m long from here, the crowd nearer
  await page.getByRole('button', { name: 'Turn off' }).click()
  await expect.poll(focus).toBeUndefined()
})

test('flying away from a saved camera changes nothing until it is updated, and leaving it levels the view', async ({ page }) => {
  test.setTimeout(180_000) // many steps, each drawn in software
  const saved = async () => rounded((await venueOnServer(page, venueId)).views![1].position)
  const view = () =>
    page.evaluate(() => {
      const { rotation, fov } = (window as unknown as DevWindow).__scene.activeCamera
      return { roll: Math.round(rotation.z * 100) / 100 || 0, fov: Math.round((fov * 180) / Math.PI) }
    })
  await page.keyboard.press('2') // "Front row"
  await cameraAtRest(page)
  const before = rounded(await cameraPosition(page))
  await type(page, 'Rotation in degrees', '90')
  await expect.poll(async () => (await view()).roll).toBe(-1.57)

  const box = (await page.locator('.picture').boundingBox())!
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1)

  await page.locator('canvas').focus()
  await page.keyboard.down('w')
  await expect(page.getByText('You moved away from this camera')).toBeVisible()
  await page.keyboard.up('w')
  await cameraAtRest(page)
  expect(rounded(await cameraPosition(page))).not.toEqual(before)
  expect(await saved()).toEqual(before)
  await page.getByRole('button', { name: 'Go back' }).click()
  await expect.poll(async () => rounded(await cameraPosition(page))).toEqual(before)
  await cameraAtRest(page)
  expect((await view()).roll).toBe(-1.57) // the flight kept the rotation

  await page.locator('canvas').focus()
  await page.keyboard.down('w')
  await expect(page.getByText('You moved away from this camera')).toBeVisible()
  await page.keyboard.up('w')
  await cameraAtRest(page)
  const there = rounded(await cameraPosition(page))
  await page.getByRole('button', { name: 'Update camera' }).click()
  await expect.poll(saved).toEqual(there)

  await page.keyboard.press('Escape')
  await expect(page.locator('.picture')).toBeHidden()
  await expect.poll(view).toEqual({ roll: 0, fov: 60 })
})

test('a light selected in the list gets the gizmo, G and R switch it between moving and turning, and several share one', async ({ page }) => {
  const [wash1] = await lightsOf(page, venueId)
  const attached = () =>
    page.evaluate(() => {
      const { gizmos, positionGizmoEnabled, rotationGizmoEnabled } = (window as unknown as DevWindow).__gizmo
      const gizmo = positionGizmoEnabled ? gizmos.positionGizmo : rotationGizmoEnabled ? gizmos.rotationGizmo : null
      return { mode: positionGizmoEnabled ? 'move' : 'rotate', node: gizmo?.attachedNode?.name ?? null }
    })

  await clickInList(page, 'Wash 1')
  await expect.poll(attached).toEqual({ mode: 'move', node: `fixture-${wash1.id}` })
  await page.keyboard.press('r')
  await expect.poll(attached).toEqual({ mode: 'rotate', node: `fixture-${wash1.id}` })
  await page.keyboard.press('g')
  await clickInList(page, 'Wash 2', true)
  await expect.poll(attached).toEqual({ mode: 'move', node: 'selection-pivot' })
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await attached()).node).toBeNull()
})

test('aiming: T, then a click on the floor, points the selected light at that spot', async ({ page }) => {
  const [before] = await lightsOf(page, venueId)
  await cameraAtRest(page)
  await clickInList(page, 'Wash 1')
  await page.keyboard.press('t')
  await expect(page.getByText('Click a surface or an artist to aim the selected lights there.')).toBeVisible()
  const spot: Vec3 = [0, 0, 3]
  await clickAt(page, spot)
  await expect(page.getByText('Click a surface or an artist to aim the selected lights there.')).toBeHidden()
  const { aim } = await storeState<{ aim: { anchor: Vec3 } }>(page, 'rig')
  expect(rounded(aim.anchor, 0)).toEqual(spot)
  const [after] = await lightsOf(page, venueId)
  expect([after.values.pan, after.values.tilt]).not.toEqual([before.values.pan, before.values.tilt])
  // the edit left the clustered lights in their container: one that is also on a mesh lights it twice
  const strays = await page.evaluate(() => {
    const { lights, meshes } = (window as unknown as DevWindow).__scene
    return meshes.filter((mesh) => mesh.lightSources.some((light) => !lights.includes(light))).map((mesh) => mesh.name)
  })
  expect(strays).toEqual([])
})

test('aiming at an artist points the light at the spot clicked on them, and past them once they are hidden', async ({ page }) => {
  test.setTimeout(180_000) // loads the demo club twice
  const artist = { id: 'singer', name: 'Singer', position: [0, 0, 3], yaw: 0, height: 1.8 }
  expect((await page.request.patch(`/api/venues/${venueId}`, { data: { artists: [artist] } })).ok()).toBe(true)
  await page.reload()
  await expect(page.getByText('Loading venue…')).toBeHidden()
  await cameraAtRest(page)
  const chest: Vec3 = [0, 1.3, 3]
  const aimedAt = async () => {
    await page.keyboard.press('t')
    await clickAt(page, chest)
    await expect(page.getByText('Click a surface or an artist to aim the selected lights there.')).toBeHidden()
    return (await storeState<{ aim: { anchor: Vec3 } }>(page, 'rig')).aim.anchor
  }
  await clickInList(page, 'Wash 1')
  const onArtist = await aimedAt()
  expect(Math.hypot(...onArtist.map((n, i) => n - chest[i]))).toBeLessThan(0.3) // the near side of the body

  await page.getByRole('tab', { name: /Scene/ }).click()
  await page.getByRole('button', { name: 'Hide Singer' }).click()
  const behind = await aimedAt()
  expect(Math.hypot(...behind.map((n, i) => n - chest[i]))).toBeGreaterThan(1)
})

test('placing: the light chosen in the picker stands where the floor is clicked', async ({ page }) => {
  await page.getByRole('button', { name: '+ Place light' }).click()
  await page
    .getByRole('dialog', { name: 'Choose a fixture' })
    .getByRole('button', { name: /^Place / })
    .click()
  await expect(page.getByText(/^Click a ceiling, truss or floor to place the /)).toBeVisible()
  await cameraAtRest(page)
  await clickAt(page, [1, 0, 2])
  await expect(page.getByRole('tab', { name: /Lights\s*19/ })).toBeVisible()
  const placed = (await lightsOf(page, venueId)).at(-1)!
  expect(placed.mount).toBe('standing')
  expect(rounded(placed.position, 0)).toEqual([1, 0, 2])
  // saved a moment later
  await expect.poll(async () => (await venueOnServer(page, venueId)).fixtures?.length).toBe(19)
})

test('a crowd zone is drawn with two clicks on the floor', async ({ page }) => {
  await page.getByRole('tab', { name: /Scene/ }).click()
  await page.getByRole('button', { name: '+ Zone' }).click()
  await cameraAtRest(page)
  await clickAt(page, [-3, 0, 1])
  await expect(page.getByText('Click the opposite corner of the zone.')).toBeVisible()
  await clickAt(page, [-1, 0, 2.5])
  await expect.poll(async () => (await zones()).length).toBe(2)
  const zone = (await zones()).at(-1)!
  expect(rounded([zone.x0, zone.z0, zone.x1, zone.z1])).toEqual([-3, 1, -1, 2.5])

  async function zones() {
    const { venues } = await storeState<{ venues: { id: string; crowd: { zones: { x0: number; z0: number; x1: number; z1: number }[] } }[] }>(page, 'venues')
    return venues.find((v) => v.id === venueId)!.crowd.zones
  }
})

test('an artist is placed with a click, dragged up onto the stage, deleted and undone', async ({ page }) => {
  test.setTimeout(180_000) // many steps, and each waits for a frame: too many for the usual 90 s on a slow CI computer
  const saved = async () => (await venueOnServer(page, venueId)).artists ?? []
  await page.getByRole('tab', { name: /Scene/ }).click()
  await page.getByRole('button', { name: '+ Place artist' }).click()
  await expect(page.getByText('Click where the artist stands.')).toBeVisible()
  await cameraAtRest(page)
  await clickAt(page, [1, 0, 2])
  await expect.poll(async () => (await saved()).map((a) => rounded(a.position, 0))).toEqual([[1, 0, 2]])
  const [{ id, position, height, yaw }] = await saved()
  const camera = await cameraPosition(page)
  expect(yaw).toBeCloseTo(Math.atan2(camera[0] - position[0], camera[2] - position[2]), 1) // facing the camera
  await expect(page.getByLabel('Height in meters')).toHaveValue(height.toFixed(2))

  const gizmo = () =>
    page.evaluate(() => {
      const { gizmos, positionGizmoEnabled } = (window as unknown as DevWindow).__gizmo
      return (positionGizmoEnabled ? gizmos.positionGizmo : gizmos.rotationGizmo)?.attachedNode?.name ?? null
    })
  await expect.poll(gizmo).toBe(`artist-${id}`)
  await page.keyboard.press('Escape')
  await expect.poll(gizmo).toBeNull()

  // held by the chest, with the feet put on the stage (1 m high) and the camera keeping still
  const chest = await screenPoint(page, [position[0], position[1] + 1.2, position[2]])
  const feet = await screenPoint(page, position)
  const goal = await screenPoint(page, [2, 1, -5])
  await page.mouse.move(chest.x, chest.y)
  await page.mouse.down()
  await page.mouse.move(chest.x + (goal.x - feet.x) / 2, chest.y + (goal.y - feet.y) / 2)
  await page.mouse.move(chest.x + goal.x - feet.x, chest.y + goal.y - feet.y)
  await page.mouse.up()
  await expect.poll(async () => (await saved()).map((a) => rounded(a.position, 0))).toEqual([[2, 1, -5]])
  expect(rounded(await cameraPosition(page))).toEqual(rounded(camera))
  await expect.poll(gizmo).toBe(`artist-${id}`) // a drag selects

  // and they are not lit twice by lights that are also in the clustered container
  const strays = await page.evaluate(() => {
    const { lights, meshes } = (window as unknown as DevWindow).__scene
    return meshes.filter((mesh) => mesh.lightSources.some((light) => !lights.includes(light))).map((mesh) => mesh.name)
  })
  expect(strays).toEqual([])

  await page.keyboard.press('Delete')
  await expect.poll(async () => (await saved()).length).toBe(0)
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await saved()).map((a) => rounded(a.position, 0))).toEqual([[1, 0, 2]])
})

test('hiding a model part takes its meshes out of the picture, and showing it brings them back', async ({ page }) => {
  const enabled = () => page.evaluate(() => (window as unknown as DevWindow).__scene.meshes.filter((m) => m.isEnabled()).length)
  const all = await enabled()
  await page.getByRole('tab', { name: /Scene/ }).click()
  const parts = page.locator('section', { has: page.getByRole('heading', { name: /^Model (parts|tags)/ }) })
  await parts
    .getByRole('button', { name: /^Hide / })
    .first()
    .click()
  await expect.poll(enabled).toBeLessThan(all)
  await expect.poll(async () => (await venueOnServer(page, venueId)).hiddenTags?.length).toBe(1) // saved with the venue
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect.poll(enabled).toBe(all)
  await expect.poll(async () => (await venueOnServer(page, venueId)).hiddenTags?.length).toBe(0)
})

test('a screenshot is the view as a PNG of the size asked for', async ({ page }) => {
  const shot = await page.evaluate(async () => {
    const { blob, width, height } = await (window as unknown as DevWindow).__screenshot(0.5)
    return { type: blob.type, bytes: blob.size, width, height }
  })
  expect(shot.type).toBe('image/png')
  expect(shot.bytes).toBeGreaterThan(10_000)
  expect(shot.width / shot.height).toBeCloseTo(16 / 9, 1)
})

test('the export gives the lists as CSV, and a PDF with both plans, the fixture list and a page for each camera', async ({ page }) => {
  test.setTimeout(300_000) // a picture through each camera, drawn in software
  await cameraAtRest(page)
  const before = rounded(await cameraPosition(page))
  await page.getByRole('button', { name: 'Export…' }).click()
  const csv = async (name: string) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()])
    return (await readFile(await download.path(), 'utf8')).trim().split('\r\n')
  }
  const lights = await csv('Fixtures (CSV)')
  expect(lights).toHaveLength(1 + 18)
  expect(lights[1]).toBe('1,Wash 1,Chauvet Professional Rogue R1 Wash,21-channel,,,,5.86,-5,-5,161,5.9')
  expect((await csv('Cameras (CSV)'))[3]).toContain('3,From the stage,,,,,,,1.8,Stage,0,2.8,-6.6')

  await page.getByRole('button', { name: 'Save PDF' }).click()
  await expect(page.getByRole('button', { name: 'Save PDF' })).toBeEnabled({ timeout: 240_000 })
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
  const widths = [...pdf.matchAll(/\/MediaBox ?\[0 0 (\d+)/g)].map((m) => Number(m[1]))
  expect(widths.sort()).toEqual([1191, 1191, 841, 841, 841, 841, 841]) // points: A3 and A4, both landscape
  // each camera's page has the plan with all cameras, and only its own in blue
  const sheets = page.locator('.print-pages .camera')
  const count = await sheets.count()
  for (let i = 0; i < count; i++) {
    await expect(sheets.nth(i).locator('circle')).toHaveCount(count)
    await expect(sheets.nth(i).locator('circle[fill="#1d4ed8"] + text')).toHaveText(String(i + 1))
  }

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Export' })).toBeHidden()
  expect(rounded(await cameraPosition(page))).toEqual(before) // the view is back where it was
})

test('the rider wizard looks down on the plan, takes venue points from clicks, and previews the lights it would add', async ({ page }) => {
  test.setTimeout(180_000) // many steps, each drawn in software
  // A rider with a plan but no PDF: the wizard cannot show the plan picture, which it says, and the rest works.
  const rider = {
    version: 1,
    source: 'test.pdf',
    readAt: '2026-01-01',
    patch: {
      rows: ['#1', '#2'].map((fixId, i) => ({ fixId, universe: 1, address: 1 + i * 10, name: `Wash ${i + 1}`, modeRaw: 'Dim', mode: 'Dim', truss: 'LX1' })),
    },
    lamps: [
      { lampId: '#1', fixId: '#1', planPx: [100, 100] },
      { lampId: '#2', fixId: '#2', planPx: [300, 100] },
    ],
    plan: { page: 2, image: { width: 1000, height: 800 }, trusses: {} },
    issues: [],
  }
  expect((await page.request.put(`/api/venues/${venueId}/rider`, { data: rider })).ok()).toBe(true)
  await page.getByRole('button', { name: 'More ways to add lights' }).click()
  await page.getByRole('button', { name: 'Import tech rider…' }).click()
  const wizard = page.getByRole('dialog', { name: 'Import tech rider' })
  const steps = wizard.getByRole('navigation')
  await steps.getByRole('button', { name: /Place the plan/ }).click()

  // Looking straight down, with the room cut away above the floor.
  await expect.poll(() => page.evaluate(() => (window as unknown as DevWindow).__scene.activeCamera.rotation.x)).toBeGreaterThan(1.5)
  await cameraAtRest(page)
  expect(await page.evaluate(() => (window as unknown as DevWindow).__scene.clipPlane !== null)).toBe(true)

  // The two points on the plan are set here (the plan picture is not there to click); the venue points are clicked.
  await setStoreState(page, 'rider', { planPoints: [rider.lamps[0].planPx, rider.lamps[1].planPx] })
  // near the middle of the venue, which the plan view puts in the part of the view the wizard leaves free
  const venuePoints: Vec3[] = [
    [-1, 0, 1],
    [1, 0, 1],
  ]
  for (const [i, point] of venuePoints.entries()) {
    await wizard.getByRole('button', { name: 'Pick in venue' }).nth(i).click()
    await clickAt(page, point)
    await expect.poll(async () => (await storeState<{ worldPoints: ([number, number] | null)[] }>(page, 'rider')).worldPoints[i]).not.toBeNull()
  }
  const { worldPoints } = await storeState<{ worldPoints: [number, number][] }>(page, 'rider')
  expect(worldPoints.map((p) => rounded(p, 0))).toEqual([
    [-1, 1],
    [1, 1],
  ])

  // In the review the camera is back, and a sphere marks each light; a click on one selects it.
  await steps.getByRole('button', { name: /Review/ }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as DevWindow).__scene.activeCamera.rotation.x)).toBeLessThan(1.5)
  await cameraAtRest(page)
  const markers = () =>
    page.evaluate(() =>
      (window as unknown as DevWindow).__scene.meshes
        .filter((m) => m.name === 'rider-marker')
        .map((m) => ({ x: Math.round(m.position.x), z: Math.round(m.position.z), selected: m.scaling.x > 1 })),
    )
  await expect.poll(markers).toEqual([
    { x: -1, z: 1, selected: false },
    { x: 1, z: 1, selected: false },
  ])
  // the wizard's selection shows on the markers
  await setStoreState(page, 'rider', { selectedKeys: ['#2'] })
  await expect.poll(async () => (await markers()).map((m) => m.selected)).toEqual([false, true])
  // and a click on a marker selects its light; the wizard panel covers the markers from this camera, so it steps aside
  const first = await page.evaluate(() => {
    const marker = (window as unknown as DevWindow).__scene.meshes.find((m) => m.name === 'rider-marker')!
    return [marker.position.x, marker.position.y, marker.position.z] as Vec3
  })
  const stepAside = (hidden: boolean) =>
    page.evaluate((h) => (document.querySelector<HTMLElement>('aside[aria-label="Import tech rider"]')!.style.visibility = h ? 'hidden' : ''), hidden)
  await stepAside(true)
  await clickAt(page, first)
  await stepAside(false)
  await expect.poll(async () => (await markers()).map((m) => m.selected)).toEqual([true, false])

  await wizard.getByRole('button', { name: 'Close' }).click()
  await expect.poll(async () => (await markers()).length).toBe(0)
  // the plan picture was asked for and is not there; that is the one error this test expects
  errors = errors.filter((e) => !e.includes('/rider/plan.png'))
})
