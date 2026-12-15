// Verify signed Linux packages locally (--local) or against the live update host.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')
const updater = require('../desktop/linux-update.cjs')

async function run() {
  const version = require('../package.json').version
  if (process.argv.includes('--local')) {
    const manifestPath = path.resolve('release/updates/linux-latest.json')
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    assert.equal(manifest.version, version)
    const list = JSON.parse(
      fs.readFileSync(path.resolve('release', updater.name(version, 'update.json')), 'utf8'),
    )
    for (const format of updater.formats) {
      const checked = updater.validateManifest(manifest, '0.0.0', format)
      const listItem = updater.validate(
        list.find((x) => x.file === checked.file),
        checked.file,
      )
      assert.equal(listItem.sha256, checked.sha256)
      assert.equal(listItem.size, checked.size)
      const bytes = fs.readFileSync(path.resolve('release', checked.file))
      assert.equal(bytes.length, checked.size)
      assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), checked.sha256)
      console.log('Verified local signed Linux package:', checked.file, checked.size, checked.sha256)
    }
    return
  }
  for (const format of updater.formats) {
    const published = await updater.checkHost('0.0.0', format)
    assert.equal(published?.version, version)
    assert.equal(await updater.checkHost(version, format), null)
    console.log('Verified live Linux release:', published.file, published.size, published.sha256)
  }
}

run().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
