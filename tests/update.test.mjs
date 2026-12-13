import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:https'
import { X509Certificate } from 'node:crypto'
import { once } from 'node:events'
import { buildUpdate, installer } from '../ops/delta.cjs'

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'driftcall-blocks-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  function write(version, blocks) {
    const file = path.join(dir, 'Driftcall-Setup-' + version + '.exe')
    const sizes = blocks.map(() => 65536)
    const bytes = Buffer.concat(blocks.map((value, i) => Buffer.alloc(sizes[i], value)))
    fs.writeFileSync(file, bytes)
    fs.writeFileSync(
      file + '.blockmap',
      gzipSync(JSON.stringify({ version: '2', files: [{ offset: 0, sizes }] })),
    )
    return file
  }
  return { dir, write, update: path.join(dir, 'update.exe') }
}

test('a fresh build or an incompatible base ships the complete installer', (t) => {
  const { dir, write, update } = fixture(t)
  const current = write('1.0.10', [1, 2, 3])
  assert.equal(buildUpdate(dir, '1.0.10', update), false)
  write('1.0.9', [4, 5, 6])
  assert.equal(buildUpdate(dir, '1.0.10', update), false)
  assert.deepEqual(fs.readFileSync(update), fs.readFileSync(current))
  fs.truncateSync(current, 14)
  assert.throws(() => installer(current), /block length/)
})

test(
  'the Windows updater reconstructs reordered blocks and rejects missing or altered bases',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const { dir, write, update } = fixture(t)
    const first = write('1.0.8', [1, 2, 3, 5])
    const second = write('1.0.9', [3, 2, 5, 1])
    const target = write('1.0.10', [5, 2, 4, 1, 3, 3])
    const key = path.join(dir, 'key.pem')
    const cert = path.join(dir, 'cert.pem')
    const openssl = 'C:/Program Files/Git/usr/bin/openssl.exe'
    execFileSync(
      fs.existsSync(openssl) ? openssl : 'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-keyout',
        key,
        '-out',
        cert,
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=IP:127.0.0.1',
      ],
      { stdio: 'pipe' },
    )
    const tls = { key: fs.readFileSync(key), cert: fs.readFileSync(cert) }
    const body = fs.readFileSync(target)
    let requests = 0
    const server = createServer(tls, (req, res) => {
      assert.equal(req.url, '/updates/Driftcall-Full-1.0.10.exe')
      requests++
      res.writeHead(200, { 'Content-Length': body.length })
      res.end(body)
    })
    t.after(() => server.close())
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    assert.equal(
      buildUpdate(dir, '1.0.10', update, {
        host: '127.0.0.1:' + server.address().port,
        pin: new X509Certificate(tls.cert).fingerprint256,
      }),
      true,
    )
    assert.ok(fs.statSync(update).size < fs.statSync(target).size / 2)
    const verify = (file) => spawnSync(update, ['--verify', file], { timeout: 10000 }).status
    assert.equal(verify(first), 0)
    assert.equal(verify(second), 0)
    fs.writeFileSync(first, 'bad')
    assert.equal(verify(first), 3)
    fs.unlinkSync(second)
    assert.equal(verify(second), 3)
    assert.equal(requests, 0)
    const fallback = () => promisify(execFile)(update, ['--verify-full'], { timeout: 10000 })
    await fallback()
    body[0] ^= 1
    await assert.rejects(fallback(), { code: 1 })
    assert.equal(requests, 2)
  },
)
