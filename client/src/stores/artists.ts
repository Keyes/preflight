import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { Artist } from '@preflight/shared'
import { useInteraction } from './interaction'
import { useLayout } from './layout'
import { useRig } from './rig'
import { useVenues } from './venues'

/** How tall a new artist is, meters. */
const NEW_HEIGHT = 1.78
/** A copy stands this far beside the original, meters. */
const COPY_ASIDE = 0.8

/** The people on stage in the open venue, placed by hand one at a time: saved with it, and undone like edits of the lights. */
export const useArtists = defineStore('artists', () => {
  const venues = useVenues()
  const rig = useRig()
  const interaction = useInteraction()
  const layout = useLayout()

  const list = computed(() => venues.current?.artists ?? [])
  const selectedId = ref<string | null>(null)
  const selected = computed(() => list.value.find((a) => a.id === selectedId.value))

  // Either lights or an artist are selected, so the tools and the inspector always have one thing to work on.
  watch(
    () => rig.selectedIds.length,
    (lights) => {
      if (lights) selectedId.value = null
    },
    { flush: 'sync' },
  )
  watch(
    () => venues.currentId,
    () => (selectedId.value = null),
  )

  function select(id: string | null) {
    if (id) rig.select(null)
    selectedId.value = id
  }

  /** Changes the list as one undo step; steps with the same `key` in quick succession (a slider) count as one. */
  function write(label: string, next: Artist[], key: string | null = null) {
    const venue = venues.current
    if (!venue) return
    rig.touch(label, key, [])
    venues.setArtists(venue.id, next)
  }

  function nextName() {
    const used = new Set(list.value.map((a) => a.name))
    for (let n = 1; ; n++) if (!used.has(`Artist ${n}`)) return `Artist ${n}`
  }

  function add(label: string, artist: Omit<Artist, 'id' | 'name' | 'shown'>) {
    const added: Artist = { ...artist, id: crypto.randomUUID(), name: nextName(), shown: true }
    write(label, [...list.value, added])
    select(added.id)
  }

  /** The "Place artist" button: the next click in the view places one; pressed again, it does not. */
  function togglePlacing() {
    if (interaction.is('artist')) return interaction.cancel()
    rig.pickerOpen = false
    interaction.start({ kind: 'artist' })
  }

  /** The spot was clicked while placing. */
  function placeAt(position: Artist['position'], yaw: number) {
    if (!interaction.is('artist')) return
    interaction.cancel()
    add('Place artist', { position, yaw, height: NEW_HEIGHT })
  }

  function duplicate(id: string) {
    const source = list.value.find((a) => a.id === id)
    if (!source) return
    const [x, y, z] = source.position
    add('Duplicate artist', { position: [x + COPY_ASIDE, y, z], yaw: source.yaw, height: source.height })
  }

  function change(id: string, label: string, patch: Partial<Omit<Artist, 'id'>>, key: string | null = null) {
    write(
      label,
      list.value.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      key,
    )
  }

  const move = (id: string, position: Artist['position']) => change(id, 'Move artist', { position })
  const turn = (id: string, yaw: number) => change(id, 'Turn artist', { yaw }, `artist-yaw:${id}`)
  const setHeight = (id: string, height: number) => change(id, 'Change height', { height }, `artist-height:${id}`)
  const setShown = (id: string, shown: boolean) => change(id, shown ? 'Show artist' : 'Hide artist', { shown })

  function rename(id: string, name: string) {
    const clean = name.trim()
    if (clean && clean !== list.value.find((a) => a.id === id)?.name) change(id, 'Rename artist', { name: clean })
  }

  /** Deletes without asking: the message says who went and offers Undo, as long as the delete is still the last step. */
  function remove(id: string) {
    const artist = list.value.find((a) => a.id === id)
    if (!artist) return
    write(
      'Delete artist',
      list.value.filter((a) => a.id !== id),
    )
    if (selectedId.value === id) selectedId.value = null
    layout.showToast({ text: `Deleted ${artist.name}`, action: { label: 'Undo', run: () => rig.undoLabel === 'Delete artist' && rig.undo() } })
  }

  return { list, selectedId, selected, select, togglePlacing, placeAt, duplicate, move, turn, setHeight, setShown, rename, remove }
})
