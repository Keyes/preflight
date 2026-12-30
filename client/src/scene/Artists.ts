import { Color3, Mesh, MeshBuilder, PBRMaterial, Quaternion, Vector3, type AbstractMesh, type PickingInfo, type Scene } from '@babylonjs/core'
import type { Artist } from '@preflight/shared'

/** How tall the figure is as it is built, meters; each artist is scaled to their own height. */
const BUILT_HEIGHT = 1.8

/**
 * The people on stage: standing blue figures with legs, arms and feet, so they are told apart from the dark crowd by shape
 * as well. Each is a mesh of its own (there are few), so it can be clicked, outlined and moved by the gizmo. They cast
 * shadows from the lights that cast shadows (the fixture rig adds `casters` to those shadow maps).
 */
export class Artists {
  /** the figure every artist is a copy of; never shown itself */
  private readonly figure: Mesh
  private readonly material: PBRMaterial
  private readonly placed = new Map<string, Mesh>()
  private selected: string | null = null
  private hidden = false

  constructor(
    private readonly scene: Scene,
    maxLights: number,
  ) {
    const material = new PBRMaterial('artist-material', scene)
    // A greyish blue: a strong one has no red to reflect, so it would look black in red or amber light.
    material.albedoColor.set(0.28, 0.42, 0.8)
    material.roughness = 0.8
    material.metallic = 0
    material.useGLTFLightFalloff = true
    material.maxSimultaneousLights = maxLights
    this.material = material
    this.figure = this.buildFigure()
  }

  /** The meshes that cast shadows. */
  get casters(): AbstractMesh[] {
    return [...this.placed.values()]
  }

  /** Follows the artists of the open venue. */
  sync(artists: readonly Artist[]) {
    const wanted = new Set(artists.map((a) => a.id))
    for (const [id, mesh] of this.placed) {
      if (wanted.has(id)) continue
      mesh.dispose()
      this.placed.delete(id)
    }
    for (const artist of artists) {
      let mesh = this.placed.get(artist.id)
      if (!mesh) {
        mesh = this.figure.clone(`artist-${artist.id}`)
        mesh.metadata = { artistId: artist.id }
        mesh.isVisible = !this.hidden
        this.placed.set(artist.id, mesh)
      }
      mesh.position.set(...artist.position)
      mesh.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), artist.yaw)
      mesh.scaling.setAll(artist.height / BUILT_HEIGHT)
      mesh.setEnabled(artist.shown)
    }
    this.setSelected(this.selected)
  }

  /** Outlines this artist, or none. */
  setSelected(id: string | null) {
    this.selected = id
    for (const [key, mesh] of this.placed) {
      mesh.renderOutline = key === id
      mesh.outlineColor = new Color3(1, 1, 1)
      mesh.outlineWidth = 0.012
    }
  }

  /** The artists are not drawn, for views where they are in the way. */
  setHidden(hidden: boolean) {
    this.hidden = hidden
    for (const mesh of this.placed.values()) mesh.isVisible = !hidden
  }

  rootOf(id: string): Mesh | undefined {
    return this.placed.get(id)
  }

  /** The artist a mesh stands for; undefined for any other mesh. */
  artistIdOf(mesh: AbstractMesh | null | undefined): string | undefined {
    return (mesh?.metadata as { artistId?: string } | null | undefined)?.artistId
  }

  /** The artist under the pointer, and where on them it points. */
  pickUnderPointer(): PickingInfo | null {
    const { pointerX, pointerY } = this.scene
    const hit = this.scene.pick(pointerX, pointerY, (mesh) => !!this.artistIdOf(mesh) && mesh.isEnabled() && mesh.isVisible)
    return hit?.hit ? hit : null
  }

  dispose() {
    for (const mesh of this.placed.values()) mesh.dispose()
    this.figure.dispose()
    this.material.dispose()
  }

  /** A person standing at ease, feet at the origin, facing +Z: the feet point the way they face. */
  private buildFigure(): Mesh {
    const { scene } = this
    const pieces: Mesh[] = []
    const add = (mesh: Mesh, x: number, y: number, z: number, scale = Vector3.One()) => {
      mesh.position.set(x, y, z)
      mesh.scaling.copyFrom(scale)
      pieces.push(mesh)
    }
    for (const side of [-1, 1]) {
      add(MeshBuilder.CreateSphere('foot', { diameter: 0.1, segments: 8 }, scene), side * 0.11, 0.04, 0.05, new Vector3(1, 0.8, 2.7))
      add(MeshBuilder.CreateCylinder('leg', { height: 0.88, diameterTop: 0.18, diameterBottom: 0.1, tessellation: 16 }, scene), side * 0.1, 0.48, 0)
      const arm = [new Vector3(side * 0.22, 1.42, 0), new Vector3(side * 0.28, 1.13, -0.02), new Vector3(side * 0.27, 0.86, 0.07)]
      pieces.push(MeshBuilder.CreateTube('arm', { path: arm, radius: 0.045, tessellation: 12, cap: Mesh.CAP_ALL }, scene))
      add(MeshBuilder.CreateSphere('hand', { diameter: 0.1, segments: 8 }, scene), side * 0.27, 0.83, 0.08, new Vector3(0.8, 1.3, 1))
    }
    add(MeshBuilder.CreateSphere('hips', { diameter: 0.34, segments: 12 }, scene), 0, 0.94, 0, new Vector3(1, 0.7, 0.62))
    add(
      MeshBuilder.CreateCylinder('torso', { height: 0.5, diameterTop: 0.42, diameterBottom: 0.34, tessellation: 24 }, scene),
      0,
      1.18,
      0,
      new Vector3(1, 1, 0.58),
    )
    add(MeshBuilder.CreateSphere('shoulders', { diameter: 0.5, segments: 12 }, scene), 0, 1.42, 0, new Vector3(1, 0.32, 0.48))
    add(MeshBuilder.CreateCylinder('neck', { height: 0.14, diameter: 0.11, tessellation: 16 }, scene), 0, 1.52, 0)
    add(MeshBuilder.CreateSphere('head', { diameter: 0.21, segments: 16 }, scene), 0, 1.67, 0.01, new Vector3(0.9, 1.24, 1))
    const figure = Mesh.MergeMeshes(pieces, true, true)!
    figure.name = 'artist-figure'
    figure.material = this.material
    figure.setEnabled(false)
    return figure
  }
}
