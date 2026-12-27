import {
  BlurPostProcess,
  Color3,
  DefaultRenderingPipeline,
  DepthOfFieldEffectBlurLevel,
  HemisphericLight,
  ImageProcessingConfiguration,
  PostProcess,
  Scene,
  Vector3,
  type Camera,
  type Observer,
} from '@babylonjs/core'
import { APERTURE, pixelsPerSensorMm, SHOT_ASPECT } from '../domain/camera'

/** What the look is set from: the settings' Look section, and the venue's haze and room light. */
export interface LookSettings {
  toneMapping: 'off' | 'neutral' | 'aces'
  /** stops: 0 is as rendered */
  exposure: number
  /** 0..1 */
  bloom: number
  /** 0..1 */
  haze: number
  /** the room light, 0..1 */
  ambient: number
}

/** What the camera is focused on, meters, and its lens, mm. */
export interface Focus {
  distance: number
  focalLength: number
}

/** The width of each of the blur passes Babylon's depth of field takes, in pixels (its own, at the High level). */
const BLUR_KERNEL = 51 / 4
/**
 * How large those passes draw a point that is blurred the most, in pixels (measured; blurs near half of this come out
 * right, smaller ones a little too sharp). shortcut: a point is never blurred more than this, so a long lens looks too
 * sharp far out of focus; a depth of field of our own when that matters.
 */
const MAX_BLUR_PX = 32

/** The pass of Babylon's depth of field that works out how blurred each point is, and what is added to its shader. */
const BLUR_AMOUNT_PASS = 'circleOfConfusion'
/**
 * Something near and out of focus is blurred over what is around it, also where that is sharp; Babylon alone leaves it a
 * hard outline there. So a point is as blurred as the nearer things whose blur reaches it (`reach`: the largest blur).
 */
const SPREAD_NEAR_BLUR = `
for (int i = 1; i <= 32; i++) {
  float away = sqrt(float(i) / 32.0);
  float angle = float(i) * 2.39996;
  float nearDepth = texture2D(depthSampler, vUV + reach * away * vec2(cos(angle), sin(angle))).r;
  if (nearDepth <= 0.0) continue; // nothing there
  float nearDistance = (cameraMinMaxZ.x + cameraMinMaxZ.y * nearDepth) * 1000.0;
  float nearCoc = clamp(cocPrecalculation * (focusDistance - nearDistance) / nearDistance, 0.0, 1.0);
  coc = max(coc, nearCoc * (1.0 - smoothstep(0.5, 1.0, away / max(nearCoc, 0.001))));
}
`

/**
 * How the picture looks: the scene is rendered in high dynamic range, then bloom and tone mapping are applied; haze lays
 * fog over distant surfaces; and the room light, a soft light from all around, lights what the rig does not.
 */
