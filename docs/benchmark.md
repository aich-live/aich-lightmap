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
