import { UniversalCamera, Vector3, type FreeCameraMouseInput, type Observer, type Scene } from '@babylonjs/core'
import { lensFov } from '../domain/camera'
import { viewFov } from './screenshot'

/** Where the camera is and where it looks: position in meters, Babylon's rotation in radians (pitch, yaw, roll). */
export interface CameraState {
  position: [number, number, number]
  rotation: [number, number, number]
}

/** The keys that move the camera, as key codes (see input/keymap.ts). */
export interface MoveKeys {
  forward: readonly number[]
  back: readonly number[]
  left: readonly number[]
  right: readonly number[]
  up: readonly number[]
  down: readonly number[]
}

/** A box around the venue, meters. */
export interface Bounds {
  min: Vector3
  max: Vector3
}

const EYE_HEIGHT = 1.7
const WALK_SPEED = 0.12
const FAST_FACTOR = 4
const JUMP_MS = 700
/** A pose is remembered this long after the camera stops moving. */
const REMEMBER_AFTER_MS = 500

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** Babylon rotation (pitch down is positive x, yaw around y) for looking from `from` at `to`. */
export function lookRotation(from: Vector3, to: Vector3): Vector3 {
  const d = to.subtract(from)
  return new Vector3(Math.atan2(-d.y, Math.hypot(d.x, d.z)), Math.atan2(d.x, d.z), 0)
}

/** High above the front of the venue, looking at its middle. */
export function overviewPose(bounds: Bounds): CameraState {
  const center = bounds.min.add(bounds.max).scale(0.5)
  const position = new Vector3(center.x, bounds.max.y + 8, bounds.min.z - 14)
  return { position: position.asArray(), rotation: lookRotation(position, center).asArray() }
}

/** At eye height over the floor in the middle of the venue, looking along it. */
export function insidePose(bounds: Bounds, floorY: number): CameraState {
  const center = bounds.min.add(bounds.max).scale(0.5)
  return { position: [center.x, floorY + EYE_HEIGHT, center.z], rotation: [0, 0, 0] }
}

/** The same place and direction with the horizon level. */
export const levelPose = ({ position, rotation }: CameraState): CameraState => ({ position, rotation: [rotation[0], rotation[1], 0] })

/** How far a drag of (dx, dy) on the screen turns the camera right and down, when it is rolled by `roll` (Babylon's, radians). */
export function turnForDrag(dx: number, dy: number, roll: number): [right: number, down: number] {
  const cos = Math.cos(roll)
  const sin = Math.sin(roll)
  return [dx * cos + dy * sin, dy * cos - dx * sin]
}

const poseKey = (venueId: string) => `preflight.camera.${venueId}`

function loadPose(venueId: string): CameraState | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(poseKey(venueId)) ?? 'null') as { position?: unknown; rotation?: unknown } | null
    const ok = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n))
    if (raw && ok(raw.position) && ok(raw.rotation)) return { position: raw.position, rotation: raw.rotation }
  } catch {
    /* unreadable or unavailable storage: start from the default view */
  }
  return undefined
}

function savePose(venueId: string, state: CameraState) {
  try {
    localStorage.setItem(poseKey(venueId), JSON.stringify(state))
  } catch {
    /* storage unavailable: the pose just won't be remembered */
  }
}

/**
 * The camera you walk through the venue with: the movement keys and the arrows move it, Q and E lower and raise it, Shift
 * makes it faster and dragging turns it. It jumps to a pose with a short ease, which any click or key in the view stops.
 * It remembers, for each venue, where it was, so a venue opens where it was left. Its field of view is the one set for
 * flying around, or that of a saved camera's lens while one is on.
 */
export class ViewerCamera {
  readonly camera: UniversalCamera
  private readonly mouse: FreeCameraMouseInput
  private jump: Observer<Scene> | null = null
  private readonly frame: Observer<Scene>
  /** the venue whose pose is remembered, and whether moves count (the plan view is only a passing look) */
  private venueId: string | null = null
  private remembering = true
  private poseTimer: ReturnType<typeof setTimeout> | undefined
  private lastPose = ''
  /** vertical field of view while no lens is on, radians */
  private freeFov: number
  /** a saved camera's focal length, mm */
  private lens: number | null = null
  /** what the plan view needs, whatever else is set */
  private fixedFov: number | null = null

  /** Called with the pose when the camera has moved or turned; for a jump, once it has arrived. */
  onMove: ((state: CameraState) => void) | null = null

  constructor(
    private readonly scene: Scene,
    private readonly canvas: HTMLCanvasElement,
    keys: MoveKeys,
    fovDegrees: number,
  ) {
    const camera = new UniversalCamera('cam', new Vector3(0, EYE_HEIGHT, -8), scene)
    this.freeFov = camera.fov = (fovDegrees * Math.PI) / 180
    camera.minZ = 0.05
    camera.maxZ = 500
    camera.speed = WALK_SPEED
    camera.inertia = 0.75
    camera.angularSensibility = 2500
    camera.keysUp = [...keys.forward]
    camera.keysDown = [...keys.back]
    camera.keysLeft = [...keys.left]
    camera.keysRight = [...keys.right]
    camera.keysUpward = [...keys.up]
    camera.keysDownward = [...keys.down]
    camera.attachControl(canvas, true)
    this.camera = camera
    // A drag turns the camera along the screen, also when it is rolled: Babylon turns it as if it were level.
    this.mouse = camera.inputs.attached.mouse as FreeCameraMouseInput
    this.mouse.onPointerMovedObservable.add(({ offsetX, offsetY }) => {
      if (!this.mouse._allowCameraRotation) return
      const [right, down] = turnForDrag(offsetX, offsetY, camera.rotation.z)
      camera.cameraRotation.y += (right - offsetX) / camera.angularSensibility
      camera.cameraRotation.x += (down - offsetY) / camera.angularSensibility
    })
    // Any manual input stops a running jump.
    canvas.addEventListener('pointerdown', this.stopJump)
    canvas.addEventListener('keydown', this.stopJump)
    window.addEventListener('pagehide', this.flushPose)
    this.frame = scene.onBeforeRenderObservable.add(() => this.trackPose())
  }

