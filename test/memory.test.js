// A build must not allocate per node: hundreds of small growths of linear memory each let V8 start
// a full garbage collection, which costs seconds beside a large heap. Memory per triangle shows it
// on every machine: 236 bytes beyond the inputs with shared vectors, 463 with an allocation per node.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBVH, meshOcclusion } from 'aich-lightmap'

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

test('repeated one-shot builds reuse one memory even after rejected indices', t => {
  const { positions, indices } = soup(16384)
  const origin = new Float64Array([-1, -1, 0])
  const up = new Float64Array([0, 0, 1])
  const empty = new Uint32Array()
  const outside = new Uint32Array([0, 1, positions.length / 3])
  const args = [origin, up, up, 1, 0]
  const Instance = WebAssembly.Instance
  const memories = []
  t.after(() => { WebAssembly.Instance = Instance })
  WebAssembly.Instance = function (...args) {
    const instance = new Instance(...args)
    memories.push(instance.exports.memory)
    return instance
  }

  function cycle() {
    assert.equal(meshOcclusion(positions, indices, ...args)[0], 1)
    assert.throws(() => meshOcclusion(positions, outside, ...args), /Index outside positions/)
    assert.equal(meshOcclusion(positions, empty, ...args)[0], 1)
    assert.equal(memories.length, 1)
    return memories[0].buffer.byteLength
  }

  // Give the allocator two passes through the same sequence of buffer sizes before measuring.
  cycle()
  const warmed = cycle()
  for (let i = 0; i < 8; i++) assert.equal(cycle(), warmed)
})
