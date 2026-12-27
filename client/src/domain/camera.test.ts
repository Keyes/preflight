import { expect, test } from 'vitest'
import {
  differs,
  formatLength,
  fovLens,
  fromLogScale,
  heightRange,
  lensFov,
  parseLength,
  rollDegrees,
  sharpRange,
  snapToLevel,
  toLogScale,
  withRoll,
  type CameraSetup,
} from './camera'

const degrees = (radians: number) => (radians * 180) / Math.PI

test('a focal length shows what a full-frame camera filming 16:9 does', () => {
  expect(degrees(lensFov(50))).toBeCloseTo(22.9, 1) // 39.6 degrees wide
  expect(degrees(lensFov(24))).toBeCloseTo(45.7, 1)
  expect(fovLens(lensFov(35))).toBeCloseTo(35)
})

test('what is sharp grows with the distance and shrinks with the focal length', () => {
  const [near, far] = sharpRange(50, 3)
  expect(near).toBeCloseTo(2.73, 1) // as depth of field tables have it for f/2.8
  expect(far).toBeCloseTo(3.33, 1)
  expect(sharpRange(24, 10)[1]).toBe(Infinity) // beyond the hyperfocal distance
  expect(sharpRange(200, 3)[1] - 3).toBeLessThan(far - 3)
})

test('the height goes from just over the ground to just under the ceiling, and stays open where there is none', () => {
  expect(heightRange({ y: 1, part: null, ceiling: 4 })).toEqual([0.05, 2.95])
  expect(heightRange({ y: 1, part: null, ceiling: null })[1]).toBeCloseTo(9.95)
  expect(heightRange({ y: 1, part: null, ceiling: 1.02 })).toEqual([0.05, 0.05])
})

test('rotation is in degrees, clockwise, and keeps where the camera looks', () => {
  expect(rollDegrees(withRoll([0.1, 2, 0], 90))).toBeCloseTo(90)
  expect(withRoll([0.1, 2, 1], 0)).toEqual([0.1, 2, 0])
  expect(withRoll([0, 0, 0], 90)[2]).toBeCloseTo(-Math.PI / 2)
})

test('the rotation slider snaps to level on the way in, and lets go on the way out', () => {
  expect(snapToLevel(2, 5)).toBe(0)
  expect(snapToLevel(-1, -3)).toBe(0)
  expect(snapToLevel(1, 0)).toBe(1)
  expect(snapToLevel(3, 5)).toBe(3)
})

test('a camera differs from the saved one when it moved, turned or changed its lens', () => {
  const saved = { id: 'a', name: 'A', position: [0, 1, 0], rotation: [0, 3, 0], focalLength: 35, focus: 4 } as const
  const now: CameraSetup = { position: [0, 1, 0], rotation: [0, 3 - 2 * Math.PI, 0], focalLength: 35, focus: 4 }
  const view = { ...saved, position: [...saved.position], rotation: [...saved.rotation] } as Parameters<typeof differs>[0]
  expect(differs(view, now)).toBe(false) // a full turn is the same direction
  expect(differs(view, { ...now, position: [0, 1.2, 0] })).toBe(true)
  expect(differs(view, { ...now, rotation: [0, 3, 0.1] })).toBe(true)
  expect(differs(view, { ...now, focalLength: 50 })).toBe(true)
  expect(differs(view, { ...now, focus: undefined })).toBe(true)
  // an older view has no focal length saved: whatever it is seen with is right
  expect(differs({ ...view, focalLength: undefined }, { ...now, focalLength: 17 })).toBe(false)
})

test('lengths read in cm below a meter, and are typed with or without a unit', () => {
  expect(formatLength(0.2)).toBe('20 cm')
  expect(formatLength(2.5)).toBe('2.50 m')
  expect(parseLength('2,5', 'm')).toBeCloseTo(2.5)
  expect(parseLength('20cm', 'm')).toBeCloseTo(0.2)
  expect(parseLength('2.5 m', 'cm')).toBeCloseTo(250)
  expect(parseLength('30', 'cm')).toBeCloseTo(30)
  expect(parseLength('high', 'm')).toBeNaN()
})

test('the log scale runs from the smallest to the largest value and back', () => {
  expect(toLogScale(0.3, 0.3, 50)).toBe(0)
  expect(fromLogScale(1, 0.3, 50)).toBeCloseTo(50)
  expect(fromLogScale(toLogScale(4, 0.3, 50), 0.3, 50)).toBeCloseTo(4)
})
