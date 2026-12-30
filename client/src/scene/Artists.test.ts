import { NullEngine, Scene } from '@babylonjs/core'
import type { Artist } from '@preflight/shared'
import { afterEach, expect, test } from 'vitest'
import { Artists } from './Artists'

const engine = new NullEngine()
let scene: Scene
afterEach(() => scene.dispose())

const artist = (id: string, more: Partial<Artist> = {}): Artist => ({ id, name: id, position: [0, 0, 0], yaw: 0, height: 1.8, shown: true, ...more })

function setup() {
  scene = new Scene(engine)
  return new Artists(scene, 4)
}

test('each artist is a figure of their own height, standing with the feet where they were placed', () => {
  const artists = setup()
  artists.sync([artist('a', { position: [1, 0.5, 2], height: 2 }), artist('b', { shown: false })])
  const a = artists.rootOf('a')!
  a.computeWorldMatrix(true)
  const { minimumWorld, maximumWorld } = a.getBoundingInfo().boundingBox
  expect(minimumWorld.y).toBeCloseTo(0.5, 1)
  expect(maximumWorld.y - minimumWorld.y).toBeCloseTo(2, 1)
  expect(artists.artistIdOf(a)).toBe('a')
  expect(artists.rootOf('b')!.isEnabled()).toBe(false)
})

test('following the list keeps the figures that stay, takes out those that went, and keeps the outline', () => {
  const artists = setup()
  artists.sync([artist('a'), artist('b')])
  artists.setSelected('a')
  const before = artists.rootOf('a')
  artists.sync([artist('a', { position: [3, 0, 0] })])
  expect(artists.rootOf('a')).toBe(before)
  expect(before!.position.x).toBe(3)
  expect(before!.renderOutline).toBe(true)
  expect(artists.rootOf('b')).toBeUndefined()
  expect(artists.casters).toEqual([before])
})