  state(): CameraState {
    return { position: this.camera.position.asArray(), rotation: this.camera.rotation.asArray() }
  }

  /** Moves the camera to a pose: at once, or with a short ease that turns the short way around. */
  goTo(state: CameraState, animate = true) {
    this.stopJump()
    const camera = this.camera
    camera.cameraDirection.setAll(0) // no gliding on from the flight before
    camera.cameraRotation.setAll(0)
    const toPos = Vector3.FromArray(state.position)
    const toRot = Vector3.FromArray(state.rotation)
    if (!animate) {
      camera.position.copyFrom(toPos)
      camera.rotation.copyFrom(toRot)
      return
    }
    const fromPos = camera.position.clone()
    const fromRot = camera.rotation.clone()
    const fromFov = camera.fov
    const dYaw = Math.atan2(Math.sin(toRot.y - fromRot.y), Math.cos(toRot.y - fromRot.y))
    const start = performance.now()
    this.jump = this.scene.onBeforeRenderObservable.add(() => {
      const t = Math.min(1, (performance.now() - start) / JUMP_MS)
      const k = easeInOut(t)
      camera.position.copyFrom(Vector3.Lerp(fromPos, toPos, k))
      camera.rotation.set(fromRot.x + (toRot.x - fromRot.x) * k, fromRot.y + dYaw * k, fromRot.z + (toRot.z - fromRot.z) * k)
      camera.fov = fromFov + (this.fov() - fromFov) * k
      if (t >= 1) this.stopJump()
    })
  }

  readonly stopJump = () => {
    if (!this.jump) return
    this.scene.onBeforeRenderObservable.remove(this.jump)
    this.jump = null
    this.fitFov()
  }

  /** The vertical field of view for flying around. */
  setFov(degrees: number) {
    this.freeFov = (degrees * Math.PI) / 180
    this.fitFov()
  }

  /** Looks through a lens of this focal length (mm), or through none; a jump that is under way zooms along with it. */
  setLens(focalLength: number | null) {
    this.lens = focalLength
    this.fitFov()
  }

  /** Holds the field of view (radians) whatever is set, until it is given null. */
  holdFov(fov: number | null) {
    this.fixedFov = fov
    this.fitFov()
  }

  /** Sets the camera's field of view from the above and the shape of the view: call it when that changes. */
  fitFov() {
    if (!this.jump) this.camera.fov = this.fov()
  }

  /** Shift held: moves several times as fast. */
  setFast(on: boolean) {
    this.camera.speed = WALK_SPEED * (on ? FAST_FACTOR : 1)
  }

  /** While off, a drag does not turn the camera (it moves something in the view). */
  setTurning(on: boolean) {
    this.mouse._allowCameraRotation = on
  }

  /** A venue is on screen: the camera goes where it was left in it, else to `fallback`, level, and remembers its moves for it. */
  showVenue(venueId: string, fallback: CameraState | undefined) {
    const start = loadPose(venueId) ?? fallback
    if (start) this.goTo(levelPose(start), false)
    this.venueId = venueId
    this.lastPose = ''
  }

  /** No venue on screen: moves are not remembered. */
  leaveVenue() {
    this.venueId = null
  }

  /** While off, moves are not remembered (a temporary look, such as the plan view, is not where to start next time). */
  setRemembering(on: boolean) {
    this.remembering = on
  }

  /** Writes a pending pose now (the page closing, the view going away). */
  readonly flushPose = () => {
    if (!this.venueId || !this.poseTimer) return
    clearTimeout(this.poseTimer)
    this.poseTimer = undefined
    savePose(this.venueId, this.state())
  }

  dispose() {
    this.stopJump()
    this.flushPose()
    this.scene.onBeforeRenderObservable.remove(this.frame)
    this.canvas.removeEventListener('pointerdown', this.stopJump)
    this.canvas.removeEventListener('keydown', this.stopJump)
    window.removeEventListener('pagehide', this.flushPose)
    this.camera.dispose()
  }

  /** The field of view in force. A lens says what the 16:9 picture shows, and the view shows that or more. */
  private fov(): number {
    if (this.fixedFov !== null) return this.fixedFov
    return this.lens === null ? this.freeFov : viewFov(lensFov(this.lens), this.canvas)
  }

  /** Reports a new pose, and saves it shortly after it stops changing, under the venue on screen. */
  private trackPose() {
    if (!this.venueId || !this.remembering || this.jump) return
    const state = this.state()
    const key = [...state.position, ...state.rotation].map((n) => n.toFixed(3)).join(',')
    if (key === this.lastPose) return
    this.lastPose = key
    this.onMove?.(state)
    const id = this.venueId
    clearTimeout(this.poseTimer)
    this.poseTimer = setTimeout(() => savePose(id, state), REMEMBER_AFTER_MS)
  }
}
