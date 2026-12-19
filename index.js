// Compile once per realm. A tree owns its instance and its linear memory.
// JS retains no views across calls that can grow that memory.
const url = new URL('./occlusion.wasm', import.meta.url)
const bytes = url.protocol === 'file:'
  ? await (await import('node:fs/promises')).readFile(url)
  : await (await fetch(url)).arrayBuffer()
const module = await WebAssembly.compile(bytes)
const instances = new WeakMap()

function triples(array, type = Float64Array) {
  if (!(array instanceof type) || array.length % 3) throw new TypeError(`Expected ${type.name} triples`)
  if (array.byteLength >= 2 ** 31) throw new RangeError('Buffer too large')
  return array.length / 3
}

function upload(wasm, ...arrays) {
  const length = arrays.reduce((n, a) => n + a.length, 0)
  if (length * 8 >= 2 ** 31) throw new RangeError('Buffer too large')
  const address = wasm.vectors(length / 3) >>> 0
  const view = new Float64Array(wasm.memory.buffer, address, length)
  let offset = 0
  for (const array of arrays) {
    view.set(array, offset)
    offset += array.length
  }
}

function instance() {
  return new WebAssembly.Instance(module, { env: { hypot3: Math.hypot } }).exports
}

function build(wasm, positions, indices) {
  const count = triples(positions)
  triples(indices, Uint32Array)
  upload(wasm, positions)
  const address = wasm.indices(indices.length) >>> 0
  const faces = new Uint32Array(wasm.memory.buffer, address, indices.length)
  faces.set(indices)
  for (let i = 0; i < faces.length; i++) {
    if (faces[i] >= count) throw new RangeError('Index outside positions')
  }
  wasm.build()
}

export function buildBVH(positions, indices) {
  const wasm = instance()
  build(wasm, positions, indices)
  const tree = Object.freeze({})
  instances.set(tree, wasm)
  return tree
}

export function occlusion(tree, origins, normals, rays, radius, bias, floor = NaN) {
  const wasm = instances.get(tree)
  if (!wasm) throw new TypeError('Expected a BVH')
  return evaluate(wasm, origins, normals, rays, radius, bias, floor)
}

function evaluate(wasm, origins, normals, rays, radius, bias, floor) {
  const count = triples(origins)
  if (triples(normals) !== count || !triples(rays)) throw new RangeError('Invalid batch dimensions')
  if (!Number.isFinite(radius) || !Number.isFinite(bias)) throw new RangeError('Expected finite distances')
  upload(wasm, origins, normals, rays)
  const address = wasm.evaluate(count, radius, bias, floor) >>> 0
  return new Float32Array(wasm.memory.buffer, address, count).slice()
}

// One synchronous build and evaluation. Retained BVH handles never share this instance.
let scratch
export function meshOcclusion(positions, indices, origins, normals, rays, radius, bias, floor = NaN) {
  scratch ??= instance()
  build(scratch, positions, indices)
  return evaluate(scratch, origins, normals, rays, radius, bias, floor)
}
