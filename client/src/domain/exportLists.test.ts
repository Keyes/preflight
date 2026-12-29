import type { CameraView, Fixture } from '@preflight/shared'
import { expect, test } from 'vitest'
import { cameraRows, cameraTable, lightRows, lightTable, toCsv, totalOf, totalsBy } from './exportLists'
import { GENERIC_MOVING_HEAD, type FixtureProfile } from './profiles'

const profiles: Record<string, FixtureProfile> = {
  'acme/wash': { ...GENERIC_MOVING_HEAD, id: 'acme/wash', manufacturer: 'Acme', name: 'Wash', powerW: 300, weightKg: 12.5 },
  'acme/par': { ...GENERIC_MOVING_HEAD, id: 'acme/par', manufacturer: 'Acme', name: 'Par' },
}
const profileFor = (id: string) => profiles[id] ?? GENERIC_MOVING_HEAD
const light = (over: Partial<Fixture>): Fixture => ({
  id: 'a',
  name: 'Wash',
  profileId: 'acme/wash',
  position: [1, 5, 2],
  mount: 'hanging',
  yaw: 0,
  values: {},
  ...over,
})
const patch = { fixId: '#2', universe: 1, address: 101, truss: 'LX1' }

test("a light keeps its rider number, and the others are numbered around it in the list's order", () => {
  const rows = lightRows([light({}), light({ patch }), light({}), light({ patch: { ...patch, lampId: '#7.1' } })], profileFor, 0.5)
  expect(rows.map((r) => r.number)).toEqual(['1', '#2', '3', '#7.1'])
  expect(rows[0].height).toBe(4.5) // over the floor, not the model's zero
})

test('a light whose fixture is not in the catalog is listed under its id, without data that is not its own', () => {
  const [row] = lightRows([light({ profileId: 'gone/lamp' })], profileFor, 0)
  expect(row.type).toBe('gone/lamp')
  expect(row.powerW).toBeUndefined()
})

test('totals say how many lights have no value instead of counting them as zero', () => {
  const rows = lightRows([light({ patch }), light({ patch }), light({ profileId: 'acme/par' })], profileFor, 0)
  expect(totalOf('All', rows)).toEqual({ name: 'All', count: 3, powerW: 600, weightKg: 25, noPower: 1, noWeight: 1 })
  expect(totalsBy(rows, 'type').map((t) => [t.name, t.count])).toEqual([
    ['Acme Wash', 2],
    ['Acme Par', 1],
  ])
  expect(totalsBy(rows, 'truss').map((t) => [t.name, t.count])).toEqual([['LX1', 2]]) // the light on no truss is in none
})

const view: CameraView = {
  id: 'c',
  name: 'Balcony',
  position: [0, 4, 1],
  rotation: [0.1, 0, 0],
  focalLength: 50,
  focus: 100,
  info: { body: 'Example Cam', notes: 'Power; from "left"\nBring tape' },
}

test('a camera row has its height over what is below, its angles and what is sharp', () => {
  const [row] = cameraRows([view], () => ({ y: 3, part: 'Balcony floor', ceiling: null }), 24)
  expect(row).toMatchObject({ number: 1, height: 1, above: 'Balcony floor', focalLength: 50 })
  expect(row.tilt).toBeCloseTo(-5.73, 1) // pitched down
  expect(row.wide).toBeCloseTo(39.6, 1)
  expect(cameraTable([row])[1].at(-1)).toBe('infinity')
  // a view from before cameras had a lens, over nothing
  expect(cameraRows([{ ...view, focalLength: undefined, focus: undefined }], () => null, 24)[0]).toMatchObject({
    focalLength: 24,
    height: undefined,
    sharp: undefined,
  })
})

test('every row of a table has as many cells as its header', () => {
  const lights = lightTable(lightRows([light({ patch })], profileFor, 0))
  const cameras = cameraTable(cameraRows([view], () => null, 24))
  for (const [header, row] of [lights, cameras]) expect(row.length).toBe(header.length)
})

test('CSV quotes what needs it, and follows the decimal sign', () => {
  const table = [
    ['Name', 'Note', 'm'],
    ['A;B', 'say "hi"\nnow', 1.5],
    [undefined, 'x,y', -2],
  ]
  expect(toCsv(table, false)).toBe('\uFEFFName,Note,m\r\n"A;B","say ""hi""\nnow",1.5\r\n,"x,y",-2\r\n')
  expect(toCsv(table, true)).toContain('"A;B";"say ""hi""\nnow";1,5')
})

test('a name that looks like a formula stays text in a spreadsheet', () => {
  expect(toCsv([['=HYPERLINK("http://example.com")', '-5', -5]], false)).toBe('\uFEFF"\'=HYPERLINK(""http://example.com"")",\'-5,-5\r\n')
})
