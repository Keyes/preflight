import type { CameraView } from '@preflight/shared'

/**
 * The maths of a saved camera: its lens (what it shows and what is sharp), its height over what is below it, its rotation
 * about the lens, and whether it is still where it was saved. The lens is that of a full-frame camera filming 16:9: the
 * picture is 36 mm wide on the sensor, whatever the shape of the window.
 */

/** The shape of the picture a saved camera shows, and of every screenshot. */
export const SHOT_ASPECT = 16 / 9

/** The picture on the sensor, mm. */
const SENSOR_WIDTH = 36
const HALF_HEIGHT = SENSOR_WIDTH / SHOT_ASPECT / 2

/** Focal lengths the zoom slider covers, mm: from an action camera to a long telephoto. */
export const LENS_MIN = 6
export const LENS_MAX = 200

/** Distances the focus slider covers, meters. */
export const FOCUS_MIN = 0.3
export const FOCUS_MAX = 50

/** Every camera films at this f-number. */
export const APERTURE = 2.8

/** A point blurred to less than this on the sensor still looks sharp, mm (the usual value for full frame). */
const SHARP_BLUR = 0.03

/** The vertical field of view of the 16:9 picture, radians. */
export const lensFov = (focalLength: number) => 2 * Math.atan(HALF_HEIGHT / focalLength)

/** What the 16:9 picture shows, degrees. */
export function lensAngles(focalLength: number): { wide: number; high: number } {
  const high = lensFov(focalLength)
  return { wide: (2 * Math.atan(Math.tan(high / 2) * SHOT_ASPECT) * 180) / Math.PI, high: (high * 180) / Math.PI }
}

/** The focal length whose 16:9 picture has this vertical field of view, mm. */
export const fovLens = (fov: number) => HALF_HEIGHT / Math.tan(fov / 2)

/** The nearest and the farthest distance that look sharp, meters; the far end is Infinity from the hyperfocal distance on. */
export function sharpRange(focalLength: number, focus: number): [near: number, far: number] {
  const hyperfocal = focalLength ** 2 / (APERTURE * SHARP_BLUR) / 1000
  return [(hyperfocal * focus) / (hyperfocal + focus), focus < hyperfocal ? (hyperfocal * focus) / (hyperfocal - focus) : Infinity]
}

/** The size on a picture `width` pixels wide of a point blurred to 1 mm on the sensor. */
export const pixelsPerSensorMm = (width: number) => width / SENSOR_WIDTH

/** What a saved camera is set to, all but its name and info. Its focal length is known even where an older view has none saved. */
export type CameraSetup = Omit<CameraView, 'id' | 'name' | 'info' | 'focalLength'> & { focalLength: number }

/** What is straight below a camera, and above it. */
export interface Ground {
  /** the height of the surface below, meters */
  y: number
  /** the part of the model it belongs to, when the model has named parts */
  part: string | null
  /** the height of the surface above, or null under the open sky */
  ceiling: number | null
}

/** The camera keeps this far from the surfaces below and above it, meters. */
const CLEARANCE = 0.05
/** How far up the slider goes where there is no ceiling, meters. */
const OPEN_SKY = 10

/** The heights over the ground the camera can be put at without passing through a surface, meters. */
export function heightRange(ground: Ground): [min: number, max: number] {
  return [CLEARANCE, Math.max(CLEARANCE, (ground.ceiling ?? ground.y + OPEN_SKY) - ground.y - CLEARANCE)]
}

/** The camera's turn about its lens in degrees, clockwise as seen from behind it (Babylon's roll turns the other way). */
export const rollDegrees = (rotation: CameraSetup['rotation']) => (-rotation[2] * 180) / Math.PI || 0 // || 0: no -0

export function withRoll([pitch, yaw]: CameraSetup['rotation'], degrees: number): CameraSetup['rotation'] {
  return [pitch, yaw, (-degrees * Math.PI) / 180 || 0]
}

/** Closer than this to level, a slider moving towards level goes there. */
const LEVEL_SNAP = 2

/** Where the rotation slider puts the camera: level is easy to hit, and moving away from it is not held back. */
export const snapToLevel = (degrees: number, from: number) => (Math.abs(degrees) <= LEVEL_SNAP && Math.abs(degrees) < Math.abs(from) ? 0 : degrees)

/** The camera is not (or no longer) as it was saved: moved, turned, or its lens changed. */
export function differs(saved: CameraView, now: CameraSetup): boolean {
  const apart = (a: number, b: number) => Math.abs(a - b) > 1e-3
  // angles a full turn apart are the same
  const turned = (a: number, b: number) => apart(Math.atan2(Math.sin(a - b), Math.cos(a - b)), 0)
  return (
    saved.position.some((v, i) => apart(v, now.position[i])) ||
    saved.rotation.some((v, i) => turned(v, now.rotation[i])) ||
    (saved.focalLength !== undefined && apart(saved.focalLength, now.focalLength)) ||
    apart(saved.focus ?? 0, now.focus ?? 0)
  )
}

/** A slider's place (0..1) for a value whose steps grow with it, such as a distance, and back. */
export const toLogScale = (value: number, min: number, max: number) => Math.min(1, Math.max(0, Math.log(value / min) / Math.log(max / min)))
export const fromLogScale = (place: number, min: number, max: number) => min * (max / min) ** place

/** The unit a length reads best in: cm below a meter. */
export const lengthUnit = (meters: number): 'cm' | 'm' => (meters < 0.995 ? 'cm' : 'm')

export const formatLength = (meters: number) => (lengthUnit(meters) === 'cm' ? `${Math.round(meters * 100)} cm` : `${meters.toFixed(2)} m`)

/** A length as typed, in `unit` unless it names its own ("2.5", "2,5 m", "20cm"); NaN when it is not a length. */
export function parseLength(text: string, unit: 'cm' | 'm'): number {
  const [, number, own] = /^\s*(\d*[.,]?\d+|\d+[.,])\s*(cm|m)?\s*$/i.exec(text) ?? []
  if (number === undefined) return NaN
  const meters = Number(number.replace(',', '.')) / ((own?.toLowerCase() ?? unit) === 'cm' ? 100 : 1)
  return unit === 'cm' ? meters * 100 : meters
}
