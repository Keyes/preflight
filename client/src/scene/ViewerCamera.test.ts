import { NullEngine, Scene, Vector3 } from '@babylonjs/core'
import { expect, test, vi } from 'vitest'
import { lensFov } from '../domain/camera'
import { shotFov } from './screenshot'
import { insidePose, lookRotation, overviewPose, turnForDrag, ViewerCamera } from './ViewerCamera'

const round = (v: readonly number[]) => v.map((n) => Math.round(n * 1000) / 1000 || 0)
// the demo club's box
const bounds = { min: new Vector3(-10, 0, -8), max: new Vector3(10, 7, 10) }

test('a look rotation: yaw turns from +z towards +x, pitch is positive looking down', () => {
  expect(round(lookRotation(Vector3.Zero(), new Vector3(0, 0, 5)).asArray())).toEqual([0, 0, 0])
  expect(round(lookRotation(Vector3.Zero(), new Vector3(5, 0, 0)).asArray())).toEqual([0, round([Math.PI / 2])[0], 0])
  expect(round(lookRotation(Vector3.Zero(), new Vector3(0, -1, 1)).asArray())).toEqual([round([Math.PI / 4])[0], 0, 0])
})

test('the overview looks from high in front of the venue at its middle', () => {
  const pose = overviewPose(bounds)
  expect(pose.position).toEqual([0, 15, -22])
  expect(round(pose.rotation)).toEqual(round(lookRotation(new Vector3(0, 15, -22), new Vector3(0, 3.5, 1)).asArray()))
})

test('inside is at eye height over the floor in the middle of the venue, looking along it', () => {
  expect(insidePose(bounds, 0.4)).toEqual({ position: [0, 2.1, 1], rotation: [0, 0, 0] })
})

test('a drag turns the camera along the screen, however it is rolled', () => {
  expect(round(turnForDrag(10, 4, 0))).toEqual([10, 4])
  // rolled a quarter turn clockwise (Babylon's roll is the other way): the right of the screen is down in the room
  expect(round(turnForDrag(10, 0, -Math.PI / 2))).toEqual([0, 10])
  expect(round(turnForDrag(0, 10, -Math.PI / 2))).toEqual([-10, 0])
})

/** A camera on a view of this size, in a scene without a GPU. */
function cameraOn(clientWidth: number, clientHeight: number) {
  vi.stubGlobal('window', new EventTarget())
  const canvas = Object.assign(new EventTarget(), { clientWidth, clientHeight }) as unknown as HTMLCanvasElement
  const keys = { forward: [], back: [], left: [], right: [], up: [], down: [] }
  return { walk: new ViewerCamera(new Scene(new NullEngine()), canvas, keys, 60), canvas }
}

test('through a lens, the 16:9 picture is the same in a wide and in a narrow view', () => {
  for (const [width, height] of [
    [2000, 900],
    [800, 900],
  ]) {
    const { walk, canvas } = cameraOn(width, height)
    walk.setLens(50)
    expect(shotFov(walk.camera.fov, canvas)).toBeCloseTo(lensFov(50))
    walk.setLens(null)
    expect(walk.camera.fov).toBeCloseTo(Math.PI / 3) // the 60 degrees set for flying around
  }
})

test('the plan view holds its field of view whatever is set meanwhile', () => {
  const { walk } = cameraOn(1600, 900)
  walk.holdFov(0.5)
  walk.setLens(50)
  walk.setFov(90)
  expect(walk.camera.fov).toBe(0.5)
  walk.holdFov(null)
  expect(walk.camera.fov).toBeCloseTo(lensFov(50))
})

test('a jump ends at the pose with its rotation about the lens', () => {
  const { walk } = cameraOn(1600, 900)
  walk.goTo({ position: [1, 2, 3], rotation: [0.1, 0.2, -0.7] }, false)
  expect(round(walk.state().rotation)).toEqual([0.1, 0.2, -0.7])
})
