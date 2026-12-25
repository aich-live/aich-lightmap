# Changelog

## 0.1.2

- Build the tree in shared vectors. A build of 300,000 triangles now grows linear memory 10 times
  instead of 466. On Node 22 and 24 such a growth can start a full garbage collection, so a build
  was slow in a process with a large heap. With 300,000 random triangles beside a heap of about
  340 MB, the median on Linux x64 fell from 49.5 s to 3.3 s on Node 22 and from 28.9 s to 1.4 s
  on Node 24. With a small heap it fell from 0.7 s to 0.45 s.
- Peak memory of that build fell from 151 to 87 MiB. Results are the same bytes.

## 0.1.1

- Document all three mesh queries and check the example outputs in CI.
- Add a browser exposure map and guides for ray coordinates and distance limits.
- Build the Wasm binary before packing the npm archive.
