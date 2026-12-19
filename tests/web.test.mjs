import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { createServer as createHttps } from 'node:https'
import { request } from 'node:http'
import { createServer as createNet } from 'node:net'
import { X509Certificate } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import { WebSocket, WebSocketServer } from 'ws'
import { generatePwaIcon } from '../ops/pwa-icons.mjs'
import { builtinSounds, builtinSoundUrl } from '../src/soundLibrary.ts'

const gitOpenSSL = 'C:/Program Files/Git/usr/bin/openssl.exe'
function certificate(dir, name) {
  const key = join(dir, name + '.key'),
    cert = join(dir, name + '.crt')
  execFileSync(
    existsSync(gitOpenSSL) ? gitOpenSSL : 'openssl',
    ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-keyout', key, '-out', cert].concat([
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
    ]),
    { stdio: 'pipe' },
  )
  return { key: readFileSync(key), cert: readFileSync(cert, 'utf8') }
}
async function freePort() {
  const probe = createNet().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address()
  probe.close()
  await once(probe, 'close')
  return port
}
async function gateway(root, hostDir) {
  const port = await freePort()
  const child = spawn(process.execPath, ['web/server.mjs'], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      LUCID_WEB_ROOT: root,
      LUCID_HOST_DIR: hostDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => (output += chunk))
  while (!output.includes('Lucid web on')) {
    if (child.exitCode !== null) throw Error('Gateway exited')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return { port, stop: () => child.kill() }
}
function get(port, path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let raw = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => (raw += chunk))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: raw }))
    })
    req.on('error', reject)
    req.end(body)
  })
}

