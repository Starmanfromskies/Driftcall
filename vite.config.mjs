import { defineConfig } from 'vite'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
// MediaPipe selects its WASM loader by filename after testing CPU features.
// Keep both variants next to the model, including in the offline Windows build.
const vision = dirname(fileURLToPath(import.meta.resolve('@mediapipe/tasks-vision')))

// `vite build --mode web` builds the browser version into dist-web/. It talks only to its
// own origin, where web/server.mjs forwards chat, sockets and media signalling.
function web() {
  return {
    name: 'lucid-web',
    transformIndexHtml(html) {
      return html
        .replace("connect-src 'self' https: wss:", "connect-src 'self'")
        .replace(
          '<title>Lucid</title>',
          '<title>Lucid</title>\n    <link rel="icon" type="image/png" href="./favicon.png" />',
        )
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'favicon.png', source: readFileSync('desktop/icon.png') })
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) + '\n' })
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: './',
  define: { 'import.meta.env.LUCID_VERSION': JSON.stringify(version) },
  build: { target: 'es2023', outDir: mode === 'web' ? 'dist-web' : 'dist' },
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
    ...(mode === 'web' ? [web()] : []),
  ],
}))