export class Look {
  private readonly pipeline: DefaultRenderingPipeline
  private readonly roomLight: HemisphericLight
  private roomLightAsSet = 0
  private roomLightAtLeast = 0
  private focus: Focus | null = null
  /** how many times wider the blur passes are than in the view (for a picture larger than it) */
  private blurScale = 1
  private readonly beforeRender: Observer<Scene>

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
    settings: LookSettings,
  ) {
    PostProcess.RegisterShaderCodeProcessing(BLUR_AMOUNT_PASS, {
      defineCustomBindings: (_pass, defines, uniforms) => {
        uniforms.push('reach')
        return `#define SPREAD_NEAR_BLUR\n${defines ?? ''}` // unlike Babylon's own, or its compiled shader is used again
      },
      bindCustomBindings: (_pass, effect) => {
        const engine = scene.getEngine()
        const reach = (MAX_BLUR_PX / 2) * this.blurScale
        effect.setFloat2('reach', reach / engine.getRenderWidth(), reach / engine.getRenderHeight())
      },
      processCodeAfterIncludes: (_pass, type, code) =>
        type === 'fragment' ? code.replace('void main', 'uniform vec2 reach;\nvoid main').replace('gl_FragColor', `${SPREAD_NEAR_BLUR}gl_FragColor`) : code,
    })
    this.pipeline = new DefaultRenderingPipeline('look', true, scene, [camera])
    this.pipeline.samples = 4 // anti-aliasing (the canvas's own is bypassed while rendering through the pipeline)
    this.pipeline.fxaaEnabled = false
    this.pipeline.bloomKernel = 48
    this.pipeline.bloomScale = 0.5
    this.pipeline.bloomThreshold = 1.0
    this.pipeline.depthOfFieldBlurLevel = DepthOfFieldEffectBlurLevel.High
    this.pipeline.depthOfField.fStop = APERTURE
    // Babylon compiles this pass before it gives it the name the code above is registered for
    this.pipeline.depthOfField._effects.find((pass) => pass.name === BLUR_AMOUNT_PASS)?.updateEffect()
    this.beforeRender = scene.onBeforeRenderObservable.add(() => this.setBlur())
    this.roomLight = new HemisphericLight('ambient', new Vector3(0, 1, 0), scene)
    this.roomLight.groundColor = new Color3(0.45, 0.45, 0.5) // also lights surfaces that face down (the ceiling)
    this.apply(settings)
  }

  apply(settings: LookSettings) {
    const processing = this.scene.imageProcessingConfiguration
    processing.toneMappingEnabled = settings.toneMapping !== 'off'
    processing.toneMappingType =
      settings.toneMapping === 'aces' ? ImageProcessingConfiguration.TONEMAPPING_ACES : ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL
    processing.exposure = 2 ** settings.exposure

    this.pipeline.bloomEnabled = settings.bloom > 0.001
    this.pipeline.bloomWeight = settings.bloom * 0.7

    // Haze also thins out the view of distant surfaces. The fog color stays dark and rises a little with the room light,
    // so house lights up means a lighter haze, as in a real room.
    this.scene.fogMode = Scene.FOGMODE_EXP2
    this.scene.fogDensity = settings.haze * 0.04
    const level = 0.02 + settings.ambient * 0.1
    this.scene.fogColor.set(level, level, level * 1.2)

    this.roomLightAsSet = settings.ambient
    this.roomLight.intensity = Math.max(this.roomLightAsSet, this.roomLightAtLeast)
  }

  /** At least this much room light, whatever it is set to (the plan view must show the floor); 0 goes back to as set. */
  setRoomLightAtLeast(level: number) {
    this.roomLightAtLeast = level
    this.roomLight.intensity = Math.max(this.roomLightAsSet, level)
  }

  /** Blurs what is nearer or farther than the camera is focused, as its lens would; null keeps everything sharp. */
  setFocus(focus: Focus | null) {
    this.focus = focus
    this.pipeline.depthOfFieldEnabled = focus !== null
  }

  /**
   * For a picture `width` pixels wide: less multisampling when it is very large, so it fits in GPU memory (FXAA for the
   * largest), and what is out of focus as blurred as in the view. Resolves with what puts it back.
   */
  async forPicture(width: number): Promise<() => void> {
    const previous = { samples: this.pipeline.samples, fxaa: this.pipeline.fxaaEnabled }
    const pixels = width * (width / SHOT_ASPECT)
    if (this.focus) await this.widenBlur(Math.max(1, width / this.pictureWidth()))
    this.pipeline.samples = pixels > 9_000_000 ? 1 : pixels > 5_000_000 ? 2 : 4
    this.pipeline.fxaaEnabled = this.pipeline.samples === 1
    return () => {
      this.pipeline.samples = previous.samples
      this.pipeline.fxaaEnabled = previous.fxaa
      if (this.blurScale !== 1) void this.widenBlur(1)
    }
  }

  dispose() {
    this.scene.onBeforeRenderObservable.remove(this.beforeRender)
    this.pipeline.dispose()
    PostProcess.RegisterShaderCodeProcessing(BLUR_AMOUNT_PASS) // takes it out again
    this.roomLight.dispose()
  }

  /**
   * Sets Babylon's depth of field from the lens, for the size being rendered. Two things differ from what it expects:
   * - It blurs by a number of pixels, so the lens size carries how large the blur is in a picture of this width.
   * - It reads depth as 0 to 1 between the camera's near and far plane, and the view's depth pass is in meters. That takes
   *   every distance `range` times too far, so the focus is put as many times farther; the blur depends on their ratio only.
   */
  private setBlur() {
    if (!this.focus) return
    const { distance, focalLength } = this.focus
    const range = this.camera.maxZ - this.camera.minZ
    const dof = this.pipeline.depthOfField
    dof.focalLength = focalLength
    dof.focusDistance = (this.camera.minZ + range * distance) * 1000
    const blur = pixelsPerSensorMm(this.pictureWidth()) / (MAX_BLUR_PX * this.blurScale)
    dof.lensSize = (focalLength * blur * (dof.focusDistance - focalLength)) / (distance * 1000 - focalLength)
  }

  /** How wide the 16:9 picture is in what is being rendered, pixels. */
  private pictureWidth() {
    const engine = this.scene.getEngine()
    return Math.min(engine.getRenderWidth(), engine.getRenderHeight() * SHOT_ASPECT)
  }

  /** Makes the blur passes `scale` times as wide as in the view, and waits until their shaders are ready to draw. */
  private async widenBlur(scale: number) {
    this.blurScale = scale
    const passes = this.pipeline.depthOfField._effects.filter((pass) => pass instanceof BlurPostProcess)
    for (const pass of passes) pass.kernel = BLUR_KERNEL * scale
    await Promise.all(passes.map((pass) => new Promise<void>((resolve) => pass.getEffect().executeWhenCompiled(() => resolve()))))
  }
}