test(
  'the web gateway serves the build and forwards only pinned core paths',
  { timeout: 60000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'lucid-web-test-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const good = certificate(dir, 'core')
    const wrong = certificate(dir, 'other')
    const seen = []
    const core = createHttps({ key: good.key, cert: good.cert }, (req, res) => {
      let body = ''
      req.setEncoding('utf8')
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => {
        seen.push({ url: req.url, method: req.method, headers: req.headers, body })
        res.setHeader('Access-Control-Allow-Origin', '*')
        if (req.url === '/health') return res.end('{"ok":true}')
        if (req.url === '/routes') return res.end('{"nodes":[]}')
        res.writeHead(req.url.startsWith('/api/') ? 200 : 404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ echo: body }))
      })
    })
    const sockets = new WebSocketServer({ server: core })
    sockets.on('connection', (ws, req) => ws.on('message', (data) => ws.send(req.url + ' ' + data)))
    core.listen(0, '127.0.0.1')
    await once(core, 'listening')
    t.after(() => {
      for (const ws of sockets.clients) ws.terminate()
      core.close()
    })

    const root = join(dir, 'site')
    mkdirSync(join(root, 'assets'), { recursive: true })
    writeFileSync(join(root, 'index.html'), '<!doctype html><title>Lucid</title>')
    writeFileSync(
      join(root, 'manifest.webmanifest'),
      JSON.stringify({ name: 'Lucid', display: 'standalone' }),
    )
    writeFileSync(join(root, 'sw.js'), "const CACHE = 'lucid-web-test'\n")
    writeFileSync(join(root, 'assets', 'app-abc.js'), 'export {}')
    writeFileSync(join(root, '.secret'), 'hidden')
    writeFileSync(join(dir, 'outside.txt'), 'outside')
    const hostDir = join(dir, 'host'),
      badDir = join(dir, 'bad')
    mkdirSync(hostDir)
    mkdirSync(badDir)
    const host = { host: '127.0.0.1', port: core.address().port }
    writeFileSync(
      join(hostDir, 'host.json'),
      JSON.stringify({ ...host, pin: new X509Certificate(good.cert).fingerprint256 }),
    )
    writeFileSync(join(hostDir, 'server.crt'), good.cert)
    // The right CA with another fingerprint: a pin mismatch must still fail.
    writeFileSync(
      join(badDir, 'host.json'),
      JSON.stringify({ ...host, pin: new X509Certificate(wrong.cert).fingerprint256 }),
    )
    writeFileSync(join(badDir, 'server.crt'), good.cert)

    const web = await gateway(root, hostDir)
    t.after(web.stop)

    const page = await get(web.port, '/')
    assert.equal(page.status, 200)
    assert.match(page.headers['content-type'], /text\/html/)
    assert.equal(page.headers['cache-control'], 'no-cache')
    assert.equal(page.headers['x-frame-options'], 'DENY')
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/)
    assert.match((await get(web.port, '/assets/app-abc.js')).headers['cache-control'], /immutable/)
    const manifest = await get(web.port, '/manifest.webmanifest')
    assert.equal(manifest.status, 200)
    assert.match(manifest.headers['content-type'], /application\/manifest\+json/)
    assert.equal(manifest.headers['cache-control'], 'no-cache')
    assert.equal(JSON.parse(manifest.body).display, 'standalone')

    const sw = await get(web.port, '/sw.js')
    assert.equal(sw.status, 200)
    assert.match(sw.headers['content-type'], /text\/javascript/)
    assert.equal(sw.headers['cache-control'], 'no-cache')
    assert.equal(sw.headers['service-worker-allowed'], '/')
    for (const path of [
      '/.secret',
      '/%2e%2e/outside.txt',
      '/..%5coutside.txt',
      '/media/unknown.example/rtc',
      '/api',
    ])
      assert.equal((await get(web.port, path)).status, 404, path)

    assert.deepEqual(JSON.parse((await get(web.port, '/health')).body), { ok: true })
    const echoed = await get(web.port, '/api/state', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token',
        Cookie: 'a=b',
        Referer: 'http://x',
      },
      body: '{"x":1}',
    })
    assert.equal(echoed.status, 200)
    assert.deepEqual(JSON.parse(echoed.body), { echo: '{"x":1}' })
    assert.equal(echoed.headers['access-control-allow-origin'], undefined)
    const forwarded = seen.find((r) => r.url === '/api/state')
    assert.equal(forwarded.headers.authorization, 'Bearer token')
    assert.equal(forwarded.headers.host, '127.0.0.1:' + host.port)
    assert.equal(forwarded.headers.cookie, undefined)
    assert.equal(forwarded.headers.referer, undefined)

    const probe = JSON.parse((await get(web.port, '/lucid-web/probe')).body)
    assert.ok(probe['127.0.0.1'] >= 1)

    const ws = new WebSocket('ws://127.0.0.1:' + web.port + '/ws')
    await once(ws, 'open')
    ws.send('hello')
    const [reply] = await once(ws, 'message')
    assert.equal(String(reply), '/ws hello')
    ws.close()
    const refused = new WebSocket('ws://127.0.0.1:' + web.port + '/api/state')
    await assert.rejects(once(refused, 'open'))

    const pinned = await gateway(root, badDir)
    t.after(pinned.stop)
    const blocked = await get(pinned.port, '/health')
    assert.equal(blocked.status, 502)
    assert.match(JSON.parse(blocked.body).error, /web gateway/)
  },
)

function decodeRgbaPng(buf) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert.ok(buf.subarray(0, 8).equals(sig), 'missing PNG signature')
  let offset = 8
  let width = 0,
    height = 0,
    bitDepth = 0,
    colorType = 0,
    sawIend = false
  const idat = []
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset)
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii')
    const data = buf.subarray(offset + 8, offset + 8 + length)
    offset += 12 + length
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      sawIend = true
      break
    }
  }
  assert.ok(sawIend, 'missing IEND chunk')
  assert.equal(bitDepth, 8)
  assert.equal(colorType, 6)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * 4
  const rgba = Buffer.allocUnsafe(height * stride)
  for (let y = 0; y < height; y++) {
    const src = y * (1 + stride)
    const filter = raw[src]
    const dst = y * stride
    if (filter === 0) {
      raw.copy(rgba, dst, src + 1, src + 1 + stride)
    } else if (filter === 1) {
      for (let x = 0; x < 4; x++) rgba[dst + x] = raw[src + 1 + x]
      for (let x = 4; x < stride; x++) rgba[dst + x] = (raw[src + 1 + x] + rgba[dst + x - 4]) & 0xff
    } else {
      throw Error('Unexpected PNG filter ' + filter)
    }
  }
  const pixel = (x, y) => {
    const i = (y * width + x) * 4
    return [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]]
  }
  return { width, height, pixel }
}

