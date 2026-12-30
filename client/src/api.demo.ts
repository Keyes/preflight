import type { CatalogFile, Venue } from '@preflight/shared'
import preset from '../../samples/demo-club.json'
import modelFile from '../../samples/demo-club.glb?url'

/**
 * Takes the place of api.ts in the demo on the website (see vite.config.ts), which has no server: one venue, the demo club,
 * kept in the page. Nothing leaves the page and nothing is stored, so a reload starts over and no visitor can change what
 * another one sees. What needs the server is refused here, whatever the screen offers.
 */

export const DEMO: boolean = true

export const MODEL_ACCEPT = ''

const venue = {
  ...preset,
  id: 'demo-club',
  status: 'ready',
  sortIndex: 0,
  modelFormat: 'glb',
  createdAt: '',
  updatedAt: '',
} as unknown as Venue // TypeScript reads the positions in a JSON file as number[]; the server's tests check the file

export const listVenues = () => Promise.resolve([venue])

export const modelUrl = () => modelFile

/** The catalog files lie beside the page. An entry in custom.json replaces a library one with the same id, as on the server. */
export async function fetchCatalog(): Promise<CatalogFile> {
  const [library, custom] = await Promise.all(
    ['fixtures.json', 'custom.json'].map(async (name) => {
      const res = await fetch(import.meta.env.BASE_URL + name)
      if (!res.ok) throw new Error(`${name} did not load (${res.status})`)
      return (await res.json()) as CatalogFile
    }),
  )
  const replaced = new Set(custom.fixtures.map((f) => f.id))
  return { ...library, fixtures: [...library.fixtures.filter((f) => !replaced.has(f.id)), ...custom.fixtures] }
}

/** The change is on screen already, and the demo keeps it nowhere else. */
const notKept = () => Promise.resolve(venue)
export const saveViews = notKept
export const saveFixtures = notKept
export const saveCrowd = notKept
export const saveArtists = notKept
export const saveAtmosphere = notKept
export const saveHiddenTags = notKept

const refused = () => Promise.reject(new Error('The demo cannot do this. Download the app for your own venues and tech riders.'))
export const createVenue = refused
export const uploadModel = refused
export const reconvertVenue = refused
export const renameVenue = refused
export const reorderVenues = refused
export const duplicateVenue = refused
export const createDemoVenue = refused
export const appendToVenue = refused
export const deleteVenue = refused
export const getRider = refused
export const uploadRiderPdf = refused
export const putRider = refused
export const deleteRider = refused
export const readRiderPlan = refused
export const riderPlanImage = refused
export const riderDrafts = refused
