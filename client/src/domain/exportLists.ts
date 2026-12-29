import type { CameraView, Fixture } from '@preflight/shared'
import { lensAngles, rollDegrees, sharpRange, type Ground } from './camera'
import type { ModelSpec } from './fixtureBody'
import type { FixtureProfile } from './profiles'

/** The lists of an export: every light and every camera as one row, what the lights add up to, and both as CSV. */

type Point = [number, number, number]

export interface LightRow {
  id: string
  /** the rider's number, or a running number for a light that has none */
  number: string
  name: string
  type: string
  mode?: string
  universe?: number
  address?: number
  truss?: string
  position: Point
  /** over the floor, meters */
  height: number
  /** the direction of its width as seen from above, along the model's x and z */
  across: [number, number]
  powerW?: number
  weightKg?: number
  body: ModelSpec
}

/** The direction of a light's own x axis, seen from above. */
function acrossOf({ rotation, yaw }: Fixture): [number, number] {
  if (!rotation) return [Math.cos(yaw), -Math.sin(yaw)]
  const [x, y, z, w] = rotation
  return [1 - 2 * (y * y + z * z), 2 * (x * z - y * w)]
}

/** The lights in the order of the app's list. `floorY` is the height of the floor in the model. */
export function lightRows(fixtures: readonly Fixture[], profileFor: (id: string) => FixtureProfile, floorY: number): LightRow[] {
  const taken = new Set(fixtures.flatMap(({ patch }) => (patch ? [(patch.lampId ?? patch.fixId).replace(/^#/, '')] : [])))
  let next = 0
  const running = () => {
    do next++
    while (taken.has(String(next)))
    return String(next)
  }
  return fixtures.map((f) => {
    const profile = profileFor(f.profileId)
    // a light whose fixture is not in the catalog gets the generic profile, whose data is not its own
    const type = profile.id === f.profileId ? `${profile.manufacturer} ${profile.name}` : f.profileId
    return {
      id: f.id,
      number: f.patch?.lampId ?? f.patch?.fixId ?? running(),
      name: f.name,
      type,
      mode: f.mode,
      universe: f.patch?.universe,
      address: f.patch?.address,
      truss: f.patch?.truss,
      position: f.position,
      height: f.position[1] - floorY,
      across: acrossOf(f),
      powerW: profile.powerW,
      weightKg: profile.weightKg,
      body: profile.model,
    }
  })
}

export interface Total {
  name: string
  count: number
  powerW: number
  weightKg: number
  /** how many of the lights have no power or no weight in the catalog, so the sums leave them out */
  noPower: number
  noWeight: number
}

export function totalOf(name: string, rows: readonly LightRow[]): Total {
  const sum = (key: 'powerW' | 'weightKg') => rows.reduce((total, row) => total + (row[key] ?? 0), 0)
  const missing = (key: 'powerW' | 'weightKg') => rows.filter((row) => row[key] === undefined).length
  return { name, count: rows.length, powerW: sum('powerW'), weightKg: sum('weightKg'), noPower: missing('powerW'), noWeight: missing('weightKg') }
}

/** One total for each value of `key` that a light has, in the order they first appear. */
export function totalsBy(rows: readonly LightRow[], key: 'type' | 'truss'): Total[] {
  const names = new Set(rows.flatMap((row) => row[key] ?? []))
  return [...names].map((name) =>
    totalOf(
      name,
      rows.filter((row) => row[key] === name),
    ),
  )
}

export interface CameraRow {
  view: CameraView
  /** its place in the app's list, which is also its number key */
  number: number
  /** over what is straight below it, meters, and what that is; absent over nothing */
  height?: number
  above?: string
  focalLength: number
  /** what the 16:9 picture shows, degrees */
  wide: number
  high: number
  /** degrees: up is positive */
  tilt: number
  /** degrees, clockwise as seen from behind the camera */
  roll: number
  /** what is sharp, meters; absent when everything is */
  sharp?: [near: number, far: number]
}

/** The saved cameras. `freeLens` is the focal length of a view saved without one, mm. */
export function cameraRows(views: readonly CameraView[], groundAt: (point: Point) => Ground | null, freeLens: number): CameraRow[] {
  return views.map((view, i) => {
    const ground = groundAt(view.position)
    const focalLength = view.focalLength ?? freeLens
    return {
      view,
      number: i + 1,
      height: ground ? view.position[1] - ground.y : undefined,
      above: ground?.part ?? undefined,
      focalLength,
      ...lensAngles(focalLength),
      tilt: (-view.rotation[0] * 180) / Math.PI || 0, // || 0: no -0
      roll: rollDegrees(view.rotation),
      sharp: view.focus ? sharpRange(focalLength, view.focus) : undefined,
    }
  })
}

type Cell = string | number | undefined

const rounded = (value: number | undefined, places: number) => (value === undefined || !Number.isFinite(value) ? undefined : Number(value.toFixed(places)))

export function lightTable(rows: readonly LightRow[]): Cell[][] {
  return [
    ['Number', 'Name', 'Fixture', 'Mode', 'Universe', 'Address', 'Truss', 'Height above floor (m)', 'Model X (m)', 'Model Z (m)', 'Power (W)', 'Weight (kg)'],
    ...rows.map((r) => [
      r.number,
      r.name,
      r.type,
      r.mode,
      r.universe,
      r.address,
      r.truss,
      rounded(r.height, 2),
      rounded(r.position[0], 2),
      rounded(r.position[2], 2),
      r.powerW,
      r.weightKg,
    ]),
  ]
}

export function cameraTable(rows: readonly CameraRow[]): Cell[][] {
  return [
    [
      ...['Number', 'Name', 'Camera', 'Lens', 'Support', 'Operator', 'Settings', 'Notes'],
      ...['Height (m)', 'Height above', 'Model X (m)', 'Model Y (m)', 'Model Z (m)', 'Tilt (degrees)', 'Roll (degrees)'],
      ...['Focal length, full frame (mm)', 'Angle wide (degrees)', 'Angle high (degrees)', 'Focus (m)', 'Sharp from, f/2.8 (m)', 'Sharp to, f/2.8 (m)'],
    ],
    ...rows.map((r) => [
      ...[r.number, r.view.name, r.view.info?.body, r.view.info?.lens, r.view.info?.support, r.view.info?.operator, r.view.info?.settings, r.view.info?.notes],
      ...[rounded(r.height, 2), r.above, ...r.view.position.map((n) => rounded(n, 2)), rounded(r.tilt, 1), rounded(r.roll, 1)],
      ...[rounded(r.focalLength, 1), rounded(r.wide, 1), rounded(r.high, 1), rounded(r.view.focus, 2)],
      ...[rounded(r.sharp?.[0], 2), r.sharp && !Number.isFinite(r.sharp[1]) ? 'infinity' : rounded(r.sharp?.[1], 2)],
    ]),
  ]
}

/**
 * A table as CSV. Where a comma is the decimal sign, spreadsheets expect a semicolon between the values. The mark at the
 * start tells Excel that the text is UTF-8.
 */
export function toCsv(table: readonly Cell[][], decimalComma: boolean): string {
  const write = (cell: Cell) => {
    if (typeof cell === 'number') return decimalComma ? String(cell).replace('.', ',') : String(cell)
    // a name can come from someone else's rider: one that starts like a formula must not run as one in a spreadsheet
    const text = (cell ?? '').replace(/^[=+\-@\t\r]/, "'$&")
    return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
  }
  return `\uFEFF${table.map((row) => row.map(write).join(decimalComma ? ';' : ',')).join('\r\n')}\r\n`
}
