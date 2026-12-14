const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { version } = require('../package.json')
const { formats, name, payload, validate } = require('../desktop/linux-update.cjs')
const key = fs.readFileSync(
  process.env.DRIFTCALL_RELEASE_KEY ||
    path.join(require('node:os').homedir(), '.ssh', 'driftcall_release_ed25519.pem'),
)
const items = formats.map((format) => {
  const file = name(version, format)
  const data = fs.readFileSync(path.join('release', file))
  const item = { file, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') }
  item.signature = crypto.sign(null, payload(item), key).toString('base64')
  return validate(item, file)
})
fs.writeFileSync(path.join('release', name(version, 'update.json')), JSON.stringify(items, null, 2) + '\n')
