// A build must not allocate per node: hundreds of small growths of linear memory each let V8 start
// a full garbage collection, which costs seconds beside a large heap. Memory per triangle shows it
// on every machine: 236 bytes beyond the inputs with shared vectors, 463 with an allocation per node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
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

test('a large build keeps its memory per triangle low', t => {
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
  buildBVH(positions, indices)
  const extra = memory.buffer.byteLength - positions.byteLength - indices.byteLength
  assert.ok(extra / count < 320, `${extra / count} bytes a triangle beyond the inputs`)
})
