// Stage the release module beside the ESM entry point.
// Respect Cargo's shared target directory on build hosts.
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
const target = process.env.CARGO_TARGET_DIR || 'target'
copyFileSync(join(target, 'wasm32-unknown-unknown/release/aich_lightmap.wasm'), 'occlusion.wasm')

// Serve the same relative module and Wasm URLs without bundler transforms.
mkdirSync('site/public/kernel', { recursive: true })
for (const file of ['index.js', 'occlusion.wasm']) {
  copyFileSync(file, join('site/public/kernel', file))
}
