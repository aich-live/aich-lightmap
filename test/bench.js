// Measure batch evaluation including JS/WASM transfers, excluding construction.
// Rotate order after a full warm-up and validate every timed output.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { buildBVH, occlusion } from 'aich-lightmap'
import { build, reference } from './reference.js'
import { typed } from './typed.js'
import { large } from './scenes.js'

console.log(process.version, process.versions.v8, process.arch, cpus()[0].model)
const { positions, indices, args } = large()
const js = build(positions, indices)
const wasm = buildBVH(positions, indices)
const jobs = [
  ['reference', () => reference(js, ...args), []],
  ['typed', () => typed(js, ...args), []],
  ['wasm', () => occlusion(wasm, ...args), []]
]
let expected
for (let round = 0; round <= 5; round++) {
  for (const [, run, times] of jobs) {
    const start = performance.now()
    const output = run()
    const ms = performance.now() - start
    expected ??= Buffer.from(output.buffer)
    assert.deepEqual(Buffer.from(output.buffer), expected)
    if (round) times.push(ms)
  }
  jobs.push(jobs.shift())
}
for (const [name, , times] of jobs) {
  console.log(name, times.sort((a, b) => a - b)[2], 'ms', times)
}
