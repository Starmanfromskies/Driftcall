import { defineConfig } from 'vite'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// MediaPipe selects its WASM loader by filename after testing CPU features.
// Keep both variants next to the model, including in the offline Windows build.
const vision = dirname(fileURLToPath(import.meta.resolve('@mediapipe/tasks-vision')))
export default defineConfig({
  base: './',
  build: { target: 'es2023' },
  plugins: [
    {
      name: 'camera-segmentation-assets',
      generateBundle() {
        const wasm = join(vision, 'wasm')
        for (const name of readdirSync(wasm)) {
          this.emitFile({ type: 'asset', fileName: 'camera/' + name, source: readFileSync(join(wasm, name)) })
        }
      },
    },
  ],
})
