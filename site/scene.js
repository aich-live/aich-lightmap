// Sample pixel centres on the XY plane, facing positive Z.
// A disk of slopes gives a repeatable set of unit directions.
export const width = 128
export const height = 80

export function samplePanel({ buildBVH, occlusion }) {
  const panel = new Float64Array([
    -0.3, -0.3, 0.2, 0.3, -0.3, 0.2, 0.3, 0.3, 0.2, -0.3, 0.3, 0.2,
  ])
  const tree = buildBVH(panel, new Uint32Array([0, 1, 2, 0, 2, 3]))
  const points = new Float64Array(width * height * 3)
  const normals = new Float64Array(points.length)
  for (let i = 0; i < width * height; i++) {
    points[3 * i] = (2 * (i % width) + 1 - width) / width
    points[3 * i + 1] = (height - 1 - 2 * Math.floor(i / width)) / width
    normals[3 * i + 2] = 1
  }
  const directions = []
  for (let x = -4; x <= 4; x++) {
    for (let y = -4; y <= 4; y++) {
      if (x * x + y * y > 16) continue
      const length = Math.hypot(x, y, 4)
      directions.push(x / length, y / length, 4 / length)
    }
  }
  const rays = new Float64Array(directions)
  return radius => occlusion(tree, points, normals, rays, radius, 0.001)
}
