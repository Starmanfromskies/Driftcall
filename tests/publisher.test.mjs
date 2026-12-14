import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign, createHash } from 'node:crypto'
import { mkdtempSync, openSync, closeSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { envelope } from '../ops/publisher.cjs'
import { receive } from '../ops/receive-release.cjs'

test('restricted publisher verifies both signatures, preserves previous files on failure and refuses downgrade', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lucid-pub-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const hash = (b) => createHash('sha256').update(b).digest('hex')
  const update = Buffer.alloc(500001, 14),
    full = Buffer.alloc(800030, 11)
  function upload(admin, version, bad = '') {
    const filename = admin ? 'admin-latest.json' : 'latest.json'
    const size = update.length,
      sha256 = hash(update)
    const signature = sign(
      null,
      Buffer.from([...(admin ? ['lucid-admin'] : []), version, sha256, size].join('\n')),
      privateKey,
    ).toString('base64')
    const manifest = JSON.stringify({
      version,
      sha256,
      size,
      signature: bad === 'manifest' ? 'bad' : signature,
    })
    const header = envelope(
      { filename, manifest, files: [{}, { length: full.length, hash: hash(full) }] },
      privateKey,
    )
    if (bad === 'header') header[20] ^= 1
    const path = join(dir, 'input')
    writeFileSync(
      path,
      Buffer.concat([
        header,
        update,
        bad === 'partial' ? full.subarray(5) : bad === 'hash' ? Buffer.alloc(full.length) : full,
      ]),
    )
    const fd = openSync(path, 'r')
    try {
      receive(dir, publicKey, fd)
    } finally {
      closeSync(fd)
    }
  }
  for (const admin of [false, true]) {
    upload(admin, '1.0.0')
    for (const fail of ['partial', 'hash', 'manifest', 'header'])
      assert.throws(() => upload(admin, '1.0.1', fail))
    const filename = join(dir, admin ? 'admin-latest.json' : 'latest.json')
    assert.equal(JSON.parse(readFileSync(filename)).version, '1.0.0')
    assert.equal(
      readdirSync(dir).some((n) => n.includes('1.0.1') || n.startsWith('.publish-')),
      false,
    )
    upload(admin, '1.0.1')
    assert.throws(() => upload(admin, '1.0.0'), /newer release/)
    assert.deepEqual(readFileSync(join(dir, (admin ? 'LucidAdmin' : 'Driftcall') + '-Full-1.0.1.exe')), full)
    assert.equal(JSON.parse(readFileSync(filename)).version, '1.0.1')
    for (const file of readdirSync(dir)) rmSync(join(dir, file))
  }
})
