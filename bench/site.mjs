// Repeat the two-sheet comparison with the current package and reference.
// Keep validation, tree construction and the warm-up outside the medians.
import assert from 'node:assert/strict'
import { cpus, release } from 'node:os'
import { buildBVH, occlusion } from 'aich-lightmap'
import { build, reference } from '../test/reference.js'
import { large } from '../test/scenes.js'

const { positions, indices, args } = large()
const js = build(positions, indices)
const wasm = buildBVH(positions, indices)
const jobs = [
  { run: () => reference(js, ...args), times: [] },
  { run: () => occlusion(wasm, ...args), times: [] }
]

let expected
for (let round = 0; round <= 5; round++) {
  for (const { run, times } of jobs) {
    const start = performance.now()
    const result = run()
    const elapsed = performance.now() - start
    assert.equal(result.byteLength, 200000)
    const bytes = Buffer.from(result.buffer, result.byteOffset, result.byteLength)
    expected ??= Buffer.from(bytes)
    assert.deepEqual(bytes, expected)
    if (round) times.push(elapsed)
  }
  jobs.reverse()
}

const [referenceMs, wasmMs] = jobs.map(({ times }) => times.sort((a, b) => a - b)[2].toFixed(2))
const machine = `${cpus()[0].model}, ${process.platform} ${release()} ${process.arch}`
const runtime = `Node.js ${process.version}, V8 ${process.versions.v8}`
console.log(`| Run | Reference JS | aich-lightmap |
| --- | ---: | ---: |
| Current | ${referenceMs} ms | ${wasmMs} ms |

Current run on ${machine} with ${runtime}.
Medians of five batches after one warm-up, alternating order. All output bytes matched.`)
