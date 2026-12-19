// Reuse all vector storage across the batch, including triangle temporaries.
// The hierarchy and slab traversal are shared with the object baseline.
import { blocked } from './reference.js'

const vec = () => new Float64Array(3)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

function cross(out, a, b) {
  out[0] = a[1] * b[2] - a[2] * b[1]
  out[1] = a[2] * b[0] - a[0] * b[2]
  out[2] = a[0] * b[1] - a[1] * b[0]
}

function hit({ dir, origin, p, q, delta, radius, bias }, tri) {
  cross(p, dir, tri.v)
  const det = dot(tri.u, p)
  if (Math.abs(det) < 1e-10) return false
  for (let i = 0; i < 3; i++) delta[i] = origin[i] - tri.a[i]
  const u = dot(delta, p) / det
  if (u < 0 || u > 1) return false
  cross(q, delta, tri.u)
  const v = dot(dir, q) / det
  const t = dot(tri.v, q) / det
  return v >= 0 && u + v <= 1 && t > bias && t < radius
}

export function typed(tree, origins, normals, rays, radius, bias) {
  const out = new Float32Array(origins.length / 3)
  const n = vec()
  const t = vec()
  const b = vec()
  const xAxis = [1, 0, 0]
  const yAxis = [0, 1, 0]
  const ray = { origin: vec(), dir: vec(), inv: vec(), p: vec(), q: vec(), delta: vec(), radius, bias }
  for (let j = 0; j < origins.length; j += 3) {
    for (let i = 0; i < 3; i++) {
      n[i] = normals[j + i]
      ray.origin[i] = origins[j + i] + n[i] * bias
    }
    cross(t, Math.abs(n[1]) > 0.9 ? xAxis : yAxis, n)
    const length = Math.hypot(t[0], t[1], t[2])
    for (let i = 0; i < 3; i++) t[i] /= length
    cross(b, n, t)
    let hits = 0
    for (let k = 0; k < rays.length; k += 3) {
      for (let i = 0; i < 3; i++) {
        ray.dir[i] = rays[k] * t[i] + rays[k + 1] * b[i] + rays[k + 2] * n[i]
        ray.inv[i] = 1 / ray.dir[i]
      }
      if (blocked(tree, tree.root, ray, hit)) hits++
    }
    out[j / 3] = 1 - hits / (rays.length / 3)
  }
  return out
}
