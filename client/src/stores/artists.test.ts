import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, test, vi } from 'vitest'
import { useArtists } from './artists'
import { useInteraction } from './interaction'
import { useRig } from './rig'
import { useVenues } from './venues'

// The stores save through the API: here nothing is sent.
vi.mock('../api')
beforeEach(() => setActivePinia(createPinia()))

/** Edits of one tick are one undo step: waiting a tick keeps the next edit apart. */
const nextTick = () => new Promise((resolve) => setTimeout(resolve))

async function openVenue() {
  const venues = useVenues()
  const now = new Date().toISOString()
  venues.venues.push({ id: 'v1', name: 'v1', status: 'ready', sortIndex: 0, createdAt: now, updatedAt: now })
  venues.select('v1')
  await nextTick()
  return { artists: useArtists(), rig: useRig(), interaction: useInteraction() }
}

async function place(position: [number, number, number]) {
  const artists = useArtists()
  artists.togglePlacing()
  artists.placeAt(position, 0)
  await nextTick()
  return artists.selected!
}

test('placing takes one click for one artist, selects them and names them in turn', async () => {
  const { artists, interaction } = await openVenue()
  artists.togglePlacing()
  expect(interaction.mode).toEqual({ kind: 'artist' })
  artists.placeAt([1, 0.8, -4], 0.5)
  artists.placeAt([2, 0.8, -4], 0.5) // no click is waited for any more: ignored
  expect(artists.list).toMatchObject([{ name: 'Artist 1', position: [1, 0.8, -4], yaw: 0.5, shown: true }])
  expect(artists.selectedId).toBe(artists.list[0].id)
  expect((await place([2, 0.8, -4])).name).toBe('Artist 2')

  artists.togglePlacing()
  artists.togglePlacing() // the button reads "Cancel" while a click is waited for
  expect(interaction.mode).toBeNull()
})

test('either lights or an artist are selected, never both', async () => {
  const { artists, rig } = await openVenue()
  const artist = await place([0, 0, 0])
  const light = rig.add({ position: [0, 3, 0], mount: 'hanging' }) // and selects it
  expect(artists.selectedId).toBeNull()
  artists.select(artist.id)
  expect(rig.selectedIds).toEqual([])
  rig.select(light.id)
  expect(artists.selectedId).toBeNull()
})

test('undo and redo cover placing, moving and deleting artists, in one line with the edits of the lights', async () => {
  const { artists, rig } = await openVenue()
  const { id } = await place([0, 0, 0])
  artists.move(id, [3, 0, 1])
  await nextTick()
  const light = rig.add({ position: [0, 3, 0], mount: 'hanging' })
  await nextTick()
  artists.remove(id)
  await nextTick()
  expect(artists.list).toEqual([])

  rig.undo()
  expect(artists.list.map((a) => a.position)).toEqual([[3, 0, 1]])
  expect(rig.fixtures.map((f) => f.id)).toEqual([light.id])
  rig.undo() // the light
  expect(rig.fixtures).toEqual([])
  rig.undo()
  expect(artists.list[0].position).toEqual([0, 0, 0])
  rig.undo()
  expect(artists.list).toEqual([])
  expect(rig.canUndo).toBe(false)
  for (let i = 0; i < 3; i++) rig.redo()
  expect(artists.list.map((a) => a.position)).toEqual([[3, 0, 1]])
  expect(rig.fixtures).toHaveLength(1)
})

test('dragging a slider is one undo step', async () => {
  const { artists, rig } = await openVenue()
  const { id, height } = await place([0, 0, 0])
  for (const next of [1.8, 1.85, 1.9]) {
    artists.setHeight(id, next)
    await nextTick()
  }
  expect(artists.selected?.height).toBe(1.9)
  rig.undo()
  expect(artists.selected?.height).toBe(height)
})

test('a copy stands beside the original with the same height and facing, and is the one selected', async () => {
  const { artists } = await openVenue()
  const { id } = await place([0, 1, 0])
  artists.turn(id, 1)
  artists.duplicate(id)
  expect(artists.selected).toMatchObject({ name: 'Artist 2', position: [0.8, 1, 0], yaw: 1 })
  expect(artists.list).toHaveLength(2)
})
