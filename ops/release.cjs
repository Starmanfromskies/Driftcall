// Run from the repository root after building a new version.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto')
const { version } = require('../package.json')
const source = path.join('release', 'Driftcall-Setup-' + version + '.exe')
const hash = crypto.createHash('sha256')
const size = fs.statSync(source).size
const input = fs.createReadStream(source)
input.on('data', (chunk) => hash.update(chunk))
input.on('end', () => {
  const sha256 = hash.digest('hex')
  const key = fs.readFileSync(
    process.env.DRIFTCALL_RELEASE_KEY ||
      path.join(require('node:os').homedir(), '.ssh', 'driftcall_release_ed25519.pem'),
  )
  const signature = crypto.sign(null, Buffer.from([version, sha256, size].join('\n')), key).toString('base64')
  const manifest = { version, sha256, size, signature }
  require('../desktop/update.cjs').verify(manifest, '0.0.0')
  fs.writeFileSync('release/latest.json', JSON.stringify(manifest, null, 2))
  console.log(source, sha256)
})
