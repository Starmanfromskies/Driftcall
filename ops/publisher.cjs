// Windows publisher. SSH and release signing use different keys.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { pipeline } = require('node:stream/promises')
const config = require('../desktop/host.json')
const { prepare } = require('../admin/publish.cjs')
const updates = require('../desktop/update.cjs')
const dir = path.join(process.env.LOCALAPPDATA || require('node:os').homedir(), 'LucidPublisher')
const profile = path.join(dir, config.host + '.json')
function protect(data, open = false) {
  const method = open ? 'Unprotect' : 'Protect'
  const cmd =
    "Add-Type -AssemblyName System.Security; $ErrorActionPreference='Stop'; $data=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::" +
    method +
    "($data,$null,'CurrentUser'))"
  return Buffer.from(
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
      windowsHide: true,
      input: Buffer.from(data).toString('base64'),
      encoding: 'utf8',
    }).trim(),
    'base64',
  )
}
const fingerprint = (k) =>
  'SHA256:' + crypto.createHash('sha256').update(k).digest('base64').replace(/=+$/, '')
function setup() {
  const { utils } = require('../admin/node_modules/ssh2')
  const trusted = JSON.parse(
    fs.readFileSync(path.join(process.env.APPDATA, 'Lucid Admin', 'ssh-hosts.json'), 'utf8'),
  )[config.host + ':22']
  if (!/^SHA256:[a-zA-Z0-9+/]{43}$/.test(trusted)) throw Error('Missing trusted core SSH fingerprint')
  fs.mkdirSync(dir, { recursive: true })
  if (!fs.existsSync(profile)) {
    const pair = utils.generateKeyPairSync('ed25519')
    const sealed = protect(pair.private)
    if (!protect(sealed, true).equals(Buffer.from(pair.private)))
      throw Error('Windows key protection unavailable')
    fs.writeFileSync(
      profile,
      JSON.stringify({ trusted, public: pair.public.trim(), sealed: sealed.toString('base64') }),
      { flag: 'wx' },
    )
  }
  const saved = JSON.parse(fs.readFileSync(profile))
  if (saved.trusted !== trusted || !/^ssh-ed25519 [A-Za-z0-9+/=]+$/.test(saved.public))
    throw Error('Check publisher identity')
  const vars = {
    public: saved.public,
    verifier: Buffer.from(config.publicKey).toString('base64'),
    pin: config.pin,
    receiver: fs.readFileSync(path.join(__dirname, 'receive-release.cjs')).toString('base64'),
  }
  const pre = Object.entries(vars)
    .map(([k, v]) => k + "='" + v + "'")
    .join('\n')
  const script = fs.readFileSync(path.join(__dirname, 'publisher-setup.sh'), 'utf8').replaceAll('\r', '')
  fs.writeFileSync(path.join(__dirname, '../release/register-publisher.sh'), pre + '\n' + script)
}
function envelope(release, key) {
  const linux = release.filename === 'linux-latest.json'
  const admin = release.filename === 'admin-latest.json'
  const fallback = !linux ? release.files[1] : undefined
  const header = Buffer.from(
    JSON.stringify(
      linux
        ? {
            channel: 'linux',
            manifest: JSON.parse(release.manifest),
          }
        : {
            admin,
            manifest: JSON.parse(release.manifest),
            full: fallback && { size: fallback.length, sha256: fallback.hash },
          },
    ),
  )
  const length = Buffer.alloc(4)
  length.writeUInt32BE(header.length)
  const signature = crypto.sign(null, Buffer.concat([Buffer.from('lucid-publish-v1\n'), header]), key)
  return Buffer.concat([length, signature, header])
}
async function publish(target) {
  const mode = target === true ? 'admin' : target === false ? 'client' : target
  const admin = mode === 'admin'
  const linux = mode === 'linux'
  const { Client } = require('../admin/node_modules/ssh2')
  const saved = JSON.parse(fs.readFileSync(profile))
  const file = path.join(
    __dirname,
    '../release',
    admin ? 'admin/updates/admin-latest.json' : linux ? 'updates/linux-latest.json' : 'updates/latest.json',
  )
  const release = prepare(file, updates)
  if (
    JSON.parse(release.manifest).version !==
    (admin ? require('../admin/package.json') : require('../package.json')).version
  )
    throw Error('Rebuild before publishing')
  const key = fs.readFileSync(
    process.env.DRIFTCALL_RELEASE_KEY ||
      path.join(require('node:os').homedir(), '.ssh', 'driftcall_release_ed25519.pem'),
  )
  const header = envelope(release, key)
  const ssh = new Client()
  let sent = 0,
    last = 0
  async function* upload() {
    yield header
    for (const f of release.files) {
      for await (const chunk of fs.createReadStream(f.file)) {
        sent += chunk.length
        if (sent - last > 10000000) {
          last = sent
          console.log(Math.floor(sent / 1e6) + ' MB sent')
        }
        yield chunk
      }
    }
  }
  try {
    await new Promise((ok, no) => {
      ssh.on('error', no)
      ssh.once('close', () => no(Error('Publisher disconnected')))
      ssh.once('ready', () => {
        ssh.exec('lucid-publish-v1', (err, stream) => {
          if (err) return no(err)
          let reply = ''
          stream.on('data', (d) => {
            reply = (reply + d).slice(-200)
          })
          stream.stderr.resume()
          stream.on('close', (code) =>
            code === 0 && reply.trim() === 'Published' ? ok() : no(Error('Release rejected or incomplete')),
          )
          pipeline(upload(), stream).catch(no)
        })
      })
      ssh.connect({
        host: config.host,
        port: 22,
        username: 'driftcall-deploy',
        privateKey: protect(Buffer.from(saved.sealed, 'base64'), true),
        hostVerifier: (k) => fingerprint(k) === saved.trusted,
        keepaliveInterval: 15000,
        readyTimeout: 20000,
      })
    })
    console.log('Verified upload', release.filename, sent)
  } finally {
    ssh.end()
  }
}
module.exports = { envelope, publish, configured: () => fs.existsSync(profile) }
if (require.main === module) {
  const mode = process.argv[2]
  if (mode === 'setup') setup()
  else if (['client', 'admin', 'linux'].includes(mode))
    publish(mode).catch((e) => {
      console.error(e.message)
      process.exitCode = 1
    })
  else throw Error('Use setup, client, admin or linux')
}
