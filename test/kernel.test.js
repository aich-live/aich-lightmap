// Compare raw Float32 bytes and print a portable fingerprint of the large fixture.
// Import by package name so the same suite runs in an isolated consumer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { buildBVH, meshOcclusion, occlusion } from 'aich-lightmap'
import { build, reference } from './reference.js'
import { typed } from './typed.js'
import { large, random } from './scenes.js'

const f = (...values) => new Float64Array(values)
const forward = f(0, 0, 1)
const one = new Uint32Array([0, 1, 2])

function compare({ positions, indices, args }) {
  const tree = build(positions, indices)
  const expected = reference(tree, ...args)
  const actual = occlusion(buildBVH(positions, indices), ...args)
  assert.ok(actual instanceof Float32Array)
  for (const out of [actual, meshOcclusion(positions, indices, ...args), typed(tree, ...args)]) {
    assert.deepEqual(Buffer.from(out.buffer), Buffer.from(expected.buffer))
  }
  return actual
}

for (const [name, height, x, y, result] of [
  ['at radius', 0.625, 0, 0, 1],
  ['inside radius', 0.625 - Number.EPSILON, 0, 0, 0],
  ['at bias', 0.25, 0, 0, 1],
  ['above bias', 0.25 + Number.EPSILON, 0, 0, 0],
  ['edge', 0.5, 0.5, 0.5, 0],
  ['outside edge', 0.5, 0.5 + Number.EPSILON, 0.5, 1],
  ['parallel outside slab', 0.5, -1, 0, 1]
]) {
  test(name, () => {
    const positions = f(0, 0, height, 1, 0, height, 0, 1, height)
    const args = [f(x, y, 0), forward, f(0, 0, 1, Number.MIN_VALUE, -0, 1), 0.5, 0.125]
    assert.equal(compare({ positions, indices: one, args })[0], result)
  })
}

test('coincident faces, coplanar direction, degenerate triangles and zero normal', () => {
  const positions = f(0, 0, 0, 1, 0, 0, 0, 1, 0)
  const indices = new Uint32Array(300)
  for (let i = 0; i < 150; i += 3) indices.set(one, i)
  const args = [f(0, 0, -0.1, 0, 0, 0, 0, 0, 0), f(...forward, ...forward, 0, 0, 0),
    f(1, 0, 0, 0, 0, 1), 0.3, 0]
  assert.deepEqual(compare({ positions, indices, args }), new Float32Array([0.5, 1, 1]))
})

test('near-parallel determinant threshold', () => {
  for (const z of [1e-10, 1e-10 - 1e-25]) {
    const positions = f(0, 0, z / 4, 1, 0, z / 4, 0, 1, z / 4)
    const args = [f(0, 0, 0), forward, f(1, 0, z), 1, 0]
    assert.equal(compare({ positions, indices: one, args })[0], z === 1e-10 ? 0 : 1)
  }
})

test('seeded indexed scenes and arbitrary frames', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const next = random(seed)
    const data = length => Float64Array.from({ length }, () => next() * 2 - 1)
    const positions = data(150)
    const indices = Uint32Array.from({ length: 240 }, () => Math.floor(next() * 50))
    compare({ positions, indices, args: [data(120), data(120), data(24), 0.7, 0.001] })
  }
})

test('tree reuse, independent results and input validation', () => {
  const positions = f(0, 0, 0.2, 1, 0, 0.2, 0, 1, 0.2)
  const tree = buildBVH(positions, one)
  positions.fill(0)
  const run = radius => occlusion(tree, f(0, 0, 0), forward, forward, radius, 0)
  const first = run(1)
  assert.equal(run(0.1)[0], 1)
  assert.equal(first[0], 0)
  assert.throws(() => buildBVH(f(), one), RangeError)
  assert.throws(() => occlusion(tree, forward, forward, f(), 1, 0), RangeError)
})

test('100000 triangles, 50000 samples, 24 directions', () => {
  const result = compare(large())
  assert.equal(result.length, 50000)
  assert.ok(new Set(result).size > 1)
  const hash = createHash('sha256').update(result).digest('hex')
  assert.equal(hash, '7551d014ab0bf8932786919f636f5901b76508eb11b193c68b33bb872767db89')
})

