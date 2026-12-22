<script setup>
import Room from './Room.vue'
</script>

# aich-lightmap

Shade contacts in a 3D mesh by measuring how many rays reach a chosen distance without hitting a surface.

[Examples](./examples.md) · [Guide](./guide.md) · [API](./api.md) · [Changelog](./changelog.md)

<Room />

Increase the radius to see the floor darken under the chairs as more rays reach the seats.
Increase the sample count to trace more directions at each surface point.
The timer measures the exposure query in a browser worker, excluding tree construction and drawing.

## Why use it

<!--@include: ../README.md#why-->

## Performance

<!--@include: ../README.md#performance-->

[Benchmark method and kernel revisions](./benchmark.md)

## Install

Run `npm install aich-lightmap`. Use Node.js 22+ or a browser with WebAssembly SIMD128,
ES modules and top-level await.

## Two samples under a triangle

<!--@include: ../README.md#quick-->
