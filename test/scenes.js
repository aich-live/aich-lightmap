// Reproducible inputs without platform trigonometry.
// The large mesh has two facing, slightly irregular sheets.
export function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

export function large() {
  const next = random(93400)
  const positions = new Float64Array(2 * 251 * 101 * 3)
  const indices = new Uint32Array(300000)
  const origins = new Float64Array(150000)
  const normals = new Float64Array(150000)
  let face = 0
  let vertex = 0
  let sample = 0
  for (let layer = 0; layer < 2; layer++) {
    for (let y = 0; y <= 100; y++) {
      for (let x = 0; x <= 250; x++) {
        const p = [x / 10, y / 10, layer / 4 + next() / 100]
        const i = vertex++
        positions.set(p, 3 * i)
        if (x === 250 || y === 100) continue
        indices.set([i, i + 1, i + 251, i + 1, i + 252, i + 251], face)
        face += 6
        origins.set(p, sample)
        normals[sample + 2] = layer ? -1 : 1
        sample += 3
      }
    }
  }
  const rays = new Float64Array(72)
  for (let i = 0; i < rays.length; i += 3) {
    const x = 2 * next() - 1
    const y = 2 * next() - 1
    const z = next()
    const length = Math.sqrt(x * x + y * y + z * z)
    rays.set([x / length, y / length, z / length], i)
  }
  return { positions, indices, args: [origins, normals, rays, 0.3, 0.001] }
}
