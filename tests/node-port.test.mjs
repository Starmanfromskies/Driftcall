import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:https'
import { once } from 'node:events'
import network from '../desktop/network.cjs'

test('pinned gateway port is shared by health, voice and update routes', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lucid-port-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const git = 'C:/Program Files/Git/usr/bin/openssl.exe'
  const host = '127.0.0.1'
  function issue(port) {
    const san = 'subjectAltName=IP:' + host + (port ? ',URI:https://' + host + ':' + port : '')
    execFileSync(
      existsSync(git) ? git : 'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'ec',
        '-pkeyopt',
        'ec_paramgen_curve:prime256v1',
        '-nodes',
        '-days',
        '1',
        '-keyout',
        'tls.key',
        '-out',
        'tls.crt',
        '-subj',
        '/CN=' + host,
        '-addext',
        san,
      ],
      { cwd: dir, stdio: 'pipe' },
    )
    return readFileSync(join(dir, 'tls.crt'), 'utf8')
  }
  assert.equal(network.parse([{ host, cert: issue() }])[0].port, 443)
  assert.throws(() => network.parse([{ host, cert: issue(22) }]), /Invalid gateway port/)
  assert.throws(() => network.parse([{ host: 'other.example.org', cert: issue(18001) }]), /Wrong server/)
  const server = createServer((req, res) => res.end(JSON.stringify({ ok: req.url === '/health' })))
  for (let port = 18000; port < 30000; port++) {
    server.listen(port, host)
    try {
      await once(server, 'listening')
      break
    } catch (e) {
      if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e
    }
  }
  t.after(() => server.close())
  const { port } = server.address()
  const cert = issue(port)
  server.setSecureContext({ key: readFileSync(join(dir, 'tls.key')), cert })
  writeFileSync(join(dir, 'media-nodes.json'), JSON.stringify([{ host, cert, updates: 1 }]))
  network.init(dir)
  assert.equal(network.mediaUrl(host), 'wss://' + host + ':' + port)
  assert.throws(() => network.mediaUrl('unknown.example.org'))
  assert.equal(network.origins()[0].port, port)
  assert.deepEqual(await network.request(network.lookup(host), '/health'), { ok: true })
})
