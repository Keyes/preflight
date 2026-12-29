import { expect, test } from 'vitest'
import { addSection, fitSheet, floorLevel, placeLabels, shadeHeights, turnsForLights, viewWedge } from './plan'

const near = (a: readonly number[], b: readonly number[]) => a.forEach((n, i) => expect(n).toBeCloseTo(b[i], 5))
const area = { x0: -10, z0: -8, x1: 10, z1: 10 } // 20 m wide, 18 m deep, its middle at (0, 1)

test('a plan is drawn at the largest usual scale that fits, with +z up and +x to the right', () => {
  const sheet = fitSheet(area, 0, 300, 276)
  expect(sheet.scale).toBe(75) // 20 m on 300 mm needs 1:66.7
  near(sheet.toPage(0, 1), [150, 138]) // the middle of the venue in the middle of the sheet
  near(sheet.toPage(3, 1), [190, 138])
  near(sheet.toPage(0, 4), [150, 98])
})

test('a quarter turn puts +x at the top, and the transform says the same as toPage', () => {
  for (const turns of [0, 1, 2, 3]) {
    const sheet = fitSheet(area, turns, 300, 276)
    const [a, b, c, d, e, f] = sheet.transform.match(/-?[\d.]+(e-\d+)?/g)!.map(Number)
    near(sheet.toPage(3, 4), [a * 3 + c * 4 + e, b * 3 + d * 4 + f])
  }
  const [x, y] = fitSheet(area, 1, 300, 276).toPage(3, 1)
  near([x, y], [150, 98])
})

test('the side with most of the lights goes to the top of the page', () => {
  const lights = (...at: [number, number][]) => at.map(([x, z]) => [x, 5, z] as const)
  for (const [turns, at] of [
    [2, lights([-3, -7], [3, -6])],
    [0, lights([0, 8])],
    [1, lights([9, 1])],
    [3, lights([-9, 1])],
  ] as const) {
    expect(turnsForLights(area, at)).toBe(turns)
    const { toPage } = fitSheet(area, turns, 300, 276)
    expect(toPage(at[0][0], at[0][2])[1]).toBeLessThan(138) // in the upper half
  }
  expect(turnsForLights(area, [])).toBe(0)
})

test('a venue larger than any usual scale still fits', () => {
  expect(fitSheet({ x0: 0, z0: 0, x1: 900, z1: 10 }, 0, 300, 276).scale).toBe(3000)
})

test('a wall is cut into its outline, where it stands in the world, and a triangle above or below the cut gives nothing', () => {
  // a wall 2 m wide and 3 m high as two triangles, moved by 5 m along x
  const wall = [0, 0, 0, 2, 0, 0, 2, 3, 0, 0, 3, 0]
  const moved = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1]
  const lines = new Set<string>()
  addSection(lines, wall, [0, 1, 2, 0, 2, 3], moved, 1.5)
  expect([...lines].sort()).toEqual(['M5 0L6 0', 'M6 0L7 0'])
  addSection(lines, wall, [0, 2, 1], moved, 1.5) // the wall's back: the same line again
  addSection(lines, wall, [0, 1, 2], moved, 4)
  expect(lines.size).toBe(2)
})

test('the floor is the height most of the plan is at', () => {
  expect(floorLevel(new Float32Array([1, 1, 0.101, 0.1, 0.099, NaN, NaN, NaN, NaN]))).toBe(0.1)
  expect(floorLevel(new Float32Array([NaN]))).toBe(0)
})

test('on paper the floor is white, a stage is gray, and its edge is a darker line', () => {
  const pixels = shadeHeights(new Float32Array([0, 0, 1, 1]), 4, 0)
  const [floor, edge, stage] = [pixels[0], pixels[4], pixels[8]]
  expect(floor).toBe(255)
  expect(edge).toBeLessThan(stage)
  expect(stage).toBeLessThan(255)
})

test('a level camera reaches as far to each side as its lens, and turned on its side as far as the picture is high', () => {
  const half = Math.atan(0.5) // 36 mm of sensor at 36 mm
  near(viewWedge([0, 1, 0], 36)!, [1 - half, 1 + half])
  const high = Math.atan(0.5 / (16 / 9))
  near(viewWedge([0, 1, Math.PI / 2], 36)!, [1 - high, 1 + high])
})

test('a camera that looks straight down has no direction on the plan', () => {
  expect(viewWedge([Math.PI / 2, 0, 0], 36)).toBeNull()
})

test('labels of a tight row of lights do not cover each other or a light', () => {
  const items = Array.from({ length: 8 }, (_, i) => ({
    at: [i * 3.6, 0] as [number, number],
    reach: [1.7, 1.7] as [number, number],
    label: [5, 4] as [number, number],
  }))
  const boxes = placeLabels(items).map(([x, y]) => ({ x, y, w: 5, h: 4 }))
  const all = [...boxes, ...items.map(({ at }) => ({ x: at[0], y: at[1], w: 3.4, h: 3.4 }))]
  for (const [i, a] of all.entries())
    for (const b of all.slice(i + 1)) expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 1e-9 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 1e-9).toBe(true)
})

test('a label goes on the side the light does not point to', () => {
  const [[, y]] = placeLabels([{ at: [0, 0], reach: [2, 2], label: [5, 4], avoid: [0, -1] }])
  expect(y).toBeGreaterThan(0) // the light points up the page, so the label is below
})