test('generatePwaIcon produces crisp RGBA PNG icons for iOS, Android and desktop', () => {
  const apple = decodeRgbaPng(generatePwaIcon(180, { opaque: true }))
  assert.equal(apple.width, 180)
  assert.equal(apple.height, 180)
  // iOS turns transparent apple-touch-icon corners black, so corners must be fully opaque lime.
  const [cr, cg, cb, ca] = apple.pixel(0, 0)
  assert.equal(ca, 255)
  assert.ok(cg > cr && cr > cb, `expected lime corner, got rgba(${cr},${cg},${cb},${ca})`)
  // Center of Clearwave bar 0 (x=27%, y=50%) must be #101114 dark ink.
  const [br, bg, bb, ba] = apple.pixel(Math.round(180 * 0.27), Math.round(180 * 0.5))
  assert.deepEqual([br, bg, bb, ba], [16, 17, 20, 255])

  const icon192 = decodeRgbaPng(generatePwaIcon(192))
  assert.equal(icon192.width, 192)
  assert.equal(icon192.height, 192)
  assert.equal(icon192.pixel(0, 0)[3], 255)

  const icon512 = decodeRgbaPng(generatePwaIcon(512))
  assert.equal(icon512.width, 512)
  assert.equal(icon512.height, 512)
  assert.equal(icon512.pixel(0, 0)[3], 255)

  const maskable = decodeRgbaPng(generatePwaIcon(512, { maskable: true }))
  assert.equal(maskable.width, 512)
  assert.equal(maskable.height, 512)
  assert.equal(maskable.pixel(0, 0)[3], 255)
  // Every pixel outside the 62% safe center circle (radius 31% from center) must remain pure lime background.
  const center = 256
  const safeRadiusPx = 512 * 0.31
  for (let y = 0; y < 512; y += 4) {
    for (let x = 0; x < 512; x += 4) {
      if (Math.hypot(x + 0.5 - center, y + 0.5 - center) > safeRadiusPx) {
        const [r, g, b, a] = maskable.pixel(x, y)
        assert.equal(a, 255)
        assert.ok(
          g > 200 && r > 140 && b < 160,
          `unexpected dark pixel outside maskable safe zone at (${x},${y})`,
        )
      }
    }
  }
})

const repoRoot = fileURLToPath(new URL('..', import.meta.url))

