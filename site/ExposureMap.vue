<script setup>
// Load the published module layout only after browser hydration.
// Reuse the tree while the user changes the ray length.
import { onMounted, ref, watch } from 'vue'
import { height, samplePanel, width } from './scene.js'

const canvas = ref(null)
const radius = ref(0.29)
const ready = ref(false)
const status = ref('Loading WebAssembly…')
let sample

function draw() {
  const context = canvas.value.getContext('2d')
  const image = context.createImageData(width, height)
  const values = sample(radius.value)
  values.forEach((value, i) => {
    const level = Math.round(255 * value)
    image.data.set([level, level, level, 255], i * 4)
  })
  context.putImageData(image, 0, 0)
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  status.value = `Mean exposure ${(100 * mean).toFixed(1)}%`
}

watch(radius, draw)

onMounted(async () => {
  try {
    const url = '/kernel/index.js'
    sample = samplePanel(await import(/* @vite-ignore */ url))
    draw()
    ready.value = true
  } catch {
    status.value = 'Cannot load the map. Check WebAssembly SIMD support and reload.'
  }
})
</script>

<template>
  <figure>
    <canvas ref="canvas" :width="width" :height="height" aria-label="Exposure below the panel" />
    <figcaption aria-live="polite">{{ status }}</figcaption>
    <label>Ray radius {{ radius.toFixed(2) }} m
      <input type="range" min="0.1" max="0.3" step="0.01" v-model.number="radius"
        :disabled="!ready" />
    </label>
  </figure>
</template>

<style scoped>
figure { margin: 1.5rem 0; }
canvas { width: 100%; border: 1px solid var(--vp-c-divider); border-radius: 8px; }
figcaption { float: right; }
input { display: block; width: 100%; accent-color: var(--vp-c-brand-1); }
</style>
