import { execFile } from 'node:child_process'
import { rename, rm, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)

const CONVERTER = fileURLToPath(new URL(`../../../converter/build/skp2glb${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url))

/**
 * Identifies the built converter (size and modification time of the binary), so models converted by an
 * older build are converted again. Empty when the converter has not been built.
 */
export async function converterVersion(): Promise<string> {
  try {
    const info = await stat(CONVERTER)
    return `${info.size}-${Math.round(info.mtimeMs)}`
  } catch {
    return ''
  }
}

/** Shown as it is in the Venues window, so it leads with what works in the downloaded app, which never has the converter. */
const NO_CONVERTER = [
  "This app can't open SketchUp files directly. Export the model as .glb and upload that file instead.",
  'SketchUp Pro or Studio: File > Export > 3D Model, type "GLTF Binary File (*.glb)".',
  'SketchUp Go: export OBJ or FBX, import it in Blender (free), and export glTF Binary (.glb) from there.',
  'Running pre(f)light from source? You can build the converter: see converter/README.md.',
].join('\n')

/** Runs the native skp2glb converter; writes the GLB atomically. */
export async function convertSkp(skp: string, glb: string): Promise<void> {
  const tmp = `${glb}.tmp`
  try {
    await run(CONVERTER, [skp, tmp], { timeout: 120_000, maxBuffer: 1 << 20 })
  } catch (err) {
    await rm(tmp, { force: true })
    const { code, stderr, message } = err as NodeJS.ErrnoException & { stderr?: string }
    throw new Error(code === 'ENOENT' ? NO_CONVERTER : stderr?.trim() || message, { cause: err })
  }
  await rename(tmp, glb)
}
