import { Camera, Color4, FreeCamera, RenderTargetTexture, ShaderMaterial, Vector3, type AbstractMesh, type Scene } from '@babylonjs/core'
import { addSection, floorLevel, shadeHeights, type FloorPlan, type PlanArea } from '../domain/plan'
import { triangleIndices } from './planClutter'
import { PLAN_CUT } from './RiderPlanView'
import type { VenueModel } from './VenueModel'

/** The walls are drawn where they are cut this far over the floor: through doorways, so those are open. */
const WALL_CUT = 1.2
/** What lights hang from is cut this far over where they are mounted, which is on its underside. */
const TRUSS_CUT = 0.02
/** The picture's longer side, and how many pixels a meter gets at most. */
const MAX_PIXELS = 2048
const PIXELS_PER_METER = 100

/** Draws the height of what it covers over `bottom`, as a part of `range`, in 16 bits (red and green); blue says there is something. */
const HEIGHT_SHADER = {
  vertexSource: `
precision highp float;
attribute vec3 position;
#include<instancesDeclaration>
uniform mat4 viewProjection;
varying float height;
void main() {
#include<instancesVertex>
  vec4 inWorld = finalWorld * vec4(position, 1.0);
  height = inWorld.y;
  gl_Position = viewProjection * inWorld;
}`,
  fragmentSource: `
precision highp float;
varying float height;
uniform float bottom;
uniform float range;
void main() {
  float steps = floor(clamp((height - bottom) / range, 0.0, 1.0) * 65535.0 + 0.5);
  float high = floor(steps / 256.0);
  gl_FragColor = vec4(high / 255.0, (steps - high * 256.0) / 255.0, 1.0, 1.0);
}`,
}

/** The heights of the first surface below `cutY`, seen from straight above; the first row is at z0, NaN where nothing is. */
async function heightsBelow(scene: Scene, meshes: AbstractMesh[], area: PlanArea, bottom: number, cutY: number) {
  const [w, d] = [area.x1 - area.x0, area.z1 - area.z0]
  const perMeter = Math.min(PIXELS_PER_METER, MAX_PIXELS / Math.max(w, d))
  const size = { width: Math.max(1, Math.round(w * perMeter)), height: Math.max(1, Math.round(d * perMeter)) }
  const range = Math.max(0.01, cutY - bottom)

  // The camera sits at the cut and looks down, so what is above is behind it.
  const camera = new FreeCamera('floor-plan', new Vector3((area.x0 + area.x1) / 2, cutY, (area.z0 + area.z1) / 2), scene, false)
  camera.rotation.set(Math.PI / 2, 0, 0)
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA
  camera.orthoLeft = -w / 2
  camera.orthoRight = w / 2
  camera.orthoTop = d / 2
  camera.orthoBottom = -d / 2
  camera.minZ = 0
  camera.maxZ = range + 1
  const material = new ShaderMaterial('floor-plan', scene, HEIGHT_SHADER, {
    attributes: ['position'],
    uniforms: ['world', 'viewProjection', 'bottom', 'range'],
  })
  material.backFaceCulling = false
  material.setFloat('bottom', bottom).setFloat('range', range)
  const target = new RenderTargetTexture('floor-plan', size, scene, { generateMipMaps: false })
  target.clearColor = new Color4(0, 0, 0, 0)
  target.activeCamera = camera
  target.renderList = meshes
  target.setMaterialForRendering(meshes, material)
  try {
    while (!target.isReadyForRendering()) await new Promise((resolve) => requestAnimationFrame(resolve)) // the shader compiles
    target.render()
    const pixels = (await target.readPixels()) as Uint8Array
    const heights = new Float32Array(size.width * size.height)
    for (let i = 0; i < heights.length; i++) heights[i] = pixels[4 * i + 2] ? bottom + ((pixels[4 * i] * 256 + pixels[4 * i + 1]) / 65535) * range : NaN
    return { heights, ...size }
  } finally {
    target.dispose()
    material.dispose()
    camera.dispose()
  }
}

/** Where the horizontal planes at these heights cut the meshes, as an SVG path in meters. */
function sectionPath(meshes: readonly AbstractMesh[], levels: Iterable<number>): string {
  const lines = new Set<string>()
  for (const mesh of meshes) {
    const { minimumWorld: min, maximumWorld: max } = mesh.getBoundingInfo().boundingBox
    const cuts = [...levels].filter((y) => y > min.y && y < max.y)
    const positions = cuts.length ? mesh.getVerticesData('position') : null
    if (!positions) continue
    const triangles = triangleIndices(mesh.getIndices(), mesh.getTotalVertices())
    for (const y of cuts) addSection(lines, positions, triangles, mesh.computeWorldMatrix(true).m, y)
  }
  return [...lines].join('')
}

/**
 * The venue from straight above, for paper: a flat picture with no perspective, so everything is where its coordinates say.
 * It shows the model's parts that are on, whatever the haze and the light, and leaves the view alone. `floorY` is where the
 * floor is, or null to find it; `mounts` are the heights lights hang at. Null when there is no model.
 */
export async function drawFloorPlan(scene: Scene, model: VenueModel, floorY: number | null, mounts: readonly number[]): Promise<FloorPlan | null> {
  const { bounds } = model
  if (!bounds) return null
  const meshes = model.meshes.filter((mesh) => mesh.getTotalVertices() > 0 && mesh.isEnabled() && mesh.isVisible)
  const area = { x0: bounds.min.x, z0: bounds.min.z, x1: bounds.max.x, z1: bounds.max.z }
  const base = floorY ?? model.floorY ?? bounds.min.y
  const { heights, width, height } = await heightsBelow(scene, meshes, area, bounds.min.y, base + PLAN_CUT)
  const floor = floorY ?? floorLevel(heights)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.putImageData(new ImageData(shadeHeights(heights, width, floor), width, height), 0, 0)
  const levels = new Set(mounts.map((y) => Math.round((y + TRUSS_CUT) * 50) / 50)) // to 2 cm: lights on one truss share a level
  return { area, floorY: floor, picture: canvas.toDataURL('image/png'), walls: sectionPath(meshes, [floor + WALL_CUT]), trusses: sectionPath(meshes, levels) }
}
