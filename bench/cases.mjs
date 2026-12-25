// Inputs for the shared performance check of aich-live/.github. The size is the number of triangles.
import { random } from '../test/scenes.js'

/** Separate small triangles spread over a wide site. */
function site(count) {
  const next = random(1)
  const positions = new Float64Array(count * 9)
  for (let i = 0; i < positions.length; i += 9) {
    const at = [next() * 800, next() * 800, next() * 20]
    for (let k = 0; k < 9; k++) positions[i + k] = at[k % 3] + next()
  }
  return { positions, indices: new Uint32Array(count * 3).map((_, i) => i) }
}

/** Two facing sheets of a square grid, a sample above every second triangle, and 24 rays each. */
function sheets(count) {
  const next = random(2)
  const side = Math.round(Math.sqrt(count / 4))
  const mesh = []
  const origins = []
  const normals = []
  for (let i = 0; i < 2 * side * side; i++) {
    const x = i % side / 10
    const y = Math.floor(i / side) % side / 10
    const z = Math.floor(i / (side * side)) / 4 + next() / 100
    mesh.push(x, y, z, x + 0.1, y, z, x, y + 0.1, z, x + 0.1, y, z, x + 0.1, y + 0.1, z, x, y + 0.1, z)
    origins.push(x + 0.03, y + 0.03, z)
    normals.push(0, 0, z < 0.2 ? 1 : -1)
  }
  const rays = Array.from({ length: 24 }, () => {
    const ray = [2 * next() - 1, 2 * next() - 1, next()]
    const length = Math.hypot(...ray)
    return ray.map(value => value / length)
  })
  const [positions, ...rest] = [mesh, origins, normals, rays.flat()].map(list => new Float64Array(list))
  return { positions, indices: new Uint32Array(mesh.length / 3).map((_, i) => i), query: [...rest, 0.3, 0.001] }
}

export default [
  {
    name: 'build a tree',
    size: 200000,
    limits: { bytesPerItem: 400 },
    prepare: ({ buildBVH }, size) => ({ buildBVH, ...site(size) }),
    run: ({ buildBVH, positions, indices }) => buildBVH(positions, indices)
  },
  {
    name: 'query a tree',
    size: 20000,
    limits: { bytesPerItem: 450 },
    prepare({ buildBVH, occlusion }, size) {
      const { positions, indices, query } = sheets(size)
      return { occlusion, tree: buildBVH(positions, indices), query }
    },
    run: ({ occlusion, tree, query }) => occlusion(tree, ...query)
  },
  {
    name: 'build and query',
    size: 5000,
    limits: { bytesPerItem: 640 },
    prepare: ({ meshOcclusion }, size) => ({ meshOcclusion, ...sheets(size) }),
    run: ({ meshOcclusion, positions, indices, query }) => meshOcclusion(positions, indices, ...query)
  }
]
