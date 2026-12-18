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
import { WebSocket, WebSocketServer } from 'ws'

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
