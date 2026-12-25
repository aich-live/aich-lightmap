# Changelog

## Unreleased

- Build the tree in shared vectors. Linear memory now grows a few times per build instead of
  hundreds of times. On Node 22 each growth could start a full garbage collection: 300,000
  triangles beside a 340 MB heap took 12.3 s and now take 0.5 s. Peak memory is about half.
  Results are the same bytes.

## 0.1.1

- Document all three mesh queries and check the example outputs in CI.
- Add a browser exposure map and guides for ray coordinates and distance limits.
- Build the Wasm binary before packing the npm archive.
