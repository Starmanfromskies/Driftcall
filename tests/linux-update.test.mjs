import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign, createHash } from 'node:crypto'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import updater from '../desktop/linux-update.cjs'

test('Linux updater binds version, architecture, size and digest to publisher signature', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'lucid-install-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  for (const format of updater.formats) {
    const file = updater.name('1.0.23', format)
    const item = { file, size: 3, sha256: createHash('sha256').update('new').digest('hex') }
    item.signature = sign(null, updater.payload(item), privateKey).toString('base64')
    updater.validate(item, file, publicKey)
    assert.throws(() => updater.validate(item, file))
    assert.throws(() => updater.validate(item, updater.name('1.0.24', format), publicKey))
    assert.throws(() => updater.validate({ ...item, size: 4 }, file, publicKey))
    const dest = join(dir, file)
    for (const bad of ['old', 'new!', 'ne'])
      await assert.rejects(updater.download(new Response(bad), item, dest + bad, () => {}))
    await updater.download(new Response('new'), item, dest, () => {})
    assert.equal(await readFile(dest, 'utf8'), 'new')
  }
})
test('Signed Linux host manifest validates version, format, and Ed25519 signatures', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const items = updater.formats.map((format) => {
    const file = updater.name('1.0.29', format)
    const item = { file, size: 128, sha256: createHash('sha256').update(file).digest('hex') }
    item.signature = sign(null, updater.payload(item), privateKey).toString('base64')
    return item
  })
  const manifest = { version: '1.0.29', items }
  for (const format of updater.formats) {
    const ok = updater.validateManifest(manifest, '1.0.28', format, publicKey)
    assert.equal(ok?.version, '1.0.29')
    assert.equal(ok?.source, 'host')
    assert.equal(ok?.file, updater.name('1.0.29', format))
    assert.equal(updater.validateManifest(manifest, '1.0.29', format, publicKey), null)
    assert.equal(updater.validateManifest(manifest, '1.0.30', format, publicKey), null)
    assert.throws(() =>
      updater.validateManifest({ version: '1.0.29', items: [] }, '1.0.28', format, publicKey),
    )
    assert.throws(() =>
      updater.validateManifest(
        { version: '1.0.29', items: items.map((x) => ({ ...x, size: x.size + 1 })) },
        '1.0.28',
        format,
        publicKey,
      ),
    )
  }
})
test('AppImage replacement preserves path and rolls back if restart cannot be scheduled', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'lucid-install-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const target = join(dir, 'My Lucid.AppImage')
  await writeFile(target, 'old')
  for (const fail of [true, false]) {
    const source = join(dir, 'download' + fail)
    await writeFile(source, 'new')
    const result = updater.replaceImage(source, target, async (path) => {
      assert.equal(path, target)
      if (fail) throw Error('spawn')
    })
    if (fail) await assert.rejects(result, /spawn/)
    else await result
    assert.equal(await readFile(target, 'utf8'), fail ? 'old' : 'new')
  }
})
