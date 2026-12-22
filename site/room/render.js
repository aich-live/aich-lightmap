// Orthographic cutaway with a depth buffer. Interpolate the exposure of
// each triangle's three samples before applying the surface colour.
const width = 1200
const height = 1020

function project(points) {
  const projected = []
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i]
    const y = points[i + 1]
    const z = points[i + 2]
    projected.push({
      x: 475 + 140 * (0.8 * x - 0.6 * z),
      y: 350 + 140 * (0.36 * x + 0.48 * z - 0.8 * y),
      depth: 0.48 * x + 0.6 * y + 0.64 * z
    })
  }
  return projected
}

function triangle(frame, a, b, c, tint) {
  const bx = b.x - a.x
  const by = b.y - a.y
  const cx = c.x - a.x
  const cy = c.y - a.y
  const det = bx * cy - by * cx
  const left = Math.ceil(Math.min(a.x, b.x, c.x))
  const right = Math.max(a.x, b.x, c.x)
  const top = Math.ceil(Math.min(a.y, b.y, c.y))
  const bottom = Math.max(a.y, b.y, c.y)
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const u = ((x - a.x) * cy - (y - a.y) * cx) / det
      const v = ((y - a.y) * bx - (x - a.x) * by) / det
      const w = 1 - u - v
      if (Math.min(u, v, w) < -1e-8) continue
      const depth = w * a.depth + u * b.depth + v * c.depth
      const pixel = y * width + x
      if (depth <= frame.depth[pixel]) continue
      frame.depth[pixel] = depth
      const light = 0.19 + 0.81 * (w * a.value + u * b.value + v * c.value)
      const at = pixel * 4
      frame.data[at] = tint[0] * light
      frame.data[at + 1] = tint[1] * light
      frame.data[at + 2] = tint[2] * light
      frame.data[at + 3] = 255
    }
  }
}

export function renderer({ origins, faces, indices }) {
  const points = project(origins)
  const depth = new Float32Array(width * height)
  return values => {
    const data = new Uint8ClampedArray(width * height * 4)
    const frame = { depth, data }
    depth.fill(-Infinity)
    points.forEach((point, i) => {
      point.value = values ? values[i] : 1
    })
    for (const { start, end, offset, tint } of faces) {
      const shift = offset - indices[start]
      for (let i = start; i < end; i += 3) {
        const a = points[indices[i] + shift]
        const b = points[indices[i + 1] + shift]
        const c = points[indices[i + 2] + shift]
        triangle(frame, a, b, c, tint)
      }
    }
    return new ImageData(data, width, height)
  }
}
