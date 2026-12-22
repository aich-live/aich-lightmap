// Room dimensions are in metres, with Y up. Subdivide the three faces
// facing the camera for shading and keep the reverse faces as blockers.
const oak = [215, 155, 94]
const ash = [243, 201, 144]
const ink = [61, 76, 81]
const jade = [65, 155, 145]
const clay = [215, 99, 66]
const chalk = [248, 239, 216]

function face(mesh, corner, size, axis, front, color) {
  const u = (axis + 1) % 3
  const v = (axis + 2) % 3
  const cols = front ? Math.ceil(size[u] / 0.045) : 1
  const rows = front ? Math.ceil(size[v] / 0.045) : 1
  const normal = [0, 0, 0]
  normal[axis] = 1
  const tint = color.map(channel => channel * [0.76, 1, 0.89][axis])
  const start = mesh.indices.length
  const offset = mesh.origins.length / 3
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= cols; col++) {
      const point = [...corner]
      point[u] += size[u] * col / cols
      point[v] += size[v] * row / rows
      const a = mesh.positions.length / 3
      mesh.positions.push(...point)
      if (front) {
        mesh.origins.push(...point)
        mesh.normals.push(...normal)
      }
      if (row === rows || col === cols) continue
      const b = a + cols + 1
      mesh.indices.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  if (front) mesh.faces.push({ start, end: mesh.indices.length, offset, tint })
}

function stairs(box) {
  for (let i = 0; i < 14; i++) {
    const z = 4.27 - i * 0.29
    const y = (i + 1) * 0.19
    box(0, 0, z, 1.1, y - 0.04, 0.29, chalk)
    box(0, y - 0.04, z, 1.13, 0.04, 0.31, oak)
  }
}

function shelves(box) {
  for (const x of [1.55, 2.95, 4.35]) box(x, 0, 0, 0.06, 2.18, 0.38, ink)
  for (let row = 0; row < 5; row++) {
    const y = row * 0.42 + 0.14
    box(1.61, y - 0.05, 0, 2.74, 0.05, 0.37, ash)
    for (let i = 0; i < 9; i++) {
      const x = (row % 2 ? 3.12 : 1.74) + i * 0.085
      const color = [jade, chalk, ink, clay, ash][(i + row) % 5]
      box(x, y, 0.06, 0.08, 0.23 + (i * 3 % 5) * 0.025, 0.24, color)
    }
    box(row % 2 ? 2 : 3.62, y, 0.04, 0.56, 0.24, 0.3, row % 2 ? clay : jade)
  }
}

function dining(box) {
  function legs(x, z, width, depth, height, side) {
    for (const dx of [0, width - side]) {
      for (const dz of [0, depth - side]) box(x + dx, 0, z + dz, side, height, side, ink)
    }
  }
  legs(2.48, 2.02, 2.14, 0.96, 0.74, 0.09)
  box(2.37, 0.74, 1.93, 2.36, 0.08, 1.14, ash)
  box(3.25, 0.82, 2.32, 0.54, 0.04, 0.36, clay)
  box(3.29, 0.86, 2.36, 0.48, 0.05, 0.31, ink)
  for (const x of [2.76, 3.84]) {
    for (const z of [1.24, 3.21]) {
      legs(x, z, 0.52, 0.52, 0.43, 0.055)
      box(x, 0.43, z, 0.52, 0.07, 0.52, jade)
      const back = z < 2 ? z : z + 0.46
      for (const dx of [0, 0.46]) box(x + dx, 0.5, back, 0.06, 0.26, 0.06, ink)
      box(x, 0.76, back, 0.52, 0.23, 0.06, jade)
    }
  }
}

export function room() {
  const mesh = { positions: [], indices: [], origins: [], normals: [], faces: [] }
  function box(x, y, z, w, h, d, color) {
    const size = [w, h, d]
    for (const axis of [0, 1, 2]) {
      const corner = [x, y, z]
      face(mesh, corner, size, axis, false, color)
      corner[axis] += size[axis]
      face(mesh, corner, size, axis, true, color)
    }
  }
  box(0, -0.12, 0, 6, 0.12, 5, [234, 217, 189])
  box(-0.1, -0.12, 0, 0.1, 2.92, 5, chalk)
  box(-0.1, -0.12, -0.1, 6.1, 2.92, 0.1, [193, 218, 215])
  stairs(box)
  shelves(box)
  dining(box)
  return {
    positions: new Float64Array(mesh.positions),
    indices: new Uint32Array(mesh.indices),
    origins: new Float64Array(mesh.origins),
    normals: new Float64Array(mesh.normals),
    faces: mesh.faces
  }
}
