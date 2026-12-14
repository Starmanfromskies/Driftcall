// Exercise the exact desktop update checker against the current distribution host.
// This command never starts the installer. Pass --download to hash the full payload.
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const updater = require('../desktop/update.cjs')

async function run() {
  const version = require('../package.json').version
  const published = await updater.check('0.0.0')
  assert.equal(published?.version, version)
  assert.equal(await updater.check(version), null)
  assert.throws(() => updater.verify({ ...published, size: published.size + 1 }, '0.0.0'))
  assert.throws(() => updater.verify({ ...published, sha256: '0'.repeat(64) }, '0.0.0'))
  console.log('Verified release', published.version, published.sha256)
  if (process.argv.includes('--download')) {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'driftcall-verify-'))
    try {
      const file = await updater.install(published, folder, (n) => {
        if (n % 20 === 0) console.log(n + '%')
      })
      assert.equal((await fs.stat(file)).size, published.size)
      await fs.unlink(file)
      console.log('Signed installer checksum matches')
    } finally {
      await fs.rm(folder, { recursive: true, force: true })
    }
  }
}

run().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
