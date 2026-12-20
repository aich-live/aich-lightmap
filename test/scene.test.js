// Exercise the browser example with the package export.
// The centre is under the panel and the corners are outside its reach.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as kernel from 'aich-lightmap'
import { height, samplePanel, width } from '../site/scene.js'

test('panel map changes from full exposure to a soft shadow', () => {
  const sample = samplePanel(kernel)
  assert.ok(sample(0.1).every(value => value === 1))
  const image = sample(0.28)
  assert.equal(image.length, width * height)
  assert.equal(image[0], 1)
  assert.equal(image[(height / 2) * width + width / 2], 0)
  assert.ok(image.some(value => value > 0 && value < 1))
})
