const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { version } = require('../package.json')
const { formats, name, payload, validate, validateManifest } = require('../desktop/linux-update.cjs')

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

const manifest = { version, items }
for (const format of formats) validateManifest(manifest, '0.0.0', format)

fs.writeFileSync(path.join('release', name(version, 'update.json')), JSON.stringify(items, null, 2) + '\n')
fs.writeFileSync(
  path.join('release', name(version, 'SHA256SUMS.txt')),
  items.map((item) => item.sha256 + '  ' + item.file).join('\n') + '\n',
)
const updatesDir = path.resolve('release', 'updates')
fs.mkdirSync(updatesDir, { recursive: true })
fs.writeFileSync(path.join(updatesDir, 'linux-latest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(
  'Signed Linux release',
  version,
  items.map((item) => item.file + ' (' + item.size + ' bytes)').join(', '),
)
