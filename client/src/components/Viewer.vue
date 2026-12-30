<script setup lang="ts">
// The 3D view. The scene's jobs are controllers in scene/ (camera, model, look, selection gizmo, aim cursor, zone
// outlines, rider plan view and markers, plus FixtureRig, Crowd and Artists); this component makes them, passes store state to
// them in watchers, turns their callbacks and the clicks in the view into store actions, and disposes them.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  Color4,
  Engine,
  FromHalfFloat,
  Matrix,
  PointerEventTypes,
  Quaternion,
  Scene,
  Texture,
  Vector3,
  Viewport,
  type DepthRenderer,
  type PointerInfo,
} from '@babylonjs/core'
import type { CameraView } from '@preflight/shared'
import { fovLens } from '../domain/camera'
import { crowdAbsorbers } from '../domain/crowdModel'
import { MAX_REGULAR_LIGHTS } from '../domain/limits'
import { CAMERA_KEYS } from '../input/keymap'
import { solveAim } from '../scene/aim'
import { AimCursor } from '../scene/AimCursor'
import { Artists as ArtistsScene } from '../scene/Artists'
import { Crowd as CrowdScene } from '../scene/Crowd'
import { FixtureRig } from '../scene/FixtureRig'
import { drawFloorPlan } from '../scene/floorPlan'
import { Look } from '../scene/Look'
import { QualityGovernor } from '../scene/quality'
import { RiderMarkers } from '../scene/RiderMarkers'
import { RiderPlanView } from '../scene/RiderPlanView'
import { captureCanvas, planShot, shotFov, type ShotSize } from '../scene/screenshot'
import { SelectionGizmo } from '../scene/SelectionGizmo'
import { mountOnSurface, VenueModel } from '../scene/VenueModel'
import { insidePose, overviewPose, ViewerCamera, type Bounds } from '../scene/ViewerCamera'
import { ZoneOutlines } from '../scene/ZoneOutlines'
import { useViewer } from '../stores/viewer'
import { useArtists } from '../stores/artists'
import { useCameras } from '../stores/cameras'
import { useCatalog } from '../stores/catalog'
import { useCrowd } from '../stores/crowd'
import { useInteraction } from '../stores/interaction'
import { useLayout } from '../stores/layout'
import { useRider } from '../stores/rider'
import { useRig } from '../stores/rig'
import { useSettings } from '../stores/settings'
import { useStats } from '../stores/stats'
import { useVenueBox } from '../stores/venueBox'
import { useVenues } from '../stores/venues'

const props = defineProps<{ modelUrl?: string }>()
const emit = defineEmits<{ (e: 'loading', value: boolean): void; (e: 'error', message: string): void }>()

/** Without clustering, venue surfaces accept this many lights at once (Babylon's default of 4 is far too few for a rig). */
const MAX_LIGHTS = 32
/** With clustered lighting a surface sees the ambient light, the clustered container and the few lights that cast shadows or project a gobo. */
const CLUSTERED_MAX_LIGHTS = 4 + MAX_REGULAR_LIGHTS
/** The pointer moves this far, in CSS pixels, before a press on an artist drags them and is no longer a click. */
const DRAG_START = 5

const viewer = useViewer()
const settings = useSettings()
const cameras = useCameras()
const catalog = useCatalog()
const stats = useStats()
const rig = useRig()
const venueBox = useVenueBox()
const crowdStore = useCrowd()
const artists = useArtists()
const riderStore = useRider()
const venues = useVenues()
const interaction = useInteraction()
const layout = useLayout()
const canvas = ref<HTMLCanvasElement>()

// Babylon objects stay out of Vue's reactivity: plain variables, made when the canvas is there.
let engine: Engine | undefined
let scene: Scene | undefined
let quality: QualityGovernor | undefined
let walkCamera: ViewerCamera | undefined
let look: Look | undefined
let depth: DepthRenderer | undefined
let model: VenueModel | undefined
let fixtureRig: FixtureRig | undefined
let crowdScene: CrowdScene | undefined
let artistScene: ArtistsScene | undefined
let selection: SelectionGizmo | undefined
let aimCursor: AimCursor | undefined
let zoneOutlines: ZoneOutlines | undefined
let planView: RiderPlanView | undefined
let riderMarkers: RiderMarkers | undefined
let statsTimer: ReturnType<typeof setInterval> | undefined
let resizeObserver: ResizeObserver | undefined

