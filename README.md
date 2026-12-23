# aich-lightmap

Compute the fraction of short rays that escape an indexed triangle mesh at each sample point.

[![CI](https://github.com/aich-live/aich-lightmap/actions/workflows/ci.yml/badge.svg)][ci]
[![npm](https://img.shields.io/npm/v/aich-lightmap)](https://www.npmjs.com/package/aich-lightmap)
[![License](https://img.shields.io/badge/license-MIT_OR_Apache--2.0-blue)](#license)

[![Furnished corner with baked contact shading under stairs, shelves and chairs](https://raw.githubusercontent.com/aich-live/aich-lightmap/main/docs/demo.webp)](https://lightmap.aich.live)

**[Live demo](https://lightmap.aich.live)** · [Guide](https://lightmap.aich.live/guide) · [Examples](https://lightmap.aich.live/examples) · [API](https://lightmap.aich.live/api) · [Validation](https://lightmap.aich.live/validation)

**Speed:** 1.2 million rays against 100,000 triangles in 0.82 s, 8 times as fast as the JavaScript reference. [Conditions and more figures](#performance)

## Why use it

<!-- #region why -->
- **Adjust shading without rebuilding the mesh index.** Reuse one bounding volume hierarchy
  (BVH) when changing the ray radius, directions or sample points.
- **Sample between vertices.** Supply positions and normals independently of the mesh to
  shade a grid or a face centre without adding triangles.
- **Use thin panels as blockers.** Rays hit either side of a triangle, so a shelf can
  block rays from above and below with a single layer of faces.
- **Add a floor by height.** Set a Y coordinate to include a horizontal plane without
  extending the mesh.

Exposure is the fraction of rays that escape. It does not model reflected light or transmission.
<!-- #endregion why -->

Choose one length unit for all geometry and distances. Exposure is dimensionless.

## Performance

<!-- #region performance -->
Median time to query 50,000 points with 24 rays each on two facing sheets of 100,000
triangles in total. The JavaScript reference and WebAssembly are checked byte for byte.

| Run | Reference JS | aich-lightmap |
| --- | ---: | ---: |
| Original | 7,247.82 ms | 2,091.40 ms |
| Current | 6,551 ms | 819 ms |

The original run used an Intel Xeon Platinum 8255C at 2.50 GHz on Linux x86_64 with
Node.js v22.23.3 and V8 12.4.254.21-node.57. It rotated three implementations,
including a JavaScript variant with typed scratch space.
The current run alternates the two shown above on Intel Xeon Platinum 8255C at 2.50 GHz (Linux x64) with Node.js v22.23.3.

Each run uses seed 93400, radius 0.3 and bias 0.001. After one warm-up per implementation,
five timed batches reuse each tree. Times include output allocation and WebAssembly
transfers but exclude compilation, tree construction and byte comparisons.
<!-- #endregion performance -->

See the [benchmark notes][bench] for the original run and subsequent kernel revisions.

## Install

Run `npm install aich-lightmap`. Use Node.js 22+ on Linux, macOS or Windows, or a browser with
ES modules, top-level await and WebAssembly SIMD128. For direct browser imports, serve `index.js`
and `occlusion.wasm` together over HTTP and map the package name to the module URL.

## Quick start

<!-- #region quick -->
Sample two points below a triangle at Z = 0.2 m. Only the first ray crosses its footprint.

```js
import { buildBVH, occlusion } from 'aich-lightmap'

const positions = new Float64Array([0, 0, 0.2, 1, 0, 0.2, 0, 1, 0.2])
const tree = buildBVH(positions, new Uint32Array([0, 1, 2]))
const origins = new Float64Array([0.25, 0.25, 0, 2, 2, 0])
const normals = new Float64Array([0, 0, 1, 0, 0, 1])
const rays = new Float64Array([0, 0, 1])
const exposure = occlusion(tree, origins, normals, rays, 0.3, 0.001)
console.log(...exposure)
```

```text
0 1
```
<!-- #endregion quick -->

## API

<!-- #region api -->
Import loads the Wasm module. All three functions then run synchronously.
Use flat arrays of triples. The tables use m for any consistent length unit.

### buildBVH

```
buildBVH(positions, indices)
```

| Parameter | Unit | Meaning |
| --- | --- | --- |
| positions | m | Float64Array of XYZ vertices |
| indices | index | Uint32Array of zero-based triangle vertex indices |

Returns an opaque snapshot. Drop the handle to let the garbage collector reclaim its Wasm instance.
Wrong array types or incomplete triples throw `TypeError`. Out-of-bounds indices or buffers of
2 GiB or more throw `RangeError`.

### occlusion

```
occlusion(tree, origins, normals, rays, radius, bias, floor = NaN)
```

| Parameter | Unit | Meaning |
| --- | --- | --- |
| tree | — | Handle from buildBVH |
| origins | m | Float64Array of XYZ samples, independent of mesh vertices |
| normals | unit vector | Float64Array of one XYZ normal per sample |
| rays | unit vector | Nonempty Float64Array in tangent, bitangent, normal coordinates |
| radius | m | Exclusive upper distance from the shifted origin |
| bias | m | Normal shift and exclusive lower distance for triangle hits |
| floor | m | Optional Y plane, disabled by NaN |

Returns an independent `Float32Array` of exposure values in sample order. Zero means fully
blocked and one means fully exposed. Invalid handles, wrong array types or incomplete triples
throw `TypeError`. Mismatched sample counts, empty rays, nonfinite radius or bias, and batch
buffers totalling 2 GiB or more throw `RangeError`.

### meshOcclusion

```
meshOcclusion(positions, indices, origins, normals, rays, radius, bias, floor = NaN)
```

| Parameter | Unit | Meaning |
| --- | --- | --- |
| positions | m | Float64Array of XYZ vertices |
| indices | index | Uint32Array of triangle triples |
| origins | m | Float64Array of XYZ samples |
| normals | unit vector | Float64Array of XYZ normals |
| rays | unit vector | Float64Array of local hemisphere directions |
| radius | m | Maximum ray distance |
| bias | m | Normal shift and minimum triangle distance |
| floor | m | Optional floor height |

Returns the same independent `Float32Array` as building then querying, with both sets of
input errors. Each call rebuilds the tree and reuses a private Wasm instance and its peak memory.
<!-- #endregion api -->

## Worked examples

<!-- #region worked -->
### A screen at the range limit

The screen is 0.625 m away. Shifting the sample by 0.125 m leaves exactly 0.5 m.
The hit is excluded at that radius and included at 0.51 m.

```js
import { buildBVH, occlusion } from 'aich-lightmap'

const vertices = new Float64Array([0, 0, 0.625, 1, 0, 0.625, 0, 1, 0.625])
const tree = buildBVH(vertices, new Uint32Array([0, 1, 2]))
const sample = new Float64Array([0.25, 0.25, 0])
const forward = new Float64Array([0, 0, 1])
for (const radius of [0.5, 0.51]) {
  console.log(occlusion(tree, sample, forward, forward, radius, 0.125)[0])
}
```

```text
1
0
```

### The underside of a panel

A downward sample sits 0.25 m above a floor. The vertical ray reaches it in 0.25 m.
The slanted ray needs 0.25 / 0.6 ≈ 0.417 m, beyond the 0.3 m radius. One of two rays escapes.

```js
import { meshOcclusion } from 'aich-lightmap'

const sample = new Float64Array([0, 0.25, 0])
const down = new Float64Array([0, -1, 0])
const rays = new Float64Array([0, 0, 1, 0.8, 0, 0.6])
const result = meshOcclusion(new Float64Array(), new Uint32Array(), sample, down, rays, 0.3, 0, 0)
console.log(result[0])
```

```text
0.5
```
<!-- #endregion worked -->

## Validation

<!-- #region validation -->
The [kernel tests][tests] compare Float32 bytes against a [JavaScript reference][reference].
They check triangle edges, strict distance bounds, floor intersections and seeded scenes.
The large fixture uses 100,000 triangles, 50,000 samples and 24 directions.
The [example runner][runner] checks all three printed results against the geometry above.
<!-- #endregion validation -->

## Limits

<!-- #region limits -->
Supply finite coordinates, unit normals and unit rays. The kernel does not validate normalization,
choose directions, filter planes or recover face centres. Exposure weights each direction equally.
It does not model reflected light or material transmission.

A downward ray hits the optional floor when its shifted origin is at or above `floor - bias`
and the signed ray distance to Y = floor is strictly less than the radius.
<!-- #endregion limits -->

## Determinism and platforms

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

Install the Rust target with `rustup target add wasm32-unknown-unknown`. Run `npm ci`, then `npm test`.
The test command builds Wasm first. Use `npm run build` for a standalone build.
Run just the examples with `node --test test/examples.mjs`. Use `npm pack` and `npm run packed`
to test an isolated installation. See the [benchmarks][bench] for timings.
After building, run `node bench/site.mjs` for the two-sheet comparison.
Use `npm run site:dev` for a preview or `npm run site:build` for static output.

## License

Copyright © 2026 aich-live contributors. MIT OR Apache-2.0.
The package includes the JavaScript interface and a dependency-free Rust kernel compiled to Wasm.

<!-- #region sources -->
[ci]: https://github.com/aich-live/aich-lightmap/actions/workflows/ci.yml
[tests]: https://github.com/aich-live/aich-lightmap/blob/main/test/kernel.test.js
[reference]: https://github.com/aich-live/aich-lightmap/blob/main/test/reference.js
[runner]: https://github.com/aich-live/aich-lightmap/blob/main/test/examples.mjs
[bench]: https://github.com/aich-live/aich-lightmap/blob/main/docs/benchmark.md
<!-- #endregion sources -->
