const { readFileSync, createReadStream, existsSync } = require('node:fs')
const { basename, dirname, join } = require('node:path')
const { createHash } = require('node:crypto')
const { pipeline } = require('node:stream/promises')
const linuxUpdaterPath = existsSync(join(__dirname, 'desktop/linux-update.cjs'))
  ? join(__dirname, 'desktop/linux-update.cjs')
  : join(__dirname, '../desktop/linux-update.cjs')
const linuxUpdater = require(linuxUpdaterPath)

// Verify locally before opening SSH. Only fixed release names enter the remote command.
function prepare(path, updates) {
  const filename = basename(path),
    admin = filename === 'admin-latest.json',
    linux = filename === 'linux-latest.json'
  if (!admin && !linux && filename !== 'latest.json')
    throw Error('Choose latest.json, admin-latest.json or linux-latest.json.')
  const manifest = readFileSync(path)
  const info = JSON.parse(manifest)
  const dir = dirname(path)
  if (linux) {
    const parent = dirname(dir)
    const files = linuxUpdater.formats.map((format) => {
      const checked = linuxUpdater.validateManifest(info, '0.0.0', format)
      const direct = join(dir, checked.file)
      const fallback = join(parent, checked.file)
      const file = existsSync(direct) ? direct : fallback
      const bytes = readFileSync(file)
      const hash = createHash('sha256').update(bytes).digest('hex')
      if (hash !== checked.sha256 || bytes.length !== checked.size)
        throw Error('Linux package does not match the signed manifest.')
      return { file, name: checked.file, hash, length: bytes.length }
    })
    return { files, filename, manifest }
  }
  if (!updates.verify(info, '0.0.0', admin)) throw Error('Invalid release.')
  const asset = (admin ? 'LucidAdmin' : 'Driftcall') + '-Setup-' + info.version + '.exe'
  const full = (admin ? 'LucidAdmin-Full-' : 'Driftcall-Full-') + info.version + '.exe'
  const names = [asset]
  if (existsSync(join(dir, full))) names.push(full)
  const files = names.map((name) => {
    const file = join(dir, name)
    const bytes = readFileSync(file)
    const hash = createHash('sha256').update(bytes).digest('hex')
    if (name === asset && (hash !== info.sha256 || bytes.length !== info.size))
      throw Error('Installer does not match the signed manifest.')
    return { file, name, hash, length: bytes.length }
  })
  return { files, filename, manifest }
}
async function publish(ssh, release, progress) {
  const { files, filename, manifest } = release
  const command = [
    'set -eu',
    'if [ -f /opt/lucid-media/media-endpoint ]; then u=""; [ -r /opt/lucid-media/service.env ] && u=$(sed -n \'s/^UPDATES=//p\' /opt/lucid-media/service.env | tr -d \'\\r\'); cd "${u:-/opt/lucid-media/updates}"; else cd /opt/driftcall/updates; fi',
    'd=$(mktemp -d .stage-XXXXXXXX)',
    'cd "$d"',
    ...files.flatMap((f) => [
      'head -c ' + f.length + ' > ' + f.name,
      'echo "' + f.hash + '  ' + f.name + '" | sha256sum -c -',
    ]),
    "printf '%s' '" + manifest.toString('base64') + "' | base64 -d > " + filename,
    'chmod 644 *',
    'mv ' + files.map((f) => f.name).join(' ') + ' ../',
    'mv ' + filename + ' ../',
    'cd ..',
    'rmdir "$d"',
  ].join('; ')
  const stream = await new Promise((ok, no) => ssh.exec(command, (err, ch) => (err ? no(err) : ok(ch))))
  stream.resume()
  stream.stderr.resume()
  let done = 0,
    last = -1
  const total = files.reduce((n, f) => n + f.length, 0)
  async function* content() {
    for (const f of files)
      for await (const chunk of createReadStream(f.file)) {
        done += chunk.length
        const pct = Math.floor((done / total) * 100)
        if (last !== pct) progress('Uploading ' + (last = pct) + '%')
        yield chunk
      }
  }
  await Promise.all([
    new Promise((ok, no) =>
      stream.once('close', (code) =>
        code === 0 ? ok() : no(Error('Publish failed. Check update directory permissions and disk space.')),
      ),
    ),
    pipeline(content(), stream),
  ])
}
module.exports = { prepare, publish }