// --- making the scene ------------------------------------------------------------------------------

onMounted(() => {
  const view = canvas.value!
  engine = new Engine(view, true, { preserveDrawingBuffer: true })
  // Babylon gives every light a uniform block of its own, and a surface with all its lights needs more blocks than many
  // graphics drivers allow (14 is common), so its shader does not compile. Plain uniforms have room for them. Babylon does
  // this by itself in Chrome on a Mac, so without this line the problem only shows on Windows and Linux.
  engine.disableUniformBuffers = true
  scene = new Scene(engine)
  scene.clearColor = new Color4(0.02, 0.02, 0.03, 1)
  walkCamera = new ViewerCamera(scene, view, CAMERA_KEYS, settings.fov)
  walkCamera.onMove = (state) => cameras.onMove(state)
  const camera = walkCamera.camera
  quality = new QualityGovernor(engine, scene, camera)
  quality.setRestFraction(settings.renderRest)
  quality.setEnabled(settings.adaptive)
  quality.setMovingFloor(settings.renderMoving)
  look = new Look(scene, camera, settings)
  model = new VenueModel(scene, camera)
  depth = makeLights(scene, engine, camera)
  selection = new SelectionGizmo(scene, {
    rootOf: (id) => fixtureRig?.rootOf(id) ?? artistScene?.rootOf(id),
    onMoved: (moved) => {
      for (const { id, ...change } of moved) {
        if (id !== artists.selectedId) rig.update(id, change)
        else if (change.position) artists.move(id, change.position)
        else if (change.rotation) artists.turn(id, headingOf(change.rotation))
      }
    },
    onReadout: (readout) => (rig.rotationReadout = readout),
    onDrag: () => quality?.touch(),
  })
  selection.setMode(rig.gizmoMode)
  aimCursor = new AimCursor(scene)
  zoneOutlines = new ZoneOutlines(scene)
  updateZoneOutline()
  planView = new RiderPlanView(walkCamera, model)
  riderMarkers = new RiderMarkers(scene, (delta) => riderStore.nudge(delta))

  scene.onPointerObservable.add(onPointer)
  view.addEventListener('pointerleave', () => aimCursor?.hide())
  scene.onBeforeRenderObservable.add(() => {
    fixtureRig?.update()
    crowdScene?.update(performance.now() / 1000)
  })
  engine.runRenderLoop(() => scene?.render())
  window.addEventListener('resize', onResize)
  resizeObserver = new ResizeObserver(onResize) // the inspector dock folding or unfolding changes the canvas size
  resizeObserver.observe(view)
  window.addEventListener('keydown', onShift)
  window.addEventListener('keyup', onShift)
  window.addEventListener('blur', onBlur)
  // Frame rate and render size for the on-screen counter, refreshed once a second.
  statsTimer = setInterval(() => {
    if (!engine) return
    stats.fps = Math.round(engine.getFps())
    stats.renderScale = quality?.renderScale ?? 1
    stats.width = engine.getRenderWidth()
    stats.height = engine.getRenderHeight()
  }, 1000)

  // what the rest of the app asks of the view
  viewer.api = {
    getState: () => walkCamera!.state(),
    goTo: (state, animate) => walkCamera?.goTo(state, animate),
    overview: () => {
      if (model?.bounds) walkCamera?.goTo(overviewPose(model.bounds))
    },
    inside: () => {
      if (model?.bounds) walkCamera?.goTo(insidePose(model.bounds, floorUnderMiddle(model.bounds)))
    },
    freeLens,
    groundAt: (point) => model?.groundAt(point) ?? null,
    planShot: (scale) => planShot(engine!, canvas.value!, scale),
    screenshot,
    cameraPicture,
    floorPlan: (floorY) => {
      const mounts = rig.fixtures.filter((f) => f.mount === 'hanging').map((f) => f.position[1])
      return drawFloorPlan(scene!, model!, floorY, mounts)
    },
    beams: () => new Map((fixtureRig?.aimable(rig.fixtures) ?? []).map(({ fixture, beam }) => [fixture.id, beam.asArray()])),
    ceilingAt: (x, z) => model?.surfaceAbove(x, 0.3, z, 40) ?? null,
    aim: (fixtures, point, options) => solveAim(fixtureRig?.aimable(fixtures) ?? [], new Vector3(...point), options),
  }
  // for the browser tests and the console
  if (import.meta.env.DEV) {
    Object.assign(window, {
      __scene: scene,
      __rig: fixtureRig,
      __quality: quality,
      __gizmo: selection.manager,
      __depth: depth,
      __screenshot: screenshot,
      __crowd: crowdScene,
    })
  }
  void showModel(props.modelUrl)
})