test('vite web PWA manifest and service worker stay subpath-safe', () => {
  const src = readFileSync(join(repoRoot, 'vite.config.mjs'), 'utf8')
  assert.match(src, /\bid:\s*['"]\.\/['"]/)
  assert.match(src, /\bstart_url:\s*['"]\.\/['"]/)
  assert.match(src, /\bscope:\s*['"]\.\/['"]/)
  assert.match(src, /if\s*\(\s*!url\.pathname\.startsWith\(scopePath\)\s*\)\s*\{?\s*return\b/)
})

test('builtinSoundUrl resolves relative to document.baseURI across /app/, root and file://', () => {
  const prevDoc = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const sample = builtinSounds[0]
  assert.ok(sample && sample.file)
  try {
    globalThis.document = { baseURI: 'https://lucidapp.ir/app/' }
    const subpathUrl = builtinSoundUrl(sample)
    assert.ok(subpathUrl.startsWith('https://lucidapp.ir/app/sounds/'), subpathUrl)
    assert.equal(subpathUrl, 'https://lucidapp.ir/app/sounds/' + sample.file)

    globalThis.document = { baseURI: 'https://lucidapp.ir/' }
    const rootUrl = builtinSoundUrl(sample)
    assert.ok(rootUrl.startsWith('https://lucidapp.ir/sounds/'), rootUrl)
    assert.equal(rootUrl, 'https://lucidapp.ir/sounds/' + sample.file)

    globalThis.document = { baseURI: 'file:///C:/Lucid/dist/index.html' }
    const fileUrl = builtinSoundUrl(sample)
    assert.ok(fileUrl.startsWith('file:///C:/Lucid/dist/sounds/'), fileUrl)
    assert.equal(fileUrl, 'file:///C:/Lucid/dist/sounds/' + sample.file)
  } finally {
    if (prevDoc) Object.defineProperty(globalThis, 'document', prevDoc)
    else delete globalThis.document
  }
})

test('lucidapp.ir site and ops/deploy-lucid-web.sh meet deployment contract', () => {
  const siteHtmlPath = join(repoRoot, 'ops', 'lucidapp-site', 'index.html')
  const siteHtml = readFileSync(siteHtmlPath, 'utf8')
  assert.ok(siteHtml.includes('data-i18n='), 'index.html must keep data-i18n attributes')
  assert.match(siteHtml, /href=["']\/app\/["']/, 'index.html must include /app/ Web App link')

  const siteJsPath = join(repoRoot, 'ops', 'lucidapp-site', 'assets', 'site.js')
  const siteJs = readFileSync(siteJsPath, 'utf8')
  assert.ok(siteJs.includes('Starmanfromskies/Lucid'), 'site.js must keep Starmanfromskies/Lucid reference')
  assert.match(siteJs, /['"]\/app\/['"]/, 'site.js must reference /app/')
  execFileSync(process.execPath, ['--check', siteJsPath], { stdio: 'pipe' })

  const deployScriptPath = join(repoRoot, 'ops', 'deploy-lucid-web.sh')
  assert.ok(existsSync(deployScriptPath), 'ops/deploy-lucid-web.sh must exist')
  const deployScript = readFileSync(deployScriptPath, 'utf8')
  assert.equal(deployScript.includes('\r\n'), false, 'ops/deploy-lucid-web.sh must use LF line endings')
  assert.ok(
    deployScript.startsWith('#!/usr/bin/env bash\n'),
    'ops/deploy-lucid-web.sh must start with #!/usr/bin/env bash',
  )
  assert.ok(deployScript.includes('# BEGIN LUCID-WEB'), 'missing # BEGIN LUCID-WEB marker')
  assert.ok(deployScript.includes('X-Lucid-Web'), 'missing X-Lucid-Web header')
  assert.ok(deployScript.includes('lucid-web.service'), 'missing lucid-web.service unit')
  assert.ok(deployScript.includes('lucid-web-sync.timer'), 'missing lucid-web-sync.timer unit')
  assert.match(deployScript, /sha256/i, 'missing SHA-256 verification')

  const bashBin =
    process.platform === 'win32'
      ? ['C:/Program Files/Git/bin/bash.exe', 'C:/Program Files/Git/usr/bin/bash.exe'].find((p) =>
          existsSync(p),
        )
      : 'bash'
  if (bashBin) {
    try {
      execFileSync(bashBin, ['-n', deployScriptPath], { stdio: 'pipe' })
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw err
    }
  }
})

test(
  'deploy-lucid-web.sh lucid-site serve.mjs proxies /app/, API, and WebSockets without leaking landing CSP',
  { timeout: 60000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'lucid-site-proxy-test-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))

    const good = certificate(dir, 'core')
    const core = createHttps({ key: good.key, cert: good.cert }, (req, res) => {
      let body = ''
      req.setEncoding('utf8')
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => {
        if (req.url === '/health') return res.end('{"ok":true}')
        if (req.url === '/routes') return res.end('{"nodes":[]}')
        res.writeHead(req.url.startsWith('/api/') ? 200 : 404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ echo: body, auth: req.headers.authorization || null }))
      })
    })
    const sockets = new WebSocketServer({ server: core })
    sockets.on('connection', (ws, req) => ws.on('message', (data) => ws.send(req.url + ' ' + data)))
    core.listen(0, '127.0.0.1')
    await once(core, 'listening')
    t.after(() => {
      for (const ws of sockets.clients) ws.terminate()
      core.close()
    })

    const webRoot = join(dir, 'dist-web')
    mkdirSync(webRoot, { recursive: true })
    writeFileSync(join(webRoot, 'index.html'), '<!doctype html><div id="root"></div>')
    writeFileSync(join(webRoot, 'version.json'), JSON.stringify({ version: '1.0.39' }))
    writeFileSync(
      join(webRoot, 'manifest.webmanifest'),
      JSON.stringify({ id: './', start_url: './', scope: './', display: 'standalone' }),
    )
    const hostDir = join(dir, 'host')
    mkdirSync(hostDir)
    writeFileSync(
      join(hostDir, 'host.json'),
      JSON.stringify({
        host: '127.0.0.1',
        port: core.address().port,
        pin: new X509Certificate(good.cert).fingerprint256,
      }),
    )
    writeFileSync(join(hostDir, 'server.crt'), good.cert)

    const web = await gateway(webRoot, hostDir)
    t.after(web.stop)

    const deployScript = readFileSync(join(repoRoot, 'ops', 'deploy-lucid-web.sh'), 'utf8')
    const genMatch = deployScript.match(/<<'NODE_GEN_SITE_SERVE'\n([\s\S]*?)\nNODE_GEN_SITE_SERVE/)
    assert.ok(genMatch, 'NODE_GEN_SITE_SERVE generator missing from ops/deploy-lucid-web.sh')

    const siteDir = join(dir, 'lucid-site')
    mkdirSync(siteDir, { recursive: true })
    writeFileSync(join(siteDir, 'index.html'), '<!doctype html><title>lucidapp.ir</title>')
    const servePath = join(siteDir, 'serve.mjs')
    const genPath = join(dir, 'gen.cjs')
    writeFileSync(genPath, genMatch[1], 'utf8')
    execFileSync(process.execPath, [genPath, servePath, '/app', '127.0.0.1', String(web.port)], {
      stdio: 'pipe',
    })
    execFileSync(process.execPath, ['--check', servePath], { stdio: 'pipe' })

    const sitePort = await freePort()
    const siteChild = spawn(process.execPath, [servePath], {
      env: { ...process.env, PORT: String(sitePort), HOST: '127.0.0.1', SITE_CACHE: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    t.after(() => siteChild.kill())
    let out = ''
    siteChild.stdout.setEncoding('utf8')
    siteChild.stdout.on('data', (c) => (out += c))
    while (!out.includes('Lucid site on')) {
      if (siteChild.exitCode !== null) throw Error('lucid-site exited early')
      await new Promise((r) => setTimeout(r, 50))
    }

    const landing = await get(sitePort, '/')
    assert.equal(landing.status, 200)
    assert.match(landing.body, /lucidapp\.ir/)
    assert.match(landing.headers['content-security-policy'], /unsafe-inline/)
    assert.equal((await get(sitePort, '/serve.mjs')).status, 404)
    assert.equal((await get(sitePort, '/', { method: 'POST' })).status, 405)

    const redir = await get(sitePort, '/app')
    assert.equal(redir.status, 301)
    assert.equal(redir.headers.location, '/app/')

    const appPage = await get(sitePort, '/app/')
    assert.equal(appPage.status, 200)
    assert.match(appPage.body, /id="root"/)
    assert.equal(appPage.headers['x-lucid-web'], '1')
    assert.equal(appPage.headers['content-security-policy'].includes('unsafe-inline'), false)

    const man = await get(sitePort, '/app/manifest.webmanifest')
    assert.equal(man.status, 200)
    assert.equal(JSON.parse(man.body).id, './')

    const api = await get(sitePort, '/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer abc' },
      body: '{"ok":1}',
    })
    assert.equal(api.status, 200)
    assert.deepEqual(JSON.parse(api.body), { echo: '{"ok":1}', auth: 'Bearer abc' })

    assert.deepEqual(JSON.parse((await get(sitePort, '/health')).body), { ok: true })

    const ws = new WebSocket('ws://127.0.0.1:' + sitePort + '/ws')
    await once(ws, 'open')
    ws.send('ping')
    const [reply] = await once(ws, 'message')
    assert.equal(String(reply), '/ws ping')
    ws.close()
  },
)
