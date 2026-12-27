import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron, type ElectronApplication, type Page } from '@playwright/test'

// Zips the built app as it goes on the releases page, then tries that zip the way a user would (`npm run release -w desktop`,
// after the build): start it, make a venue and change a setting, replace it with a second copy, and find both still there.

const OUT = fileURLToPath(new URL('../dist/', import.meta.url))
const VERSION = process.env.PREFLIGHT_VERSION?.replace(/^v/, '') || '0.0.0'
const mac = process.platform === 'darwin'
const FOLDER = `preflight-${process.platform}-${process.arch}`
const ZIP = join(OUT, `preflight-${VERSION}-${mac ? 'macos' : 'windows'}-${process.arch}.zip`)
// Windows' own tar writes zips; another one on the PATH (Git's) does not
const WINDOWS_TAR = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')

function zip() {
  // ditto keeps the links inside the .app, which its seal covers
  if (mac) execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', join(OUT, FOLDER), ZIP])
  else execFileSync(WINDOWS_TAR, ['-a', '-cf', ZIP, '-C', OUT, FOLDER])
}

/** Unpacks the zip into a new folder; returns the program in it. */
async function unpack(to: string): Promise<string> {
  await mkdir(to)
  if (mac) execFileSync('/usr/bin/ditto', ['-x', '-k', ZIP, to])
  else execFileSync(WINDOWS_TAR, ['-xf', ZIP, '-C', to])
  return join(to, FOLDER, mac ? 'preflight.app/Contents/MacOS/preflight' : 'preflight.exe')
}

const scratch = await mkdtemp(join(tmpdir(), 'preflight-release-'))
// CI uses the real data folder, which is what an update has to find again. Elsewhere that one holds someone's venues.
const args = process.env.CI ? [] : [`--user-data-dir=${join(scratch, 'data')}`]

/** Starts the app, runs `use` on its page, and quits it. */
async function withApp(executablePath: string, use: (page: Page, app: ElectronApplication) => Promise<void>) {
  const app = await _electron.launch({ executablePath, args, timeout: 60_000 })
  const program = app.process() // Playwright forgets it once the app has closed
  program.stderr?.pipe(process.stderr)
  try {
    const page = await app.firstWindow({ timeout: 60_000 })
    await page.getByText('pre(f)light').first().waitFor()
    await use(page, app)
    await app.close()
  } finally {
    program.kill()
  }
}

const api = (page: Page, path: string) => new URL(`/api${path}`, page.url()).href

const SETTINGS = 'preflight.settings'
/** One page with nothing on it: enough to load the PDF reader, which the server only does for a rider. */
const PDF =
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>'

try {
  await rm(ZIP, { force: true })
  zip()

  let venueId = ''
  await withApp(await unpack(join(scratch, 'old version')), async (page, app) => {
    const info = await app.evaluate(({ app }) => ({ version: app.getVersion(), data: app.getPath('userData') }))
    assert.equal(info.version, VERSION)
    if (process.env.CI) assert.equal(basename(info.data), 'preflight', 'the data folder was renamed: updates would start empty')

    const demo = await page.request.post(api(page, '/venues/demo'))
    assert.ok(demo.ok(), `creating the demo club: ${demo.status()}`)
    venueId = ((await demo.json()) as { id: string }).id
    const rider = await page.request.post(api(page, `/venues/${venueId}/rider`), { data: Buffer.from(PDF) })
    assert.ok(rider.ok(), `reading a rider PDF: ${rider.status()} ${await rider.text()}`)
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ animate: false })), SETTINGS)
  })
  console.log('The app starts, makes the demo club and reads a PDF')

  await rm(join(scratch, 'old version'), { recursive: true, maxRetries: 5, retryDelay: 500 })
  await withApp(await unpack(join(scratch, 'new version')), async (page) => {
    const venues = (await (await page.request.get(api(page, '/venues'))).json()) as { id: string; fixtures?: unknown[] }[]
    assert.equal(venues.find((v) => v.id === venueId)?.fixtures?.length, 18, 'the venue is gone after an update')
    const settings = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SETTINGS)) ?? '{}') as { animate?: boolean }
    assert.equal(settings.animate, false, 'the settings are gone after an update')
  })
  console.log(`An update keeps venues and settings\nReady: ${ZIP}`)
} finally {
  await rm(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