/** The way someone faces when turned like this, radians around the vertical. */
function headingOf(rotation: [number, number, number, number]) {
  const ahead = Vector3.Forward().applyRotationQuaternion(Quaternion.FromArray(rotation))
  return Math.atan2(ahead.x, ahead.z)
}

/** The rig's lights, the crowd and the artists, which share the surfaces' light limit and the depth pass the beams fade against. */
function makeLights(scene: Scene, engine: Engine, camera: ViewerCamera['camera']): DepthRenderer {
  // ?clustered=0 switches clustered lighting off, for comparing against the plain path.
  const lights = new FixtureRig(scene, (id) => catalog.profileFor(id), new URLSearchParams(location.search).get('clustered') !== '0')
  lights.setShadows(settings.shadows)
  lights.onShadowedChange = (ids) => (stats.shadowed = ids)
  lights.onProjectedChange = (ids) => (stats.projected = ids)
  const maxLights = lights.clustered ? CLUSTERED_MAX_LIGHTS : MAX_LIGHTS
  const crowd = new CrowdScene(scene, maxLights)
  crowd.sync(crowdStore.crowd)
  crowd.onPlaced = () => lights.scheduleShadowRefresh()
  crowd.setAnimate(settings.animate)
  lights.setAbsorbers(crowdAbsorbers(crowdStore.crowd))
  lights.setAnimate(settings.animate)

  // Camera-space depth of solid surfaces, which the beam shader fades against. Its texture does not follow the canvas size
  // on its own, so it is resized along with it. Nearest sampling avoids halos at depth edges.
  const depth = scene.enableDepthRenderer(camera, false, false, Texture.NEAREST_SAMPLINGMODE, true)
  const depthMap = depth.getDepthMap()
  const syncDepthSize = () => {
    const width = engine.getRenderWidth()
    const height = engine.getRenderHeight()
    depthMap.resize({ width, height })
    lights.setScreenSize(width, height)
  }
  engine.onResizeObservable.add(syncDepthSize)
  syncDepthSize()
  lights.setDepth(depthMap)
  lights.setSoftBeams(settings.softBeams)
  lights.setSurfaceGain(2 ** settings.surfaceLight)
  lights.setHazeWisps(settings.hazeWisps)
  lights.setStrobePreview(settings.previewStrobe)
  lights.sync(rig.fixtures, settings.haze)
  fixtureRig = lights
  crowdScene = crowd
  artistScene = new ArtistsScene(scene, maxLights)
  syncArtists()
  return depth
}

function onResize() {
  quality?.refresh() // the pixel ratio may have changed (window moved to another screen)
  engine?.resize()
  walkCamera?.fitFov() // a saved camera's picture stays the same in any shape of view
}

/** Shift moves the camera faster and snaps rotation. */
function onShift(event: KeyboardEvent) {
  walkCamera?.setFast(event.shiftKey)
  selection?.setSnapping(event.shiftKey)
}

function onBlur() {
  walkCamera?.setFast(false)
  selection?.setSnapping(false) // Shift released while another window had focus
}

function focusCanvas() {
  canvas.value?.focus()
}