test('inclusive slab faces and edges with finite and parallel directions', () => {
  const positions = f(0, 0, 0.5, 1, 0, 0.5, 0, 1, 0.5)
  const indices = Uint32Array.from({ length: 96 }, (_, i) => i % 3)
  for (const [x, y] of [[0, 0.25], [0, 0], [1, 0], [0, 1]]) {
    for (const [dx, dy] of [[0, 0], [0.5, 0.5], [-0.5, -0.5]]) {
      const args = [f(x - dx / 2, y - dy / 2, 0), forward, f(dx, dy, 1), 1, 0]
      assert.equal(compare({ positions, indices, args })[0], 0)
    }
  }
})

test('isolated blockers across thousands of tiny leaves', () => {
  const count = 16384
  const positions = new Float64Array(count * 9)
  const indices = Uint32Array.from({ length: count * 3 }, (_, i) => i)
  const origins = new Float64Array(count * 3)
  const normals = new Float64Array(count * 3)
  const width = 1 / 1024
  for (let i = 0; i < count; i++) {
    const x = (i % 128) / 32
    const y = Math.floor(i / 128) / 32
    positions.set([x, y, 0.5, x + width, y, 0.5, x, y + width, 0.5], i * 9)
    origins.set([x - 0.25, y + 0.25, 0], i * 3)
    normals.set(forward, i * 3)
  }
  const args = [origins, normals, f(0.5, -0.5, 1), 1, 0]
  assert.deepEqual(compare({ positions, indices, args }), new Float32Array(count))
})

test('floor uses biased height, inclusive lower tolerance and exclusive radius', () => {
  const tree = buildBVH(f(), new Uint32Array())
  const down = f(0, -1, 0)
  const sample = (y, floor) => occlusion(tree, f(0, y, 0), down, forward, 0.5, 0.125, floor)[0]
  assert.equal(sample(0.5), 1)
  assert.equal(sample(0.5, 0), 0)
  assert.equal(sample(0.625, 0), 1)
  assert.equal(sample(1, 1), 0)
  assert.equal(sample(1 - Number.EPSILON, 1), 1)
})

test('only downward rays in the transformed frame hit the floor', () => {
  const tree = buildBVH(f(), new Uint32Array())
  const rays = f(0, -1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0)
  assert.equal(occlusion(tree, f(0, 0.1, 0), forward, rays, 0.3, 0, 0)[0], 0.75)
})

test('one-shot meshes keep outputs and retained trees independent across rebuilds', () => {
  const positions = f(0, 0, 0.5, 1, 0, 0.5, 0, 1, 0.5)
  const tree = buildBVH(positions, one)
  const args = [f(0, 0, 0), forward, forward, 1, 0]
  const first = meshOcclusion(positions, one, ...args)
  assert.throws(() => meshOcclusion(f(), one, ...args), RangeError)
  assert.equal(meshOcclusion(f(), new Uint32Array(), ...args)[0], 1)
  assert.equal(first[0], 0)
  assert.equal(occlusion(tree, ...args)[0], 0)
})

test('a failed evaluation cannot leak its mesh or overwrite earlier batches', () => {
  const block = f(0, 0, 0.5, 1, 0, 0.5, 0, 1, 0.5)
  const far = f(0, 0, 2, 1, 0, 2, 0, 1, 2)
  const origin = f(0.25, 0.25, 0)
  const args = [origin, forward, forward, 1, 0]
  const retained = buildBVH(block, one)
  const first = meshOcclusion(block, one, ...args)
  const invalid = [
    [origin, f(), forward, 1, 0],
    [origin, forward, f(), 1, 0],
    [origin, forward, forward, NaN, 0],
    [origin, forward, forward, 1, Infinity],
  ]
  for (const batch of invalid) {
    assert.throws(() => meshOcclusion(far, one, ...batch), RangeError)
    assert.deepEqual(meshOcclusion(block, one, ...args), new Float32Array([0]))
    assert.throws(() => meshOcclusion(block, one, ...batch), RangeError)
    assert.deepEqual(meshOcclusion(far, one, ...args), new Float32Array([1]))
    assert.deepEqual(first, new Float32Array([0]))
    assert.deepEqual(occlusion(retained, ...args), first)
  }
})
