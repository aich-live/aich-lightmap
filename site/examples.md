<script setup>
import ExposureMap from './ExposureMap.vue'
</script>

# Examples

## Exposure under a square panel

A 0.6 m square panel sits 0.2 m above a 2 m wide grid. Each pixel sends 49 rays toward
the panel. Dark pixels have more blocked rays. Lower the radius below the gap to let every
ray escape, then increase it to see the edge soften as oblique rays reach the panel.

<ExposureMap />

## Worked examples

<!--@include: ../README.md#worked-->

<!--@include: ../README.md#sources-->