onBeforeUnmount(() => {
  viewer.api = null
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', onShift)
  window.removeEventListener('keyup', onShift)
  window.removeEventListener('blur', onBlur)
  resizeObserver?.disconnect()
  clearInterval(statsTimer)
  planView?.leave()
  riderMarkers?.dispose()
  zoneOutlines?.dispose()
  aimCursor?.dispose()
  selection?.dispose()
  crowdScene?.dispose()
  artistScene?.dispose()
  fixtureRig?.dispose()
  model?.dispose()
  look?.dispose()
  quality?.dispose()
  walkCamera?.dispose()
  engine?.dispose()
})

// --- the venue's model -------------------------------------------------------------------------------

async function showModel(url?: string) {
  if (!model || !walkCamera) return
  walkCamera.stopJump()
  clearVenue()
  if (!url) return

  emit('loading', true)
  let current = true
  try {
    current = await model.load(url, fixtureRig?.clustered ? CLUSTERED_MAX_LIGHTS : MAX_LIGHTS)
    const bounds = model.bounds
    if (!current || !bounds) return // a newer selection superseded this load
    fixtureRig?.setVenueMeshes([...model.meshes])
    fixtureRig?.setVenueBounds(bounds)
    venueBox.tags = model.partNames
    venueBox.tagsFromNodes = !model.partsFromTags
    venueBox.box = { min: bounds.min.asArray(), max: bounds.max.asArray() }
    applyHiddenParts()
    // where the camera starts: where it was left in this venue, else saved view 1, else the overview
    const first = venues.current?.views?.[0]
    if (venues.currentId) walkCamera.showVenue(venues.currentId, first ? { position: first.position, rotation: first.rotation } : overviewPose(bounds))
  } catch (e) {
    emit('error', (e as Error).message)
  } finally {
    if (current) emit('loading', false)
  }
}

function clearVenue() {
  fixtureRig?.setVenueMeshes([])
  fixtureRig?.setVenueBounds(null)
  model?.clear()
  venueBox.box = null
  venueBox.tags = []
  venueBox.tagsFromNodes = false
  walkCamera?.leaveVenue()
}

/** Shows the model's parts that are on and hides the ones that are switched off for this venue. */
function applyHiddenParts() {
  model?.setHiddenParts(new Set(venues.current?.hiddenTags ?? []))
  fixtureRig?.markShadowsDirty()
  cameras.measure() // what a camera stands on may have come or gone
}

/** The floor under the middle of the venue: met going down from mid-height, else the bottom of the model. */
function floorUnderMiddle(bounds: Bounds): number {
  const c = bounds.min.add(bounds.max).scale(0.5)
  return model?.surfaceBelow(c.x, c.y, c.z, bounds.max.y - bounds.min.y) ?? bounds.min.y
}

// --- clicks and the pointer in the view --------------------------------------------------------------

function onPointer(info: PointerInfo) {
  const mode = interaction.mode
  if (info.type === PointerEventTypes.POINTERMOVE) {
    if (showsAimCursor()) updateAimCursor()
    if (mode?.kind === 'zone' && mode.first) updateZonePreview(mode.first)
  }
  if (dragArtist(info)) return
  if (info.type !== PointerEventTypes.POINTERTAP || info.event.button !== 0) return
  // A click mode takes the click; otherwise it selects (a rider marker first, while the rider wizard shows them).
  switch (mode?.kind) {
    case 'place':
      return placeFixture()
    case 'artist':
      return placeArtist()
    case 'aim':
      return aimAtPointer()
    case 'focus':
      return void focusAtPointer()
    case 'zone':
      return zoneClick(mode.first)
    case 'facing':
      return facingClick(mode.zoneId)
    case 'riderPoint':
      return riderPick()
  }
  const e = info.event as PointerEvent
  const adding = e.ctrlKey || e.metaKey || e.shiftKey
  if (riderMarkerClick(adding)) return
  const id = fixtureRig?.fixtureIdOf(info.pickInfo?.pickedMesh)
  if (adding) {
    if (id) rig.toggle(id) // adding to the selection never clears it by clicking empty space
  } else {
    rig.select(id ?? null)
    if (!id) artists.select(artistScene?.artistIdOf(info.pickInfo?.pickedMesh) ?? null)
  }
}

