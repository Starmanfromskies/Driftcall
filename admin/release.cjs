const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto')
const { version } = require('./package.json')
const name = 'LucidAdmin-Setup-' + version + '.exe'
const dir = path.resolve(__dirname, '../release/admin')
const payload = fs.readFileSync(path.join(dir, name))
const sha256 = crypto.createHash('sha256').update(payload).digest('hex')
const key = fs.readFileSync(
  process.env.DRIFTCALL_RELEASE_KEY ||
    path.join(require('node:os').homedir(), '.ssh', 'driftcall_release_ed25519.pem'),
)
const size = payload.length
const signature = crypto
  .sign(null, Buffer.from(['lucid-admin', version, sha256, size].join('\n')), key)
  .toString('base64')
const info = { version, sha256, size, signature }
require('../desktop/update.cjs').verify(info, '0.0.0', true)
const dest = path.join(dir, 'updates')
fs.mkdirSync(dest, { recursive: true })
fs.copyFileSync(path.join(dir, name), path.join(dest, name))
fs.writeFileSync(path.join(dest, 'admin-latest.json'), JSON.stringify(info, null, 2))
console.log(name, sha256)
