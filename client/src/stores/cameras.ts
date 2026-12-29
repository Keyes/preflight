import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { CameraInfo, CameraView } from '@preflight/shared'
import { differs, withRoll, type CameraSetup, type Ground } from '../domain/camera'
import type { CameraState } from '../scene/ViewerCamera'
import { useInteraction } from './interaction'
import { useVenues } from './venues'
import { useViewer } from './viewer'

/** How often the height is measured while flying, ms: it takes tens of ms on a venue of a million triangles. */
const MEASURE_EVERY = 200

/**
 * The venue's saved cameras, and the one the view looks through. While one is on, the view has its lens, and `setup` is
 * what the view shows now. A setting changed on a camera that stands where it was saved is saved at once; flying away
 * changes nothing until `update` saves the new place, and `goBack` returns to the saved one.
 */
export const useCameras = defineStore('cameras', () => {
  const venues = useVenues()
  const viewer = useViewer()
  const interaction = useInteraction()

  const activeId = ref<string | null>(null)
  const setup = ref<CameraSetup | null>(null)
  const ground = ref<Ground | null>(null)
  let measuring: ReturnType<typeof setTimeout> | undefined

  /** The saved camera looked through, as it is saved. */
  const active = computed(() => venues.currentViews.find((v) => v.id === activeId.value) ?? null)
  const moved = computed(() => !!active.value && !!setup.value && differs(active.value, setup.value))
  /** How high the camera is over what is below it, meters; null over nothing. */
  const height = computed(() => (setup.value && ground.value ? setup.value.position[1] - ground.value.y : null))

  function measure() {
    ground.value = setup.value && (viewer.api?.groundAt(setup.value.position) ?? null)
  }

  function lookThrough(id: string, now: CameraSetup) {
    activeId.value = id
    setup.value = now
    measure()
  }

  /** The view as it is now, as a camera would be saved. */
  function current(): CameraSetup | null {
    const api = viewer.api
    if (!api) return null
    return { ...api.getState(), focalLength: setup.value?.focalLength ?? api.freeLens(), focus: setup.value?.focus }
  }

  /** Flies to a saved camera and looks through it. */
  function open(id: string) {
    const view = venues.currentViews.find((v) => v.id === id)
    if (!view || !viewer.api) return
    interaction.cancel('focus')
    const { position, rotation, focus } = view
    lookThrough(id, { position, rotation, focus, focalLength: view.focalLength ?? viewer.api.freeLens() })
    viewer.api.goTo({ position, rotation })
  }

  /** Back to flying around: the view stays where it is, with the horizon level and the lens from the settings. */
  function leave() {
    if (!activeId.value) return
    clear()
    const state = viewer.api?.getState()
    if (state?.rotation[2]) viewer.api?.goTo({ ...state, rotation: withRoll(state.rotation, 0) }, false)
  }

  function clear() {
    activeId.value = setup.value = ground.value = null
    interaction.cancel('focus')
  }

  /** Saves the view as a new camera and looks through it. */
  function add(): CameraView | null {
    const now = current()
    if (!now) return null
    const view: CameraView = { id: crypto.randomUUID(), name: `Camera ${venues.currentViews.length + 1}`, ...now }
    venues.setViews([...venues.currentViews, view])
    lookThrough(view.id, now)
    return view
  }

  /** Saves the view as this camera's, and looks through it. */
  function update(id: string) {
    const now = current()
    if (!now) return
    venues.setViews(venues.currentViews.map((v) => (v.id === id ? { ...v, ...now } : v)))
    lookThrough(id, now)
  }

  function goBack() {
    if (activeId.value) open(activeId.value)
  }

  function remove(id: string) {
    if (activeId.value === id) leave()
    venues.setViews(venues.currentViews.filter((v) => v.id !== id))
  }

  /** Changes the camera looked through: saved at once, unless it was moved away from where it is saved. */
  function adjust(change: Partial<CameraSetup>) {
    const id = activeId.value
    if (!id || !setup.value) return
    const save = !moved.value
    const now = { ...setup.value, ...change }
    setup.value = now
    if (change.position || change.rotation) viewer.api?.goTo({ position: now.position, rotation: now.rotation }, false)
    if (save) venues.setViews(venues.currentViews.map((v) => (v.id === id ? { ...v, ...now } : v)))
  }

  /** Saved at once, also while the view is away from the camera: the info is not about where it stands. */
  function setInfo(change: Partial<CameraInfo>) {
    venues.setViews(venues.currentViews.map((v) => (v.id === activeId.value ? { ...v, info: { ...v.info, ...change } } : v)))
  }

  function setHeight(meters: number) {
    if (!setup.value || !ground.value) return
    const [x, , z] = setup.value.position
    adjust({ position: [x, ground.value.y + meters, z] })
  }

  function setRoll(degrees: number) {
    if (setup.value) adjust({ rotation: withRoll(setup.value.rotation, degrees) })
  }

  /** The view reports where it is, after flying or turning. */
  function onMove(state: CameraState) {
    if (!setup.value) return
    setup.value = { ...setup.value, ...state }
    measuring ??= setTimeout(() => {
      measuring = undefined
      measure()
    }, MEASURE_EVERY)
  }

  /** The next click in the view says what is sharp. */
  function toggleFocusClick() {
    if (interaction.is('focus')) interaction.cancel()
    else interaction.start({ kind: 'focus' })
  }

  /** The click: what it hit is this far from the camera, meters. */
  function focusAt(distance: number) {
    interaction.cancel('focus')
    adjust({ focus: distance })
  }

  // A camera belongs to its venue (a copy of a venue has cameras with the same ids).
  watch(() => venues.currentId, clear)

  return {
    activeId,
    active,
    setup,
    ground,
    moved,
    height,
    open,
    leave,
    add,
    update,
    goBack,
    remove,
    adjust,
    setInfo,
    setHeight,
    setRoll,
    onMove,
    measure,
    toggleFocusClick,
    focusAt,
  }
})
