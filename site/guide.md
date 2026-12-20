# Guide

## Choose the samples

A lightmap stores one value per sample. Use mesh vertices for vertex shading or a regular grid
for an image. Each point needs a unit surface normal. Keep coordinates, radius, bias and floor
height in the same length unit.

## Choose the rays

A local ray of (0, 0, 1) follows the normal. The first two components point along the tangent
and bitangent. Every sample uses the same hemisphere directions. A single ray gives a hard edge.
Several directions give intermediate levels where only some rays hit.

## Choose the query

Use `meshOcclusion` for a single batch. For repeated queries, call `buildBVH` once and pass
the result to `occlusion`. The hierarchy skips boxes outside the ray segment. A two-sided
Möller–Trumbore test checks the remaining triangles. The first hit ends the ray.
The result is the fraction of rays that escape. No lighting standard or calibration is assumed.

## Limits

<!--@include: ../README.md#limits-->

[Try the map](./examples.md) · [API](./api.md) · [Changelog](./changelog.md)
