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

On Walker (Linux x86_64), the 4195e0e package took 3,521.03 ms against typed JS at
6,216.00 ms (1.77×). Three additional passes timed each public call independently.

| Call | Included work | Median ms | Share |
| --- | --- | ---: | ---: |
| buildBVH | Instance, geometry transfer, validation and construction | 443.43 | 12.6% |
| occlusion | Query transfer, frame, traversal, intersections and output copy | 3,077.39 | 87.4% |

The two call medians need not sum to the end-to-end median. Even eliminating build time
entirely would leave only 31 ms of headroom at twice the typed throughput. The query path
is the priority. Tangent frames were already computed once per vertex.
