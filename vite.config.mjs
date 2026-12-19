import { defineConfig } from 'vite'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generatePwaIcon } from './ops/pwa-icons.mjs'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
// MediaPipe selects its WASM loader by filename after testing CPU features.
// Keep both variants next to the model, including in the offline Windows build.
const vision = dirname(fileURLToPath(import.meta.resolve('@mediapipe/tasks-vision')))

const pwaHeadTags = [
  '<title>Lucid</title>',
  '    <meta name="theme-color" content="#101114" />',
  '    <meta name="application-name" content="Lucid" />',
  '    <meta name="apple-mobile-web-app-capable" content="yes" />',
  '    <meta name="mobile-web-app-capable" content="yes" />',
  '    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  '    <meta name="apple-mobile-web-app-title" content="Lucid" />',
  '    <link rel="manifest" href="./manifest.webmanifest" />',
  '    <link rel="icon" type="image/png" sizes="192x192" href="./icon-192.png" />',
  '    <link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png" />',
].join('\n')

function webManifest() {
  return (
    JSON.stringify(
      {
        id: '/',
        name: 'Lucid',
        short_name: 'Lucid',
        description: 'Voice, streams and messages for friends',
        start_url: './',
        scope: './',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'any',
        background_color: '#101114',
        theme_color: '#101114',
        categories: ['communication', 'social'],
        icons: [
          { src: './icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: './icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: './icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      null,
      2,
    ) + '\n'
  )
}

function serviceWorkerSource(ver) {
  return `const CACHE = ${JSON.stringify('lucid-web-' + ver)}
const PRECACHE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './apple-touch-icon.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key.startsWith('lucid-web-') && key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  const scopePath = new URL('./', self.location.href).pathname
  const p = url.pathname.startsWith(scopePath) ? '/' + url.pathname.slice(scopePath.length) : url.pathname
  if (
    p === '/api' ||
    p.startsWith('/api/') ||
    p === '/ws' ||
    p.startsWith('/ws/') ||
    p === '/rtc' ||
    p.startsWith('/rtc/') ||
    p.startsWith('/media/') ||
    p === '/health' ||
    p === '/routes' ||
    p === '/portal' ||
    p.startsWith('/portal/') ||
    p === '/version.json' ||
    p.startsWith('/lucid-web/') ||
    p === '/sw.js'
  ) {
    return
  }

  if (p.startsWith('/assets/')) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(request)
        if (hit) return hit
        const res = await fetch(request)
        if (res.ok && res.type === 'basic') cache.put(request, res.clone())
        return res
      }),
    )
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy))
          }
          return res
        })
        .catch(async () => {
          const cache = await caches.open(CACHE)
          return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error()
        }),
    )
  }
})
`
}

// `vite build --mode web` builds the browser version into dist-web/. It talks only to its
// own origin, where web/server.mjs forwards chat, sockets and media signalling.
function web() {
  return {
    name: 'lucid-web',
    transformIndexHtml(html) {
      return html
        .replace("connect-src 'self' https: wss:", "connect-src 'self'")
        .replace(
          /<meta name="viewport"[^>]*\/>/,
          '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />',
        )
        .replace('<title>Lucid</title>', pwaHeadTags)
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'favicon.png', source: readFileSync('desktop/icon.png') })
      this.emitFile({
        type: 'asset',
        fileName: 'apple-touch-icon.png',
        source: generatePwaIcon(180, { opaque: true }),
      })
      this.emitFile({ type: 'asset', fileName: 'icon-192.png', source: generatePwaIcon(192) })
      this.emitFile({ type: 'asset', fileName: 'icon-512.png', source: generatePwaIcon(512) })
      this.emitFile({
        type: 'asset',
        fileName: 'icon-maskable-512.png',
        source: generatePwaIcon(512, { maskable: true }),
      })
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) + '\n' })
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: webManifest() })
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(version) })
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
