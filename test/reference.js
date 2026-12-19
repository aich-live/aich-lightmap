// Direct JS baseline for indexed geometry and caller-provided local directions.
// Both JS implementations traverse the same partition and triangle order.
const axes = [0, 1, 2]
const point = (a, i) => axes.map(k => a[3 * i + k])
const sub = (a, b) => axes.map(i => a[i] - b[i])
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
]

function hierarchy(boxes, order, start, end) {
  const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  for (let j = start; j < end; j++) {
    const offset = order[j] * 6
    for (const i of axes) {
      bounds[i] = Math.min(bounds[i], boxes[offset + i])
      bounds[i + 3] = Math.max(bounds[i + 3], boxes[offset + i + 3])
    }
  }
  const node = { bounds, start, end }
  if (end - start <= 8) return node
  const sizes = axes.map(i => bounds[i + 3] - bounds[i])
  const axis = sizes.indexOf(Math.max(...sizes))
  const pivot = bounds[axis] + bounds[axis + 3]
  let middle = start
  for (let j = start; j < end; j++) {
    const at = order[j] * 6 + axis
    if (boxes[at] + boxes[at + 3] >= pivot) continue
    const tmp = order[middle]
    order[middle++] = order[j]
    order[j] = tmp
  }
  if (Math.min(middle - start, end - middle) < (end - start) / 8) {
    middle = start + Math.floor((end - start) / 2)
  }
  node.left = hierarchy(boxes, order, start, middle)
  node.right = hierarchy(boxes, order, middle, end)
  if (node.right.bounds[2] < node.left.bounds[2]) {
    [node.left, node.right] = [node.right, node.left]
  }
  return node
}

export function build(positions, indices) {
  const boxes = new Float64Array(indices.length * 2)
  const order = Uint32Array.from({ length: indices.length / 3 }, (_, i) => i)
  const triangles = Array.from(order, j => {
    const [a, b, c] = axes.map(i => point(positions, indices[3 * j + i]))
    for (const i of axes) {
      boxes[6 * j + i] = Math.min(a[i], b[i], c[i])
      boxes[6 * j + i + 3] = Math.max(a[i], b[i], c[i])
    }
    return { a, u: sub(b, a), v: sub(c, a) }
  })
  return { triangles, order, root: hierarchy(boxes, order, 0, order.length) }
}

function hit(ray, tri) {
  const p = cross(ray.dir, tri.v)
  const det = dot(tri.u, p)
  if (Math.abs(det) < 1e-10) return false
  const delta = sub(ray.origin, tri.a)
  const u = dot(delta, p) / det
  if (u < 0 || u > 1) return false
  const q = cross(delta, tri.u)
  const v = dot(ray.dir, q) / det
  const t = dot(tri.v, q) / det
  return v >= 0 && u + v <= 1 && t > ray.bias && t < ray.radius
}

export function blocked(tree, node, ray, intersects) {
  const b = node.bounds
  let near = 0
  let far = ray.radius
  for (let i = 0; i < 3; i++) {
    const start = ray.origin[i]
    const inv = ray.inv[i]
    if (!Number.isFinite(inv)) {
      if (start < b[i] || start > b[i + 3]) return false
      continue
    }
    const x = (b[i] - start) * inv
    const y = (b[i + 3] - start) * inv
    near = Math.max(near, Math.min(x, y))
    far = Math.min(far, Math.max(x, y))
    if (far < near) return false
  }
  if (node.left) {
    return blocked(tree, node.left, ray, intersects) || blocked(tree, node.right, ray, intersects)
  }
  for (let i = node.start; i < node.end; i++) {
    if (intersects(ray, tree.triangles[tree.order[i]])) return true
  }
  return false
}

export function reference(tree, origins, normals, rays, radius, bias) {
  const samples = Array.from({ length: rays.length / 3 }, (_, i) => point(rays, i))
  return Float32Array.from({ length: origins.length / 3 }, (_, i) => {
    const n = point(normals, i)
    const side = cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n)
    const length = Math.hypot(...side)
    const tangent = side.map(x => x / length)
    const bitangent = cross(n, tangent)
    const origin = point(origins, i).map((x, k) => x + n[k] * bias)
    let hits = 0
    for (const [x, y, z] of samples) {
      const dir = n.map((v, k) => x * tangent[k] + y * bitangent[k] + z * v)
      const inv = dir.map(v => 1 / v)
      if (blocked(tree, tree.root, { origin, dir, inv, radius, bias }, hit)) hits++
    }
    return 1 - hits / samples.length
  })
}
