<script setup>
// Only one query runs at a time. Coalesce slider input and discard
// outdated results so the timing always describes the displayed settings.
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'

const canvas = ref(null)
const radius = ref(0.65)
const count = ref(12)
const triangles = ref('')
const status = ref('Preparing room…')
const failed = ref(false)
let worker
let busy = false
let pending = false

function update() {
  if (!worker || failed.value) return
  status.value = 'Updating shading…'
  if (busy) {
    pending = true
    return
  }
  busy = true
  pending = false
  worker.postMessage({ radius: radius.value, count: count.value })
}

function fail() {
  failed.value = true
  status.value = 'Shading unavailable. Check WebAssembly SIMD support and reload.'
  worker?.terminate()
}

function receive({ data }) {
  if (data.failed) return fail()
  if (data.triangles) {
    triangles.value = data.triangles.toLocaleString() + ' triangles'
  } else {
    busy = false
    if (pending) return update()
    status.value = `Query ${data.elapsed.toFixed(1)} ms · Mean exposure ${(100 * data.mean).toFixed(1)}%`
  }
  canvas.value.getContext('2d').putImageData(data.image, 0, 0)
}

watch([radius, count], update)
onMounted(() => {
  try {
    worker = new Worker(new URL('./room/worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = receive
    worker.onerror = fail
    update()
  } catch {
    fail()
  }
})
onBeforeUnmount(() => worker?.terminate())
</script>

<template>
  <figure>
    <canvas ref="canvas" width="1200" height="1020" role="img"
      aria-label="Contact shading around stair treads, bookshelves and four chairs at a dining table" />
    <div class="controls">
      <label>Radius · {{ radius.toFixed(2) }} m
        <input type="range" min="0.05" max="1.5" step="0.05" v-model.number="radius"
          :aria-valuetext="radius.toFixed(2) + ' metres'" :disabled="failed" />
      </label>
      <label>Samples per point · {{ count }}
        <input type="range" min="4" max="32" step="4" v-model.number="count" :disabled="failed" />
      </label>
    </div>
    <figcaption>
      <span>{{ triangles }}</span>
      <span role="status">{{ status }}</span>
    </figcaption>
  </figure>
</template>

<style scoped>
figure {
  margin: 1rem 0;
  padding: 0.75rem 1rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}
canvas { display: block; width: 100%; max-width: 510px; margin: auto; }
.controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 0.5rem 2rem; }
label { font-weight: 600; font-size: 0.94rem; }
input { display: block; width: 100%; height: 32px; accent-color: var(--vp-c-brand-1); }
input:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; }
figcaption {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  color: var(--vp-c-text-2);
  font-size: 0.85rem;
}
</style>
