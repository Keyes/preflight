import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { convertSkp, converterVersion } from './convert.js'

const built = (await converterVersion()) !== ''

test('without the converter, the way to a .glb comes before the way to build it', { skip: built && 'the converter is built here' }, async () => {
  const model = join(tmpdir(), 'preflight-no-such-model')
  await assert.rejects(convertSkp(`${model}.skp`, `${model}.glb`), (err: Error) => {
    assert.match(err.message, /^This app can't open SketchUp files directly\..*GLTF Binary File \(\*\.glb\).*Blender.*converter\/README\.md/s)
    return true
  })
})
