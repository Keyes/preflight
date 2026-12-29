import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packager } from '@electron/packager'
import { build } from 'esbuild'

// Builds the unsigned desktop app for this machine into desktop/dist/ (run by `npm run build -w desktop`, after the client).

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const OUT = join(ROOT, 'desktop/dist')
/** The release's version tag ("v1.2.3") when a release is built. */
const VERSION = process.env.PREFLIGHT_VERSION?.replace(/^v/, '') || '0.0.0'
const STAGE = join(OUT, 'stage')

/** Copies a file or folder of the repository to the same place in the app. */
const copy = (path: string, filter?: (src: string) => boolean) => cp(join(ROOT, path), join(STAGE, path), { recursive: true, filter })

async function packageJson(path: string) {
  return JSON.parse(await readFile(join(ROOT, path, 'package.json'), 'utf8')) as { version: string }
}

await rm(OUT, { recursive: true, force: true })
await mkdir(STAGE, { recursive: true })

// The server finds the client, catalog and samples relative to its own files, which sit three folders deep
// (server/src/routes/). The app keeps the repository's layout, and the bundle the same depth, so those paths hold.
const main = 'server/dist/desktop/main.js'
await build({
  entryPoints: [join(ROOT, 'desktop/src/main.ts')],
  outfile: join(STAGE, main),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // native code, and a package that loads its own files; both are copied below
  external: ['electron', '@napi-rs/canvas', 'pdfjs-dist'],
  // ws is CommonJS and requires Node's modules, which an ES module bundle has no `require` for
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
})
// the window's preload script, beside it: Electron runs it in a sandbox, which takes CommonJS only
await build({
  entryPoints: [join(ROOT, 'desktop/src/preload.ts')],
  outfile: join(STAGE, 'server/dist/desktop/preload.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron'],
})

const canvasBinary = `node_modules/@napi-rs/canvas-${process.platform}-${process.arch}${process.platform === 'win32' ? '-msvc' : ''}`
await Promise.all([
  copy('LICENSE'),
  copy('client/dist'),
  copy('server/catalog'),
  copy('samples'),
  copy('node_modules/@napi-rs/canvas'),
  copy(canvasBinary),
  copy('node_modules/pdfjs-dist/package.json'),
  copy('node_modules/pdfjs-dist/LICENSE'),
  copy('node_modules/pdfjs-dist/legacy/build', (src) => !src.endsWith('.map')),
])
// Never change this name: Electron names the folder with the user's venues and settings after it, so an update under
// another name would start empty.
await writeFile(join(STAGE, 'package.json'), JSON.stringify({ name: 'preflight', version: VERSION, type: 'module', main }))

const [app] = await packager({
  dir: STAGE,
  out: OUT,
  name: 'preflight',
  appBundleId: 'org.preflight.desktop',
  electronVersion: (await packageJson('node_modules/electron')).version,
  asar: false, // the native canvas module has to be a real file
  prune: false, // the stage holds only what the app needs
})
await rm(STAGE, { recursive: true })
// Packaging changes files that Electron's own seal covers, and macOS calls an app with a broken seal damaged. This seals it
// again without an identity ("-"): the app is still unsigned.
if (process.platform === 'darwin') execFileSync('codesign', ['--force', '--deep', '--sign', '-', join(app, 'preflight.app')], { stdio: 'inherit' })
console.log(`Built ${app}`)
