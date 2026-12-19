# Short-range exposure benchmark

Linux x86_64, Intel Xeon Platinum 8255C at 2.50 GHz. Node v22.23.3, V8 12.4.254.21-node.57,
npm 10.9.9, rustc 1.100.0 (0ef1bc386 2026-11-09), release build for wasm32-unknown-unknown.

| Implementation | Median ms | Min–max ms |
| --- | ---: | ---: |
| Reference JS | 7247.82 | 7106.79–8320.13 |
| JS with Float64Array scratch | 4585.01 | 4350.62–4809.37 |
| WASM including transfers | 2091.40 | 2054.01–2197.81 |

Run `npm run build` and `npm run bench` in the checkout. To time the installed archive,
run `npm pack` after building, then `npm run packed -- --bench`.

The measurement used the checkout. Two facing sheets of 250 × 100 cells give 100,000
triangles. The fixture queries 50,000 vertices with 24 shared directions each, radius 0.3
and bias 0.001. Seed 93400 controls height variation and ray generation. Both JS versions
share a BVH. Each implementation reuses its tree. Times exclude setup and compilation,
include output allocation, and use performance.now(). One full warm-up per implementation
precedes five measured rounds with rotating order. Every result is byte-checked outside
the timed interval. Timings describe this scene and host only.

The 200,000 output bytes on x86_64 have SHA-256
`7551d014ab0bf8932786919f636f5901b76508eb11b193c68b33bb872767db89`.
The packed test checks this fingerprint as well as direct byte equality with both JS versions.
Native arm64 verification remains pending. The CI matrix runs the same archive on each platform.

## Round two

The new build keeps the original partition through leaf creation. It then groups whole leaves
with a 12-bin surface area heuristic (SAH) and stores sibling bounds together in a flat vector
in WASM linear memory. A second vector holds contiguous triangles. Each internal node tests
both children in independent SIMD128 lanes. Parallel components use the scalar slab path.

This preserves the original candidate set up to any-hit termination. A new ancestor encloses
each original leaf beneath it. For a fixed finite reciprocal, subtraction and multiplication
are monotone in each slab endpoint (with order reversed for a negative reciprocal). Widening a
slab therefore cannot shorten the accepted interval. Parallel containment is inclusive too.
The same reasoning applies to the original ancestors. Testing the unchanged leaf boxes avoids
introducing tighter culls even when the triangle and slab calculations round differently.
The triangle operation sequence and strict distance comparisons are unchanged.

### Component measurements

Each row below used one warm-up and three timed batches on the same fixture. Every batch
matched the pinned digest. The first group changes one thing at a time from the original WASM.
Small differences are within run-to-run variation.

| Original kernel variant | Median ms |
| --- | ---: |
| Unchanged | 2128 |
| Recalculate both edges per intersection | 2131 |
| Recompute the frame per ray | 2361 |
| Continue after a hit | 2244 |
| Remove radius limit from slabs only | 3265 |
| Raise leaf capacity from 8 to 16 | 2202 |

| Flat sibling pairs, exploratory build | Median ms |
| --- | ---: |
| Halve the ordered leaf list, fixed stack | 1429 |
| Binned SAH, fixed stack | 945 |
| Binned SAH, recursive traversal | 733 |

The exploratory builds used SIMD comparison-based min/max for slab selection. The release
uses strict IEEE min/max, including signed-zero handling. Only the release timings below
count toward the thresholds. The selected split keeps at most three quarters of the leaves
on either side, bounding recursion without a per-ray heap allocation. Construction is more
expensive. Single observations were 84 ms for the original tree and 172 ms for the recursive
prototype, excluded from all evaluation times.

### Release results

Same host, toolchain, fixture and rotating five-round protocol as above, at revision
`1b3e75b`. All timed results matched byte for byte. The median cleared the 1450 ms cap
and both speed targets (5× and 3×).

| Implementation | Median ms | Min–max ms | Time relative to WASM |
| --- | ---: | ---: | ---: |
| Reference JS | 7235.01 | 7038.42–7663.09 | 5.89× |
| JS with Float64Array scratch | 4617.79 | 4387.91–4821.61 | 3.76× |
| WASM including transfers | 1228.94 | 1147.66–1289.83 | 1.00× |

A separate Node `--cpu-prof` run retained symbols and disabled inlining of `Ray::hits`
to distinguish triangle work from traversal. It covered fixture setup, one build and four
evaluations. These self-sample shares approximate the work distribution. Instrumentation
changes code generation, so they cannot be applied directly to the release median.

| Sample location | Samples | Share |
| --- | ---: | ---: |
| Tree traversal and sibling slab tests | 2846 | 61.3% |
| Triangle intersections | 1217 | 26.2% |
| Remaining evaluate work including frames and ray setup | 282 | 6.1% |
| WASM to JS calls | 10 | 0.2% |
| Other including setup and construction | 288 | 6.2% |

## Template replay

Use a disposable aich checkout at 41381fb8. Generate the OCC1 files once with
`node --import tsx tools/assets/occlusion-dump.ts <directory>`. Save the original
`packages/model/src/lightmap/occlusion.ts` from 3163948f separately. Copy this library's
`test/templates.js` to the aich root as replay.mjs and run
`node --import tsx replay.mjs <directory> <original.ts> <unpacked-package/index.js>`
with absolute paths. The runner temporarily exposes each caster just after construction
and calls its original vertex function on the recorded queries, including recovery samples.
The two revisions share the same hierarchy code. Every output is checked as Float32 bytes
against the dump, which is independently checked against 3163948f.

