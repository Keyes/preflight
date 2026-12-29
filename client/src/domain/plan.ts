import { lensFov, SHOT_ASPECT } from './camera'

/**
 * The maths of a drawn plan: how the venue seen from above lies on the paper, the outlines of its walls, the shading of
 * what is lower, where a camera's picture reaches, and where a label finds room. Paper is in millimeters, the venue in
 * meters (x to the right and z up the page, until the plan is turned).
 */

/** A rectangle of the venue as seen from above, meters. */
export interface PlanArea {
  x0: number
  z0: number
  x1: number
  z1: number
}

/** The venue's floor plan, as the view draws it. */
export interface FloorPlan {
  area: PlanArea
  /** the height of the floor in the model */
  floorY: number
  /** a picture of `area`, its first row at z0: what stands on the floor, the higher the darker */
  picture: string
  /** outlines as an SVG path in venue meters (x, z): the walls, and what lights hang from */
  walls: string
  trusses: string
}

type Point = [x: number, y: number]

/** How the venue lies on a sheet of paper. */
export interface Sheet {
  width: number
  height: number
  /** the plan is drawn 1:scale */
  scale: number
  /** the direction that is up on the page, radians from +z towards +x */
  yaw: number
  toPage: (x: number, z: number) => Point
  /** the same as an SVG transform, for what is drawn in venue meters */
  transform: string
}

const SCALES = [10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000]

/** Fits an area on a sheet at the largest usual scale that has room for it, after `turns` quarter turns. */
export function fitSheet(area: PlanArea, turns: number, width: number, height: number): Sheet {
  const size: Point = [area.x1 - area.x0, area.z1 - area.z0]
  if (turns % 2) size.reverse()
  const needed = Math.max(size[0] / width, size[1] / height) * 1000
  const scale = SCALES.find((s) => s >= needed) ?? Math.ceil(needed / 1000) * 1000
  const yaw = (turns * Math.PI) / 2
  const c = (Math.round(Math.cos(yaw)) * 1000) / scale
  const s = (Math.round(Math.sin(yaw)) * 1000) / scale
  const mx = (area.x0 + area.x1) / 2
  const mz = (area.z0 + area.z1) / 2
  const left = width / 2 - c * mx + s * mz
  const top = height / 2 + s * mx + c * mz
  return {
    width,
    height,
    scale,
    yaw,
    toPage: (x, z) => [left + c * x - s * z, top - s * x - c * z],
    transform: `matrix(${c} ${-s} ${-s} ${-c} ${left} ${top})`,
  }
}

/** The quarter turns that put the side of the venue where most of the lights are at the top of the page: usually the stage. */
export function turnsForLights(area: PlanArea, lights: readonly (readonly [x: number, y: number, z: number])[]): number {
  if (!lights.length) return 0
  const mean = (axis: 0 | 2) => lights.reduce((sum, at) => sum + at[axis], 0) / lights.length
  const x = (mean(0) - (area.x0 + area.x1) / 2) / (area.x1 - area.x0)
  const z = (mean(2) - (area.z0 + area.z1) / 2) / (area.z1 - area.z0)
  if (Math.abs(x) > Math.abs(z)) return x > 0 ? 1 : 3
  return z < 0 ? 2 : 0
}

/**
 * The outline of a mesh where the horizontal plane at height `y` cuts it, added to `lines` as pieces of an SVG path in
 * meters (x, z), to the centimeter; a set, because a wall's two sides often have the same line. `positions` are local
 * x, y, z per vertex, `world` the mesh's world matrix (16 numbers, translation in 12-14).
 */
export function addSection(lines: Set<string>, positions: ArrayLike<number>, triangles: ArrayLike<number>, world: ArrayLike<number>, y: number) {
  const m = world
  const at = (i: number, row: number) => m[row] * positions[3 * i] + m[4 + row] * positions[3 * i + 1] + m[8 + row] * positions[3 * i + 2] + m[12 + row]
  for (let t = 0; t + 2 < triangles.length; t += 3) {
    const corners = [triangles[t], triangles[t + 1], triangles[t + 2]]
    const over = corners.map((i) => at(i, 1) - y)
    const ends: string[] = []
    for (let k = 0; k < 3; k++) {
      const n = (k + 1) % 3
      if (over[k] >= 0 === over[n] >= 0) continue
      const f = over[k] / (over[k] - over[n])
      const between = (row: number) => at(corners[k], row) + (at(corners[n], row) - at(corners[k], row)) * f
      ends.push(`${Math.round(between(0) * 100) / 100 || 0} ${Math.round(between(2) * 100) / 100 || 0}`) // || 0: no -0
    }
    if (ends.length === 2 && ends[0] !== ends[1]) lines.add(`M${ends.sort().join('L')}`)
  }
}

