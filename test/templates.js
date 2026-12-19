// Run from the typed aich checkout with node --import tsx.
// Arguments are the dump directory, original occlusion.ts and unpacked module entry (absolute paths).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'

const [root, original, entry] = process.argv.slice(2)
const wasm = await import(entry)
const directory = resolve('packages/model/src/lightmap')
async function caster(path, marker, extra) {
  const source = readFileSync(path, 'utf8')
  const end = source.indexOf(marker)
  assert(end > 0)
  const file = directory + '/replay-' + process.pid + extra.length + '.ts'
  const code = source.slice(0, end) + '  return caster;\n}\nexport { vertexOcclusion' + extra + ' };\n'
  writeFileSync(file, code, { flag: 'wx' })
  try {
    return await import(file)
  } finally {
    unlinkSync(file)
  }
}
const verifyOnly = original === '-'
const ref = verifyOnly ? null
  : await caster(original, '  const values = Array.from', ', point, RADIUS_M, BIAS_M')
const typed = verifyOnly ? null : await caster(directory + '/occlusion.ts', '  const values = new Array', '')

function parse(file) {
  const data = readFileSync(root + '/' + file)
  assert.equal(data.toString('ascii', 0, 4), 'OCC1')
  let offset = 8
  function take(Type, n) {
    const start = data.byteOffset + offset
    offset += n * Type.BYTES_PER_ELEMENT
    return new Type(data.buffer.slice(start, data.byteOffset + offset))
  }
  const meshes = Array.from({ length: data.readUInt32LE(4) }, () => {
    const [v, t, q, r] = take(Uint32Array, 4)
    const [radius, bias, floor] = take(Float64Array, 3)
    const p = take(Float64Array, v * 3)
    const indices = take(Uint32Array, t * 3)
    const origins = take(Float64Array, q * 3)
    const normals = take(Float64Array, q * 3)
    const rays = take(Float64Array, r * 3)
    const expected = take(Float32Array, q)
    const height = Number.isNaN(floor) ? undefined : floor
    const mesh = { p, indices, origins, normals, rays, radius, bias, height, expected }
    if (verifyOnly) return mesh
    assert.equal(radius, ref.RADIUS_M)
    assert.equal(bias, ref.BIAS_M)
    const tree = ref.furnishingOcclusion(Array.from(p), [], Array.from(indices))
    const directions = Array.from({ length: r }, (_, i) => ref.point(rays, i))
    const values = Float32Array.from(expected, (_, i) =>
      ref.vertexOcclusion(ref.point(origins, i), ref.point(normals, i), tree, directions, height))
    check(values, expected)
    return mesh
  })
  assert.equal(offset, data.length)
  return meshes
}

function check(out, expected) {
  assert(Buffer.from(out.buffer, out.byteOffset, out.byteLength).equals(Buffer.from(expected.buffer)))
}

function js({ p, indices, origins, normals, rays, height }) {
  const c = typed.furnishingOcclusion(p, [], indices, undefined, height)
  c.rays = rays
  const out = new Float32Array(origins.length / 3)
  for (let i = 0; i < origins.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      c.point[k] = origins[i + k]
      c.normal[k] = normals[i + k]
    }
    out[i / 3] = typed.vertexOcclusion(c)
  }
  return out
}

function kernel({ p, indices, origins, normals, rays, radius, bias, height }) {
  if (wasm.meshOcclusion) return wasm.meshOcclusion(p, indices, origins, normals, rays, radius, bias, height)
  return wasm.occlusion(wasm.buildBVH(p, indices), origins, normals, rays, radius, bias, height)
}

function profile(m) {
  const start = performance.now()
  const tree = wasm.buildBVH(m.p, m.indices)
  const middle = performance.now()
  const out = wasm.occlusion(tree, m.origins, m.normals, m.rays, m.radius, m.bias, m.height)
  const end = performance.now()
  check(out, m.expected)
  return [middle - start, end - middle]
}

const median = a => [...a].sort((a, b) => a - b)[1]
const files = readdirSync(root).filter(f => f.endsWith('.occlusion.bin')).sort()
assert.equal(files.length, 32)
const scenes = files.map(parse)
const meshes = scenes.flat()
const count = meshes.reduce((n, m) => n + m.expected.length, 0)
assert.equal(meshes.length, 1651)
assert.equal(count, 419632)
if (verifyOnly) {
  for (const mesh of meshes) check(kernel(mesh), mesh.expected)
  console.log(process.arch, 'verified queries', count)
  process.exit(0)
}
const totals = [[0, 0, 0], [0, 0, 0]]
const components = [[0, 0, 0], [0, 0, 0]]
for (const [index, meshes] of scenes.entries()) {
  const times = [[], []]
  for (let round = -1; round < 3; round++) {
    for (const k of (round + index) % 2 ? [0, 1] : [1, 0]) {
      const fn = k ? kernel : js
      const start = performance.now()
      const outputs = meshes.map(fn)
      const elapsed = performance.now() - start
      outputs.forEach((out, i) => check(out, meshes[i].expected))
      if (round < 0) continue
      totals[k][round] += elapsed
      times[k].push(elapsed)
    }
  }
  console.log(files[index].split('.occlusion')[0], meshes.length, ...times.map(median))
}
console.log('totals', totals, totals.map(median))
if (!wasm.meshOcclusion) {
  for (let i = 0; i < 3; i++) {
    for (const mesh of meshes) profile(mesh).forEach((ms, k) => components[k][i] += ms)
  }
  console.log('build/query', components.map(median))
}
