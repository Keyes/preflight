import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkPatch, parsePatchLines } from './patch.js'

// Two records to a line, as a typical printed patch table is laid out (left block, right block). Made-up values.
const LINES = [
  '   Universum 1                    14.03.26 Patch Example Hall - Console Tourpack',
  '#441   1   House<<   Dim   LX1      #431   40   Solo 1   9Ch. SSP, Example Zoom Wash 60   LX1',
  '#511   120   Flash left   4ch.  Flash 2000   LX1      #435   210   Side   2   4Ch. RGBW, Example PAR 25°   LX3',
  '#512   130   Flash right   2ch. (1.rate,2.level)   LX2',
  '#461   60   Mirror ball motor   1ch. (slow is 20%)   LX2/3      #411   300   Profile 1   19Ch., Example Spot 300   LX1',
  '#421   170   Effect LED   4ch. FX-200 (1.level,2.color,3.strobe,4.macro)   LX3',
  '#571   380   Batten 150   Wash   LX2',
]

test('reads both blocks of a line and the table date', () => {
  const { rows, date, issues } = parsePatchLines(LINES)
  assert.equal(rows.length, 9)
  assert.equal(date, '2026-03-14')
  assert.deepEqual(issues, [])
  assert.deepEqual(rows[0], { fixId: '#441', universe: 1, address: 1, name: 'House<<', modeRaw: 'Dim', mode: 'Dim', channels: 1, truss: 'LX1' })
})

test('splits the mode column into mode, fixture and note', () => {
  const by = Object.fromEntries(parsePatchLines(LINES).rows.map((r) => [r.fixId, r]))
  assert.deepEqual([by['#431'].mode, by['#431'].typeHint, by['#431'].channels], ['9Ch. SSP', 'Example Zoom Wash 60', 9])
  assert.deepEqual([by['#511'].mode, by['#511'].typeHint], ['4ch.', 'Flash 2000'])
  assert.deepEqual([by['#512'].mode, by['#512'].typeHint, by['#512'].modeNote], ['2ch.', undefined, '1.rate,2.level'])
  assert.deepEqual([by['#421'].mode, by['#421'].typeHint, by['#421'].modeNote], ['4ch.', 'FX-200', '1.level,2.color,3.strobe,4.macro'])
  assert.deepEqual([by['#411'].mode, by['#411'].typeHint, by['#411'].channels], ['19Ch.', 'Example Spot 300', 19])
  assert.equal(by['#571'].channels, undefined)
})

test('keeps spaces inside a name and a truss like LX2/3', () => {
  const by = Object.fromEntries(parsePatchLines(LINES).rows.map((r) => [r.fixId, r]))
  assert.equal(by['#435'].name, 'Side 2')
  assert.equal(by['#461'].truss, 'LX2/3')
})

test('reports a row it cannot read', () => {
  const { rows, issues } = parsePatchLines(['#9   9   Broken row without a mode'])
  assert.equal(rows.length, 0)
  assert.equal(issues.length, 1)
})

test('checkPatch finds a repeated number and an overlap, and allows one address shared', () => {
  const row = (fixId: string, address: number, channels = 4) => ({ fixId, universe: 1, address, name: fixId, modeRaw: '', mode: '', channels, truss: 'LX1' })
  assert.deepEqual(checkPatch([row('#1', 1), row('#2', 5)]), [])
  assert.deepEqual(checkPatch([row('#1', 1), row('#2', 1)]), [])
  assert.equal(checkPatch([row('#1', 1), row('#2', 3)]).length, 1)
  assert.equal(checkPatch([row('#1', 1), row('#1', 9)]).length, 1)
  assert.equal(checkPatch([row('#1', 510)]).length, 1)
})
