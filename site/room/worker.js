// Keep geometry, tree construction, tracing and rasterization off the UI thread.
// Return a plain view first so the room is visible during the first query.
import { room } from './mesh.js'
import { renderer } from './render.js'

function directions(count) {
  const rays = new Float64Array(count * 3)
  for (let i = 0; i < count; i++) {
    const angle = i * Math.PI * (3 - Math.sqrt(5))
    const z = (i + 0.5) / count
    const r = Math.sqrt(1 - z * z)
    rays.set([r * Math.cos(angle), r * Math.sin(angle), z], i * 3)
  }
  return rays
}

function send(image, stats) {
  self.postMessage({ image, ...stats }, [image.data.buffer])
}

async function setup() {
  const mesh = room()
  const draw = renderer(mesh)
  send(draw(), { triangles: mesh.indices.length / 3 })
  const url = '/kernel/index.js'
  const { buildBVH, occlusion } = await import(/* @vite-ignore */ url)
  const tree = buildBVH(mesh.positions, mesh.indices)
  return ({ radius, count }) => {
    const rays = directions(count)
    const start = performance.now()
    const values = occlusion(tree, mesh.origins, mesh.normals, rays, radius, 0.002)
    const elapsed = performance.now() - start
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length
    send(draw(values), { elapsed, mean })
  }
}

let ready
self.onmessage = async ({ data }) => {
  try {
    ready ??= setup()
    const evaluate = await ready
    evaluate(data)
  } catch {
    self.postMessage({ failed: true })
  }
}
