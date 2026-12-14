// Forced SSH command, installed root-owned outside the writable update directory.
// Only an envelope signed by the release key may choose bytes for a fixed feed.
const fs = require('node:fs')
const crypto = require('node:crypto')
const { join } = require('node:path')
function receive(dir, key, fd = 0) {
  function read(n) {
    const data = Buffer.alloc(n)
    let offset = 0
    while (offset < n) {
      const size = fs.readSync(fd, data, offset, n - offset, null)
      if (!size) throw Error('Incomplete upload')
      offset += size
    }
    return data
  }
  const length = read(4).readUInt32BE()
  if (length > 16384) throw Error('Invalid header')
  const signature = read(64)
  const header = read(length)
  if (!crypto.verify(null, Buffer.concat([Buffer.from('lucid-publish-v1\n'), header]), key, signature))
    throw Error('Invalid signature')
  const { admin, manifest, full } = JSON.parse(header)
  const { version, sha256, size } = manifest
  if (
    typeof admin !== 'boolean' ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) ||
    !crypto.verify(
      null,
      Buffer.from([...(admin ? ['lucid-admin'] : []), version, sha256, size].join('\n')),
      key,
      Buffer.from(manifest.signature, 'base64'),
    )
  )
    throw Error('Invalid release')
  const name = admin ? 'admin-latest.json' : 'latest.json'
  const prefix = admin ? 'LucidAdmin' : 'Driftcall'
  const dest = join(dir, name)
  const stage = fs.mkdtempSync(join(dir, '.publish-'))
  try {
    const files = []
    function take(kind, file) {
      if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > 512 * 1024 * 1024)
        throw Error('Invalid size')
      const asset = prefix + '-' + kind + '-' + version + '.exe'
      const path = join(stage, asset)
      const out = fs.openSync(path, 'wx')
      const hash = crypto.createHash('sha256')
      try {
        for (let left = file.size; left > 0;) {
          const data = read(Math.min(left, 256 * 1024))
          hash.update(data)
          fs.writeFileSync(out, data)
          left -= data.length
        }
      } finally {
        fs.closeSync(out)
      }
      if (hash.digest('hex') !== file.sha256) throw Error('Incorrect checksum')
      fs.chmodSync(path, 0o644)
      files.push(asset)
    }
    take('Setup', manifest)
    if (full) take('Full', full)
    fs.writeFileSync(join(stage, name), JSON.stringify(manifest, null, 2))
    fs.chmodSync(join(stage, name), 0o644)
    if (fs.existsSync(dest)) {
      const previous = JSON.parse(fs.readFileSync(dest, 'utf8'))
      const old = previous.version.split('.').map(Number)
      const diff = version
        .split('.')
        .map((n, i) => +n - old[i])
        .find(Boolean)
      if (diff < 0 || (!diff && previous.sha256 !== sha256))
        throw Error('Refusing to overwrite newer release')
      if (diff > 0) {
        const backup = 'previous-' + (admin ? 'admin-' : '') + version + '.json'
        fs.copyFileSync(dest, join(stage, backup))
        fs.renameSync(join(stage, backup), join(dir, backup))
      }
    }
    for (const asset of [...files, name]) fs.renameSync(join(stage, asset), join(dir, asset))
  } finally {
    fs.rmSync(stage, { recursive: true, force: true })
  }
}
module.exports = { receive }
if (require.main === module) {
  if (process.env.SSH_ORIGINAL_COMMAND !== 'lucid-publish-v1') process.exit(2)
  receive('/opt/driftcall/updates', fs.readFileSync('/opt/driftcall/publisher.pub'))
  console.log('Published')
}
