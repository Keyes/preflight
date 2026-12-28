import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import type { CatalogFixture, RiderFile, RiderLamp, RiderPatchRow } from '@preflight/shared'
import { catalogFixtures } from '../services/catalog.js'
import { buildDrafts } from './draft.js'

let catalog: CatalogFixture[]
before(async () => {
  catalog = await catalogFixtures()
})

const row = (fixId: string, name: string, truss: string, extra: Partial<RiderPatchRow> = {}): RiderPatchRow => ({
  fixId,
  universe: 1,
  address: 1,
  name,
  modeRaw: 'Dim',
  mode: 'Dim',
  channels: 1,
  truss,
  ...extra,
})
const lamp = (lampId: string, x: number, y: number, extra: Partial<RiderLamp> = {}): RiderLamp => ({
  lampId,
  fixId: lampId.replace(/\.\d+$/, ''),
  planPx: [x, y],
  ...extra,
})
const similarity = { scale: 0.01, theta: 0, tx: 0, tz: 0 }

const rider: RiderFile = {
  version: 1,
  source: 't.pdf',
  readAt: '',
  patch: {
    rows: [
      row('#431', 'Solo 1', 'LX1', { modeRaw: '9Ch. SSP, Chauvet COLORado 1 Solo', mode: '9Ch. SSP', typeHint: 'Chauvet COLORado 1 Solo', channels: 9 }),
      row('#441', 'ACL side', 'LX1'),
      row('#455', 'Gasse SL low', 'LX3'),
      row('#411', 'Aura 1', 'LX1', { modeRaw: '14Ch., Martin MAC Aura', mode: '14Ch.', typeHint: 'Martin MAC Aura', channels: 14 }),
      row('#471', 'Audience back left', 'LX3'),
      row('#461', 'Mirror ball motor', 'LX2/3'),
      row('#421', 'Sharpy 1', 'LX3', { modeRaw: '16Ch., Clay Paky Sharpy', mode: '16Ch.', typeHint: 'Clay Paky Sharpy', channels: 16 }),
    ],
  },
  plan: {
    page: 2,
    image: { width: 3000, height: 3000 },
    trusses: { LX1: { underside: 4.5 }, LX3: { underside: 5.5 } },
    stage: {
      width: 8,
      depth: 5,
      height: 0.8,
      planPx: [
        [500, 1000],
        [1500, 1000],
      ],
    },
  },
  lamps: [
    lamp('#431', 600, 300, { trussOnPlan: 'LX1' }),
    lamp('#441.1', 700, 300, { trussOnPlan: 'LX1' }),
    lamp('#441.2', 900, 300, { trussOnPlan: 'LX1' }),
    lamp('#455', 520, 900), // on the stage deck, off any truss
    lamp('#411', 800, 320, { trussOnPlan: 'LX1', facingDeg: 180 }),
    lamp('#421', 520, 1400), // off any truss
    lamp('#499', 1000, 1300, { symbol: 'LED Zoom PAR' }), // not in the patch
  ],
  issues: [],
}

test('every patched light becomes a draft with its type, mode, patch, position and orientation', () => {
  const { drafts } = buildDrafts(rider, catalog, { similarity })
  const get = (key: string) => drafts.find((d) => d.key === key)!
  const solo = get('#431')
  assert.equal(solo.status, 'ready')
  assert.equal(solo.profileId, 'chauvet-professional/colorado-1-solo')
  assert.equal(solo.mode, 'SSP')
  assert.deepEqual(solo.patch, { fixId: '#431', universe: 1, address: 1, truss: 'LX1' })
  assert.deepEqual(solo.placement?.position, [6, 4.5, -3])
  assert.equal(solo.placement?.height, 'truss')
  assert.equal(solo.placement?.mount, 'hanging')
  assert.deepEqual(solo.placement?.rotation, [1, 0, 0, 0])
})

test('a number drawn twice gives two lights with their own lamp ids and one patch row', () => {
  const { drafts } = buildDrafts(rider, catalog, { similarity })
  const acl = drafts.filter((d) => d.fixId === '#441')
  assert.deepEqual(
    acl.map((d) => d.name),
    ['ACL side 1', 'ACL side 2'],
  )
  assert.deepEqual(
    acl.map((d) => d.patch?.lampId),
    ['#441.1', '#441.2'],
  )
  assert.ok(acl.every((d) => d.patch?.address === 1))
})

test('off a truss a light hangs from the ceiling, a Gasse light stands on the stage deck, and a moving head ignores the drawn direction', () => {
  const { drafts } = buildDrafts(rider, catalog, { similarity, ceilingHeight: 5.2, standHeight: 1.5 })
  const get = (key: string) => drafts.find((d) => d.key === key)!
  assert.equal(get('#421').placement?.height, 'ceiling')
  assert.equal(get('#421').placement?.position[1], 5.2)
  assert.equal(get('#455').placement?.mount, 'standing')
  assert.equal(get('#455').placement?.position[1], 0.8 + 1.5)
  assert.deepEqual(get('#411').placement?.rotation, [1, 0, 0, 0])
})

test('a light the plan shows and the patch does not needs its type chosen; one the patch has and the plan lacks has no position; a mirror ball is skipped', () => {
  const { drafts, issues } = buildDrafts(rider, catalog, { similarity })
  const get = (key: string) => drafts.find((d) => d.key === key)!
  assert.equal(get('#499').status, 'unmapped')
  assert.equal(get('#499').placement?.height, 'ceiling')
  assert.equal(get('#471').status, 'unplaced')
  assert.equal(get('#471').placement, undefined)
  assert.equal(get('#461').status, 'ignored')
  assert.ok(issues.some((i) => i.includes('#499')))
  assert.ok(issues.some((i) => i.includes('#471')))
})

test('a truss that differs between plan and patch uses the patch height and says so', () => {
  const conflicting = { ...rider, lamps: [lamp('#441.1', 700, 300, { trussOnPlan: 'LX3' })] }
  const d = buildDrafts(conflicting, catalog, { similarity }).drafts.find((x) => x.key === '#441.1')!
  assert.equal(d.placement?.position[1], 4.5)
  assert.ok(d.notes.some((n) => n.includes('LX3') && n.includes('LX1')))
})

test('truss groups list their lights from left to right', () => {
  const { groups } = buildDrafts(rider, catalog, { similarity })
  assert.deepEqual(groups.find((g) => g.name === 'LX1')?.keys, ['#431', '#441.1', '#411', '#441.2'])
})

test('a user override replaces the mapped type', () => {
  const { drafts } = buildDrafts(rider, catalog, { similarity, overrides: { '#441': 'martin/atomic-3000' } })
  assert.ok(drafts.filter((d) => d.fixId === '#441').every((d) => d.profileId === 'martin/atomic-3000'))
})

test("a light the patch lacks is typed by the user's choice, and is then ready", () => {
  const plain = buildDrafts(rider, catalog, { similarity }).drafts.find((d) => d.key === '#499')!
  assert.equal(plain.status, 'unmapped')
  const typed = buildDrafts(rider, catalog, { similarity, overrides: { '#499': 'stairville/mini-stage-par-7x4w-rgbw' } }).drafts.find((d) => d.key === '#499')!
  assert.equal(typed.status, 'ready')
  assert.equal(typed.profileId, 'stairville/mini-stage-par-7x4w-rgbw')
  assert.equal(typed.patch, undefined)
  assert.ok(typed.placement)
  assert.ok(!typed.notes.some((n) => n.startsWith('Choose')))
})
