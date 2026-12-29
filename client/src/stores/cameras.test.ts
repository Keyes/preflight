import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, test, vi } from 'vitest'
import type { CameraView } from '@preflight/shared'
import type { CameraState } from '../scene/ViewerCamera'
import { useCameras } from './cameras'
import { useVenues } from './venues'
import { useViewer, type ViewerApi } from './viewer'

// Looking through saved cameras, with a view that is only a pose: the floor is at 0 and a table top at 1 from x 5 on.
vi.mock('../api')

let pose: CameraState

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  setActivePinia(createPinia())
  pose = { position: [0, 1.7, 0], rotation: [0, 0, 0] }
  useViewer().api = {
    getState: () => pose,
    goTo: (state: CameraState) => (pose = { position: [...state.position], rotation: [...state.rotation] }),
    freeLens: () => 18,
    groundAt: ([x]: readonly number[]) => (x >= 5 ? { y: 1, part: 'Table', ceiling: 4 } : { y: 0, part: 'Floor', ceiling: 4 }),
  } as unknown as ViewerApi
})

function openVenue(id: string, views: CameraView[] = []) {
  const venues = useVenues()
  const now = new Date().toISOString()
  venues.venues.push({ id, name: id, status: 'ready', sortIndex: 0, views, createdAt: now, updatedAt: now })
  venues.select(id)
}
const saved = () => useVenues().currentViews
const table: CameraView = { id: 'table', name: 'Table', position: [6, 1.2, 0], rotation: [0, 1, 0], focalLength: 35, focus: 2 }

/** The camera flown to a place, as the view reports it. */
function fly(position: CameraState['position']) {
  pose = { ...pose, position }
  useCameras().onMove(pose)
  vi.runOnlyPendingTimers() // the height is measured a moment later
}

test('a new camera is saved with the lens the view has, and looked through', () => {
  openVenue('v')
  const cameras = useCameras()
  const view = cameras.add()!
  expect(cameras.activeId).toBe(view.id)
  expect(saved()).toMatchObject([{ name: 'Camera 1', position: [0, 1.7, 0], focalLength: 18 }])
  expect(cameras.moved).toBe(false)
})

test('height is measured from what is below, and a change is saved at once', () => {
  openVenue('v', [table])
  const cameras = useCameras()
  cameras.open('table')
  expect(cameras.height).toBeCloseTo(0.2) // over the table
  cameras.setHeight(0.5)
  expect(pose.position).toEqual([6, 1.5, 0])
  expect(saved()[0].position).toEqual([6, 1.5, 0])
  cameras.setRoll(90)
  expect(saved()[0].rotation[2]).toBeCloseTo(-Math.PI / 2)
  cameras.adjust({ focus: undefined })
  expect(saved()[0].focus).toBeUndefined()
  expect(cameras.moved).toBe(false)
})

test('flying away changes nothing that is saved, until it is updated or gone back to', () => {
  openVenue('v', [table])
  const cameras = useCameras()
  cameras.open('table')
  fly([1, 1.2, 0])
  expect(cameras.moved).toBe(true)
  expect(cameras.height).toBeCloseTo(1.2) // over the floor now
  cameras.adjust({ focalLength: 85 })
  cameras.setHeight(2)
  expect(saved()).toEqual([table])

  cameras.goBack()
  expect(pose.position).toEqual(table.position)
  expect(cameras.setup?.focalLength).toBe(35)
  expect(cameras.moved).toBe(false)

  fly([1, 1.2, 0])
  cameras.update('table')
  expect(saved()[0]).toMatchObject({ name: 'Table', position: [1, 1.2, 0], focalLength: 35 })
  expect(cameras.moved).toBe(false)
})

test('info is saved at once and changes nothing else, also after flying away, and moving the camera keeps it', () => {
  openVenue('v', [table, { ...table, id: 'other' }])
  const cameras = useCameras()
  cameras.open('table')
  fly([1, 1.2, 0])
  cameras.setInfo({ body: 'Example Cam 4' })
  cameras.setInfo({ operator: 'Kim' })
  const info = { body: 'Example Cam 4', operator: 'Kim' }
  expect(saved()).toEqual([
    { ...table, info },
    { ...table, id: 'other' },
  ])
  expect(cameras.moved).toBe(true)
  cameras.update('table')
  expect(saved()[0]).toMatchObject({ position: [1, 1.2, 0], info })
})

test('leaving a camera levels the view and gives up its lens; the camera stays as saved', () => {
  openVenue('v', [{ ...table, rotation: [0.1, 1, 0.5] }])
  const cameras = useCameras()
  cameras.open('table')
  cameras.leave()
  expect(pose).toEqual({ position: table.position, rotation: [0.1, 1, 0] })
  expect(cameras.setup).toBeNull()
  expect(saved()[0].rotation[2]).toBe(0.5)
})

test('an older view without a zoom keeps the one it is seen with, once something is changed', () => {
  openVenue('v', [{ id: 'old', name: 'Old', position: [0, 1.7, 0], rotation: [0, 0, 0] }])
  const cameras = useCameras()
  cameras.open('old')
  expect(cameras.moved).toBe(false)
  expect(saved()[0].focalLength).toBeUndefined()
  cameras.setHeight(2)
  expect(saved()[0]).toMatchObject({ position: [0, 2, 0], focalLength: 18 })
})

test('opening another venue lets go of the camera, also when it has one with the same id', async () => {
  openVenue('v', [table])
  openVenue('copy', [table])
  const cameras = useCameras()
  cameras.open('table')
  useVenues().select('v')
  await Promise.resolve()
  expect(cameras.activeId).toBeNull()
})