Both timed paths start from the same typed arrays. They build a fresh BVH per mesh and
return independent Float32 arrays. Timing includes copying inputs, filling JS scratch,
WASM transfers and output allocation. Parsing, module loading and comparisons are outside
the timer. Each template has one warm-up and three measured runs, alternating first
implementation. Totals are medians of three whole-corpus sums, so they can differ from
the sum of the row medians. Empty templates count toward totals but have no useful ratio.

### Baseline profile

On a Linux x86_64 host, the 4195e0e package took 3,521.03 ms against typed JS at
6,216.00 ms (1.77×). Three additional passes timed each public call independently.

| Call | Included work | Median ms | Share |
| --- | --- | ---: | ---: |
| buildBVH | Instance, geometry transfer, validation and construction | 443.43 | 12.6% |
| occlusion | Query transfer, frame, traversal, intersections and output copy | 3,077.39 | 87.4% |

The two call medians need not sum to the end-to-end median. Even eliminating build time
entirely would leave only 31 ms of headroom at twice the typed throughput. The query path
is the priority. Tangent frames were already computed once per vertex.

### Changes measured

The one-shot `meshOcclusion` entry point rebuilds every mesh in a shared instance. It
retains scratch capacity and copies the result before reuse. The retained-tree API still
owns separate instances. Construction accumulates prefix and suffix bounds once per bin
instead of scanning both sides again for every candidate split.

Traversal selects a parallel or regular path once per ray. The regular sibling test uses
standard SIMD128 pmin/pmax. For finite geometry and origins, subtraction can overflow to
infinity. Multiplying by a finite nonzero reciprocal still cannot produce NaN. Equal
endpoints may select either sign of zero because the remaining operations only select
endpoints and compare inclusively. Nonfinite or zero reciprocals take the scalar path.
Leaf membership, triangle arithmetic, tangent normalization and the floor test are unchanged.

### Single-threaded results

Same Linux x86_64 host, Node v24.22.3. The 9e46bf7 package archive has
SHA-256 `616e64f94909efc9c7d95402807c08dfd0c0c8b3fde5006bc8e3b5e03260d21f`.
All 419,632 queries matched. All 27 nonempty templates exceeded 2×. The five empty
templates took less than 0.001 ms each. Full passes took 6,240.80, 6,207.11 and
6,190.71 ms for typed JS and 2,147.03, 2,159.70 and 2,141.94 ms for WASM.

| Template | Meshes | Typed JS ms | WASM ms | Speedup |
| --- | ---: | ---: | ---: | ---: |
| a-frame-cabin | 94 | 160.83 | 54.02 | 2.98× |
| accessible-single-level | 0 | 0.00 | 0.00 | — |
| backyard-cottage | 36 | 173.66 | 58.43 | 2.97× |
| brick-family-house-with-garage | 79 | 317.83 | 109.46 | 2.90× |
| cold-climate-family-house | 51 | 224.80 | 75.46 | 2.98× |
| compact-townhouse | 0 | 0.00 | 0.00 | — |
| courtyard-house | 0 | 0.00 | 0.00 | — |
| earth-courtyard-house | 0 | 0.00 | 0.00 | — |
| garden-house-with-studio | 63 | 243.70 | 85.67 | 2.84× |
| mediterranean-courtyard-house | 76 | 254.18 | 87.88 | 2.89× |
| modern-farmhouse | 77 | 248.72 | 86.16 | 2.89× |
| modern-flat-roof-villa | 96 | 321.66 | 111.37 | 2.89× |
| narrow-plot-cottage | 49 | 213.03 | 76.58 | 2.78× |
| nordic-gable-house | 53 | 165.37 | 59.24 | 2.79× |
| olive-court-house | 37 | 139.05 | 48.17 | 2.89× |
| orchard-garden-cottage | 49 | 214.84 | 76.82 | 2.80× |
| paired-wing-garden-house | 40 | 144.06 | 50.08 | 2.88× |
| rain-porch-cottage | 43 | 157.09 | 53.92 | 2.91× |
| raised-timber-house | 46 | 121.81 | 43.81 | 2.78× |
| raised-timber-stilt-house | 47 | 186.99 | 67.24 | 2.78× |
| rammed-earth-roof-terrace-house | 67 | 244.15 | 85.37 | 2.86× |
| semi-detached-duplex | 84 | 357.64 | 117.15 | 3.05× |
| split-level-hillside-house | 61 | 305.77 | 96.12 | 3.18× |
| step-free-single-level-house | 62 | 241.29 | 99.67 | 2.42× |
| streetfront-maker-house | 47 | 162.69 | 56.80 | 2.86× |
| three-bedroom-bungalow | 0 | 0.00 | 0.00 | — |
| timber-barn-house-with-mezzanine | 69 | 223.39 | 80.27 | 2.78× |
| tropical-courtyard-bungalow | 67 | 252.04 | 84.74 | 2.97× |
| tropical-modern-family-house | 90 | 332.70 | 112.52 | 2.96× |
| tropical-veranda-house | 75 | 319.91 | 109.98 | 2.91× |
| urban-narrow-townhouse | 51 | 292.64 | 94.36 | 3.10× |
| winter-sunroom-house | 42 | 169.60 | 57.22 | 2.96× |
| **Corpus median** | **1,651** | **6,207.11** | **2,147.03** | **2.89×** |

### Architecture check

The same archive passed all 419,632 comparisons on Linux arm64 Node v24.22.3 under
QEMU 10.0.13. Both x86_64 and emulated arm64 reproduced the large-scene digest above.
On native arm64 (macOS, Node v26.9.0) the same archive passed all 17 package tests,
including the large-scene digest. No emulated timing contributes
to the speedup. To check an already validated dump set without loading the TypeScript
casters, use `node replay.mjs <directory> - <unpacked-package/index.js>`.
