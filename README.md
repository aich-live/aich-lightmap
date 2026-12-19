# aich-lightmap

Compute short-range vertex exposure against an indexed triangle mesh. The npm archive includes
a dependency-free Rust kernel compiled to WebAssembly. Consumers need Node 22 or a modern browser
with WebAssembly SIMD128 and ES module support.

Install with `npm install ./aich-lightmap-0.1.0.tgz`. For a browser, serve `index.js` and
`occlusion.wasm` side by side over HTTP and import the module by URL or use an import map.
The module loads the binary with top-level await. Both functions are synchronous after import.

```js
import { buildBVH, occlusion } from 'aich-lightmap'

const positions = new Float64Array([0, 0, 0.2, 1, 0, 0.2, 0, 1, 0.2])
const tree = buildBVH(positions, new Uint32Array([0, 1, 2]))
const origins = new Float64Array([0.25, 0.25, 0, 2, 2, 0])
const normals = new Float64Array([0, 0, 1, 0, 0, 1])
const rays = new Float64Array([0, 0, 1])
const exposure = occlusion(tree, origins, normals, rays, 0.3, 0.001)
// Float32Array [0, 1]
```

## API

- `meshOcclusion(positions, indices, origins, normals, rays, radius, bias, floor?)` builds and
  evaluates one mesh synchronously. Use it when each mesh has one batch. Calls reuse one
  private WASM instance and its high-water memory while rebuilding the tree each time.
- `buildBVH(positions, indices)` snapshots flat XYZ Float64Array positions and zero-based
  Uint32Array triangle triples. Reuse the opaque tree across batches. Drop the handle to let
  the garbage collector reclaim its WASM instance, hierarchy and scratch memory.
- `occlusion(tree, origins, normals, rays, radius, bias, floor?)` takes three flat Float64Array buffers.
  Supply one unit normal per origin and a shared nonempty set of unit hemisphere rays in local
  tangent, bitangent, normal coordinates. Generate directions in the caller with the same math
  library as the reference. Radius, bias and optional floor height use mesh units.
  Omit the floor or pass NaN to disable it. A downward ray also counts as blocked when its
  biased origin is at or above `floor - bias` and its signed distance along the ray to the
  horizontal plane Y = floor is strictly less than the radius.
- The result is an independent Float32Array with one value per origin. Zero means fully blocked.
  One means every ray escaped. Mesh vertices and query points may differ.

## Determinism

The target is the per-vertex ray calculation with no implicit floor. Plane filtering, selection of
ray sets and face-centre recovery belong to the caller. Supply identical finite input bytes and
the same host `Math.hypot` behavior for tangent normalization. Cross-engine differences in that
function or in caller-generated directions can change grazing hits.

The kernel selects the X helper axis when `abs(n.y) > 0.9` and Y otherwise. It shifts the origin
by `normal * bias`, tests slabs inclusively over [0, radius], and treats a non-finite reciprocal
as a parallel component. A two-sided triangle blocks when its absolute determinant is at least
1e-10, its barycentric coordinates include the point (edges included), and
`bias < distance < radius`. Traversal stops at the first blocker. Sibling boxes use two independent SIMD128 f64
lanes. Triangle tests use ordered scalar f64 operations without fast math, reassociation,
fused multiply-add or relaxed SIMD. Only the
final `1 - hits / rayCount` rounds to f32.

## Development

Install the Rust target with `rustup target add wasm32-unknown-unknown`. Run `npm run build`,
then `npm test`. Run `npm pack` after building and `npm run packed` to test the archive in a
temporary consumer. See [benchmarks](docs/benchmark.md) for the fixture and timings.

Licensed under MIT OR Apache-2.0.