/** Puts the fixture chosen in the picker on the venue surface under the pointer, hanging from ceilings and standing on floors. */
function placeFixture() {
  const hit = model?.pickUnderPointer()
  if (hit?.pickedPoint) rig.placeAt(mountOnSurface(hit.pickedPoint, hit.getNormal(true, true) ?? Vector3.Up(), hit.ray?.direction))
}

/** Stands a new artist where the pointer is, facing the camera. */
function placeArtist() {
  const spot = model?.standingPoint()
  if (!spot || !walkCamera) return
  const { x, z } = walkCamera.camera.position
  artists.placeAt(spot.asArray(), Math.atan2(x - spot.x, z - spot.z))
}

/** A press on an artist, which becomes a drag once the pointer moves: where it began, and from there to the artist's feet (CSS pixels). */
let grab: { id: string; x: number; y: number; toFeet: [number, number]; dragging: boolean } | null = null

/**
 * Dragging an artist walks them over whatever is under their feet, up onto risers and off them, while the camera keeps
 * still. The new place is stored when the button is let go, as one undo step. Returns true when the event was part of a drag.
 */
function dragArtist({ type, event, pickInfo }: PointerInfo): boolean {
  if (!scene || !canvas.value) return false
  const { pointerX, pointerY } = scene
  if (type === PointerEventTypes.POINTERDOWN) {
    grab = null // also one whose release never came (the window lost the pointer)
    walkCamera?.setTurning(true)
    if (event.button !== 0 || interaction.mode || riderStore.open) return false
    const id = artistScene?.artistIdOf(pickInfo?.pickedMesh)
    const root = id && artistScene?.rootOf(id)
    if (!id || !root) return false
    // The feet and not the body follow the floor: the pointer holds the body, and the floor behind that is meters away.
    const feet = Vector3.Project(root.position, Matrix.Identity(), scene.getTransformMatrix(), new Viewport(0, 0, 1, 1))
    const { clientWidth, clientHeight } = canvas.value
    grab = { id, x: pointerX, y: pointerY, toFeet: [feet.x * clientWidth - pointerX, feet.y * clientHeight - pointerY], dragging: false }
    walkCamera?.setTurning(false)
    return false
  }
  if (!grab) return false
  const root = artistScene?.rootOf(grab.id)
  if (type === PointerEventTypes.POINTERMOVE) {
    if (!grab.dragging && Math.hypot(pointerX - grab.x, pointerY - grab.y) < DRAG_START) return true
    if (!grab.dragging) artists.select(grab.id)
    grab.dragging = true
    const spot = model?.standingPoint(...grab.toFeet)
    if (spot) root?.position.copyFrom(spot)
    fixtureRig?.scheduleShadowRefresh()
    quality?.touch()
    return true
  }
  if (type !== PointerEventTypes.POINTERUP) return false
  const { id, dragging } = grab
  grab = null
  walkCamera?.setTurning(true)
  if (dragging && root) artists.move(id, root.position.asArray())
  return dragging
}

/** What a light would be aimed at: the artist under the pointer, or the venue surface there when it is nearer or nobody is. */
function aimTarget() {
  const artist = artistScene?.pickUnderPointer()
  const surface = model?.pickUnderPointer() ?? null
  return artist && (!surface || artist.distance < surface.distance) ? artist : surface
}

/** Aims the selected lights at what is under the pointer. */
function aimAtPointer() {
  const point = aimTarget()?.pickedPoint
  if (point) rig.aimAt(point.asArray())
}

/** Focuses the saved camera on what is under the pointer: the room, a light or a person, whatever the depth pass has there. */
async function focusAtPointer() {
  const map = depth?.getDepthMap()
  if (!map || !scene || !canvas.value) return
  const { width, height } = map.getSize()
  const x = Math.floor((scene.pointerX / canvas.value.clientWidth) * width)
  const y = height - 1 - Math.floor((scene.pointerY / canvas.value.clientHeight) * height) // rows go up from the bottom
  const pixel = await map.readPixels(0, 0, null, true, false, x, y, 1, 1)
  const distance = pixel instanceof Uint16Array ? FromHalfFloat(pixel[0]) : (pixel as Float32Array | null)?.[0]
  if (distance) cameras.focusAt(distance) // 0 is where nothing is
}

