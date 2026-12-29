import { afterEach, expect, test, vi } from 'vitest'
import type * as api from './api'
import * as demo from './api.demo'

// The demo's build puts api.demo.ts in the place of api.ts, so it has to offer the same functions: this line fails the type check when it does not.
const standIn: typeof api = demo

afterEach(() => vi.unstubAllGlobals())

test('the demo has the demo club and nothing else, and sends no change anywhere', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const [venue, ...others] = await standIn.listVenues()
  expect(others).toEqual([])
  expect(venue).toMatchObject({ name: 'Demo club', status: 'ready' })
  expect(venue.fixtures).toHaveLength(18)
  await standIn.saveFixtures(venue.id, [], [])
  await standIn.saveViews(venue.id, [])
  expect(venue.fixtures).toHaveLength(18)
  expect(fetch).not.toHaveBeenCalled()
})

test('the demo refuses uploads, without a request', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const file = new File(['glTF'], 'club.glb')
  await expect(standIn.uploadModel('demo-club', file)).rejects.toThrow('Download the app')
  await expect(standIn.uploadRiderPdf('demo-club', file)).rejects.toThrow('Download the app')
  await expect(standIn.createVenue('Mine')).rejects.toThrow('Download the app')
  expect(fetch).not.toHaveBeenCalled()
})

test('a custom fixture replaces the library one with the same id', async () => {
  const files: Record<string, unknown> = {
    'fixtures.json': {
      importedAt: '2026-01-01',
      fixtures: [
        { id: 'acme/spot', name: 'Library' },
        { id: 'acme/wash', name: 'Wash' },
      ],
    },
    'custom.json': { fixtures: [{ id: 'acme/spot', name: 'Custom' }] },
  }
  vi.stubGlobal('fetch', (url: string) => Promise.resolve(Response.json(files[url.split('/').at(-1)!])))
  const catalog = await standIn.fetchCatalog()
  expect(catalog.importedAt).toBe('2026-01-01')
  expect(catalog.fixtures.map((f) => f.name)).toEqual(['Wash', 'Custom'])
})
