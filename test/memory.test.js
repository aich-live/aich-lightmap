// A build must grow linear memory a few times, not once per node.
// V8 in Node 22 answers growth with full collections, which cost seconds on a large heap.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerformanceObserver, constants } from 'node:perf_hooks'
import { setTimeout } from 'node:timers/promises'
import { buildBVH } from 'aich-lightmap'

function soup(count) {
  let seed = 1
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const positions = new Float64Array(count * 9)
  for (let i = 0; i < positions.length; i += 9) {
    const at = [next() * 800, next() * 800, next() * 20]
    for (let k = 0; k < 9; k++) positions[i + k] = at[k % 3] + next()
  }
  const indices = new Uint32Array(count * 3)
  for (let i = 0; i < indices.length; i++) indices[i] = i
  return { positions, indices }
}

test('a large build reserves memory in few steps', async t => {
  const count = 200000
  const { positions, indices } = soup(count)
  const Instance = WebAssembly.Instance
  t.after(() => { WebAssembly.Instance = Instance })
  let memory
  WebAssembly.Instance = function (...args) {
    const instance = new Instance(...args)
    memory = instance.exports.memory
    return instance
  }
  let collections = 0
  const observer = new PerformanceObserver(list => {
    for (const { detail } of list.getEntries()) {
      if (detail.kind === constants.NODE_PERFORMANCE_GC_MAJOR) collections++
    }
  })
  observer.observe({ entryTypes: ['gc'] })
  t.after(() => observer.disconnect())
  buildBVH(positions, indices)
  await setTimeout(50)
  const extra = memory.buffer.byteLength - positions.byteLength - indices.byteLength
  assert.ok(extra / count < 320, `${extra / count} bytes a triangle beyond the inputs`)
  assert.ok(collections < 30, `${collections} full collections`)
})