/** A click while a crowd zone is being drawn: the first corner on a surface, then the opposite one at the same height. */
function zoneClick(first: [number, number, number] | null) {
  if (!first) {
    const point = model?.pointUnderPointer()
    if (point) crowdStore.setFirstCorner(point.asArray())
  } else {
    const point = model?.pointerAtHeight(first[1])
    if (point) crowdStore.finishZone([point.x, point.z])
  }
}

/** A click on the point the people in a zone should face. */
function facingClick(zoneId: string) {
  const point = model?.pointUnderPointer()
  if (point) crowdStore.setFacing(zoneId, [point.x, point.z])
}

/** A click while the rider wizard waits for a point in the venue. */
function riderPick() {
  const point = model?.pointUnderPointer()
  if (point) riderStore.deliverWorld(point.asArray())
}

/** A click in the review: a light's marker selects it (Ctrl, Shift or Cmd adds), a click on nothing clears the selection. Returns true when it was for the wizard. */
function riderMarkerClick(add: boolean): boolean {
  if (!riderMarkers || !riderStore.open || riderStore.step !== 'review' || riderMarkers.dragging) return false
  const key = riderMarkers.keyUnderPointer()
  if (key) {
    if (add) riderStore.toggleSelected(key)
    else riderStore.select([key])
    return true
  }
  if (!add && riderStore.selectedKeys.length) riderStore.select([])
  return false
}

/** The crosshair on the surface shows in every click mode but placing and focusing, which have only the crosshair pointer. */
function showsAimCursor() {
  return !!interaction.mode && !interaction.is('place') && !interaction.is('focus')
}

function updateAimCursor() {
  if (walkCamera && model) aimCursor?.showAt(interaction.is('aim') ? aimTarget() : model.pickUnderPointer(), walkCamera.camera.position)
}

function updateZonePreview(first: [number, number, number]) {
  const point = model?.pointerAtHeight(first[1])
  if (point) zoneOutlines?.showPreview(first, [point.x, point.z])
}

function updateZoneOutline() {
  zoneOutlines?.showOutline(crowdStore.zones.find((z) => z.id === crowdStore.selectedId) ?? null)
}

// --- the rider wizard: the plan view and the preview of the lights it would add ----------------------------

/** The view's size in render pixels, and how much of it the wizard panel covers, for the plan view to fit the venue beside it. */
function viewport() {
  const width = engine?.getRenderWidth() ?? 1
  const cssScale = width / Math.max(1, canvas.value?.clientWidth ?? width)
  return { width, height: engine?.getRenderHeight() ?? 1, coveredPx: layout.wizardWidth * cssScale }
}

// While the wizard places the plan, the view looks down on the venue, with the lights and the people out of the way and
// the room light raised so the floor shows, whatever it is set to.
watch(
  () => riderStore.calibrating,
  (on) => {
    if (!planView) return
    if (on && !planView.active) {
      cameras.leave() // the plan is seen with a lens of its own, all of it sharp
      if (!planView.enter(viewport(), riderStore.hideClutter)) return
      fixtureRig?.setHidden(true)
      crowdScene?.setHidden(true)
      artistScene?.setHidden(true)
      look?.setRoomLightAtLeast(0.6)
    } else if (!on && planView.active) {
      planView.leave()
      fixtureRig?.setHidden(false)
      crowdScene?.setHidden(false)
      artistScene?.setHidden(false)
      look?.setRoomLightAtLeast(0)
    }
  },
)
watch(
  () => riderStore.hideClutter,
  (hidden) => planView?.setClutterHidden(hidden),
)
watch(
  () => riderStore.viewTurns,
  () => planView?.turn(),
)
watch(
  () => [riderStore.open, riderStore.step, riderStore.result, riderStore.worldPoints, riderStore.excluded, riderStore.adjust, riderStore.selectedKeys],
  () => {
    const showing = riderStore.open && riderStore.step !== 'load'
    const drafts = showing ? (riderStore.result?.drafts ?? []).filter((d) => d.placement && !riderStore.excluded.has(d.key)) : []
    riderMarkers?.show({
      lights: drafts.map((d) => ({ key: d.key, position: riderStore.positionOf(d), onTruss: d.placement!.height === 'truss' })),
      selected: riderStore.selectedKeys,
      references: riderStore.open ? riderStore.worldPoints : [],
      editable: riderStore.open && riderStore.step === 'review',
    })
  },
  { deep: true },
)