/** The height most of the plan is at, to the centimeter: the floor. `heights` has NaN where there is nothing. */
export function floorLevel(heights: Float32Array): number {
  const counts = new Map<number, number>()
  let floor = 0
  let most = 0
  for (const h of heights) {
    if (Number.isNaN(h)) continue
    const cm = Math.round(h * 100)
    const count = (counts.get(cm) ?? 0) + 1
    counts.set(cm, count)
    if (count > most) [most, floor] = [count, cm]
  }
  return floor / 100
}

/** A step this high gets a line, meters. */
const STEP = 0.04
/** What is this high over the floor, or higher, is as dark as it gets, meters. */
const DARKEST_AT = 1.5

/** Shades heights for paper, as RGBA: the floor stays white, what is higher is gray, and a step between two heights is a line. */
export function shadeHeights(heights: Float32Array, width: number, floorY: number): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(heights.length * 4)
  const differ = (a: number, b: number) => (Number.isNaN(a) ? !Number.isNaN(b) : Number.isNaN(b) || Math.abs(a - b) > STEP)
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i]
    const right = (i + 1) % width ? heights[i + 1] : h
    const next = i + width < heights.length ? heights[i + width] : h
    const over = Math.min(1, Math.abs(h - floorY) / DARKEST_AT)
    const gray = differ(h, right) || differ(h, next) ? 140 : Number.isNaN(h) || over < 0.02 ? 255 : 244 - 36 * over
    pixels.set([gray, gray, gray, 255], i * 4)
  }
  return pixels
}

/**
 * The directions a camera's 16:9 picture reaches to the left and right as seen from above, radians from +z towards +x: those
 * of its corners. Null when it looks so far down or up that it sees all around the point below or above it.
 */
export function viewWedge([pitch, yaw, roll]: readonly [number, number, number], focalLength: number): [from: number, to: number] | null {
  const halfHigh = Math.tan(lensFov(focalLength) / 2)
  let from = 0
  let to = 0
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const [px, py] = [sx * halfHigh * SHOT_ASPECT, sy * halfHigh]
      const x = px * Math.cos(roll) - py * Math.sin(roll)
      const y = px * Math.sin(roll) + py * Math.cos(roll)
      const forward = Math.cos(pitch) + y * Math.sin(pitch) // the part of the corner's direction that goes ahead
      if (forward <= 0) return null
      from = Math.min(from, Math.atan2(x, forward))
      to = Math.max(to, Math.atan2(x, forward))
    }
  return [yaw + from, yaw + to]
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Something on the plan that needs a label: its middle, how far it reaches from there across and down the page, and the label's size, mm. */
export interface Labelled {
  at: Point
  reach: Point
  label: [width: number, height: number]
  /** a direction on the page the label should stay out of (where the light points), if there is one */
  avoid?: Point
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * Finds each label a place beside its item, clear of every item and of the labels before it: above, below, left or right,
 * on the side away from `avoid` first, and farther out when those are taken. A label with no free place goes to its first
 * choice. Returns the middle of each label.
 */
export function placeLabels(items: readonly Labelled[]): Point[] {
  const taken: Box[] = items.map(({ at, reach }) => ({ x: at[0] - reach[0], y: at[1] - reach[1], width: 2 * reach[0], height: 2 * reach[1] }))
  return items.map(({ at, reach, label: [width, height], avoid }) => {
    const sides: Point[] = [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0],
    ]
    if (avoid) sides.sort((a, b) => a[0] * avoid[0] + a[1] * avoid[1] - (b[0] * avoid[0] + b[1] * avoid[1]))
    const places = [0, 1, 2].flatMap((row) =>
      sides.map(([dx, dy]): Box => {
        const x = at[0] + dx * (reach[0] + width * (row + 0.5) + 0.3)
        const y = at[1] + dy * (reach[1] + height * (row + 0.5) + 0.3)
        return { x: x - width / 2, y: y - height / 2, width, height }
      }),
    )
    const box = places.find((place) => !taken.some((other) => overlap(place, other))) ?? places[0]
    taken.push(box)
    return [box.x + width / 2, box.y + height / 2]
  })
}