// --- screenshots and what an export shows --------------------------------------------------------------

/** The current view as a PNG at `scale` times its size. */
async function screenshot(scale: number) {
  if (!engine) throw new Error('viewer not ready')
  const size = planShot(engine, canvas.value!, scale)
  return { blob: await capture(size, 'image/png'), ...size }
}

const freeLens = () => fovLens(shotFov((settings.fov * Math.PI) / 180, canvas.value!))

/** Looks through a saved camera for one picture, then puts the view back. */
async function cameraPicture(view: CameraView) {
  if (!walkCamera) throw new Error('viewer not ready')
  const pose = walkCamera.state()
  walkCamera.setRemembering(false) // a passing look, not a move of the camera that is on
  walkCamera.goTo(view, false)
  setLens(view.focalLength ?? freeLens(), view.focus)
  try {
    return await capture({ width: 1600, height: 900 }, 'image/jpeg')
  } finally {
    walkCamera.goTo(pose, false)
    setLens(cameras.setup?.focalLength, cameras.setup?.focus)
    walkCamera.setRemembering(true)
  }
}

/** Renders the current view at `size`, without selection outline or gizmo. */
async function capture(size: ShotSize, type: 'image/png' | 'image/jpeg') {
  if (!engine || !walkCamera || !fixtureRig || !look) throw new Error('viewer not ready')
  const { camera } = walkCamera
  const selected = [...rig.selectedIds]
  fixtureRig.setSelected([])
  artistScene?.setSelected(null)
  selection?.hide()
  fixtureRig.setStrobeHold(true) // a picture shows strobing lights lit, not caught between flashes
  crowdScene?.setHold(true) // and the crowd standing still
  quality?.pause()
  const restoreLook = await look.forPicture(size.width)
  const fov = camera.fov
  camera.fov = shotFov(fov, canvas.value!)
  try {
    return await captureCanvas(engine, canvas.value!, size, type)
  } finally {
    restoreLook()
    camera.fov = fov
    quality?.resume()
    fixtureRig.setStrobeHold(false)
    crowdScene?.setHold(false)
    fixtureRig.setSelected(selected)
    artistScene?.setSelected(artists.selectedId)
    attachGizmo()
  }
}

// --- the scene follows the stores --------------------------------------------------------------------

// the venue
watch(
  () => props.modelUrl,
  (url) => showModel(url),
)
watch(() => venues.current?.hiddenTags, applyHiddenParts, { deep: true })

// the lights
watch(
  [() => rig.fixtures, () => settings.haze],
  () => {
    quality?.touch()
    fixtureRig?.sync(rig.fixtures, settings.haze)
  },
  { deep: true, flush: 'post' },
)
// Fixtures placed from the catalog look different once the catalog has arrived.
watch(
  () => catalog.profiles,
  () => fixtureRig?.sync(rig.fixtures, settings.haze),
)

// the selection and what the next click does

/** Puts the gizmo on what is selected: the lights, or an artist who shows. */
function attachGizmo() {
  const artist = artists.selected?.shown ? artists.selected.id : null
  selection?.attach(artist ? [artist] : rig.selectedIds, !!artist)
}

watch(
  () => rig.selectedIds.join(','),
  () => {
    fixtureRig?.setSelected(rig.selectedIds)
    attachGizmo()
  },
  { flush: 'post' },
)
watch(
  () => artists.selectedId,
  (id) => {
    artistScene?.setSelected(id)
    attachGizmo()
  },
  { flush: 'post' },
)
// After an undo or redo the lights may have moved while the selection stayed the same: put the gizmo back on them.
watch(() => rig.historyVersion, attachGizmo, { flush: 'post' })
watch(
  () => rig.gizmoMode,
  (mode) => selection?.setMode(mode),
)
watch(
  () => interaction.mode !== null,
  (crosshair) => {
    if (canvas.value) canvas.value.style.cursor = crosshair ? 'crosshair' : ''
  },
)
watch(showsAimCursor, (on) => (on ? updateAimCursor() : aimCursor?.hide()))
watch(
  () => (rig.aimActive ? rig.aim.anchor : null),
  (point) => aimCursor?.setAimPoint(point),
)

// the saved camera looked through
watch(
  () => [cameras.setup?.focalLength ?? null, cameras.setup?.focus ?? null] as const,
  ([focalLength, distance]) => {
    quality?.touch()
    setLens(focalLength, distance)
  },
)

function setLens(focalLength?: number | null, distance?: number | null) {
  walkCamera?.setLens(focalLength ?? null)
  look?.setFocus(focalLength && distance ? { focalLength, distance } : null)
}

// the crowd
watch(
  () => crowdStore.crowd,
  (crowd) => {
    crowdScene?.sync(crowd)
    fixtureRig?.setAbsorbers(crowdAbsorbers(crowd)) // beams are dimmed by the crowd in their way
  },
  { deep: true },
)
watch(() => [crowdStore.selectedId, crowdStore.zones], updateZoneOutline, { deep: true })
watch(
  () => (interaction.mode?.kind === 'zone' ? interaction.mode.first : null),
  (first) => {
    if (!first) zoneOutlines?.hidePreview()
  },
)

// the artists
function syncArtists() {
  if (!artistScene || !crowdScene) return
  artistScene.sync(artists.list)
  fixtureRig?.setExtraCasters([...crowdScene.casters, ...artistScene.casters])
}
watch(
  () => artists.list,
  () => {
    quality?.touch()
    syncArtists()
    attachGizmo()
  },
  { flush: 'post' },
)

// the settings
watch(
  () => [settings.toneMapping, settings.exposure, settings.bloom, settings.haze, settings.ambient],
  () => {
    quality?.touch()
    look?.apply(settings)
  },
)
watch(
  () => settings.fov,
  (degrees) => walkCamera?.setFov(degrees),
)
watch(
  () => settings.softBeams,
  (on) => {
    // whether light fades out softly before a surface (the depth pass always runs: beams are occluded with it)
    quality?.touch()
    fixtureRig?.setSoftBeams(on)
  },
)
watch(
  () => settings.hazeWisps,
  (amount) => fixtureRig?.setHazeWisps(amount),
)
watch(
  () => settings.previewStrobe,
  (on) => fixtureRig?.setStrobePreview(on),
)
watch(
  () => settings.animate,
  (on) => {
    fixtureRig?.setAnimate(on)
    crowdScene?.setAnimate(on)
  },
)
watch(
  () => settings.surfaceLight,
  (ev) => {
    fixtureRig?.setSurfaceGain(2 ** ev)
    fixtureRig?.sync(rig.fixtures, settings.haze)
  },
)
watch(
  () => settings.shadows,
  (on) => {
    fixtureRig?.setShadows(on)
    fixtureRig?.sync(rig.fixtures, settings.haze)
  },
)
watch(
  () => settings.renderRest,
  (fraction) => quality?.setRestFraction(fraction),
)
watch(
  () => settings.adaptive,
  (enabled) => quality?.setEnabled(enabled),
)
watch(
  () => settings.renderMoving,
  (fraction) => quality?.setMovingFloor(fraction),
)
</script>

<template>
  <!-- tabindex lets the canvas take keyboard focus so WASD reaches the camera -->
  <canvas ref="canvas" class="viewport" tabindex="0" @pointerdown="focusCanvas" />
</template>

<style scoped>
.viewport {
  width: 100%;
  height: 100%;
  display: block;
  outline: none;
}
</style>
