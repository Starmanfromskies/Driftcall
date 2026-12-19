// Restricted read-only Lucid Diagnostic CLI using a DPAPI-protected Ed25519 key.
// Mirrors ops/publisher.cjs security model and pins the exact trusted core SSH fingerprint.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')
const config = require('../desktop/host.json')

const dir = path.join(process.env.LOCALAPPDATA || require('node:os').homedir(), 'LucidDiagnosticReader')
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
  const hostsFile = path.join(process.env.APPDATA, 'Lucid Admin', 'ssh-hosts.json')
  const trusted = JSON.parse(fs.readFileSync(hostsFile, 'utf8'))[config.host + ':22']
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
  const saved = JSON.parse(fs.readFileSync(profile, 'utf8'))
  if (saved.trusted !== trusted || !/^ssh-ed25519 [A-Za-z0-9+/=]+$/.test(saved.public))
    throw Error('Check diagnostic reader identity')
  const vars = {
    public: saved.public,
    pin: config.pin,
    reader: fs.readFileSync(path.join(__dirname, 'read-diagnostics.mjs')).toString('base64'),
  }
  const pre = Object.entries(vars)
    .map(([k, v]) => k + "='" + v + "'")
    .join('\n')
  const script = fs.readFileSync(path.join(__dirname, 'diag-reader-setup.sh'), 'utf8').replaceAll('\r', '')
  fs.mkdirSync(path.join(__dirname, '../release'), { recursive: true })
  const outPath = path.join(__dirname, '../release/register-diag-reader.sh')
  fs.writeFileSync(outPath, pre + '\n' + script)
  console.log('Generated', outPath)
  console.log(
    'Run once to activate: ssh root@' + config.host + " 'bash -s' < release/register-diag-reader.sh",
  )
}

async function query(req) {
  if (!fs.existsSync(profile)) {
    throw Error('Not configured. Run: node ops/diag-fetch.cjs setup')
  }
  const { Client } = require('../admin/node_modules/ssh2')
  const saved = JSON.parse(fs.readFileSync(profile, 'utf8'))
  const privateKey = protect(Buffer.from(saved.sealed, 'base64'), true)
  const ssh = new Client()
  return await new Promise((resolve, reject) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const done = (err, val) => {
      if (settled) return
      settled = true
      ssh.end()
      if (err) reject(err)
      else resolve(val)
    }
    ssh.on('error', (err) => done(err))
    ssh.on('ready', () => {
      ssh.exec('lucid-diag-readonly', (err, stream) => {
        if (err) return done(err)
        stream.on('data', (chunk) => {
          stdout += chunk.toString('utf8')
        })
        stream.stderr.on('data', (chunk) => {
          stderr += chunk.toString('utf8')
        })
        stream.on('close', (code) => {
          if (code !== 0) return done(Error(stderr.trim() || `Diagnostic reader exited with ${code}`))
          try {
            done(null, JSON.parse(stdout))
          } catch {
            done(Error('Invalid JSON from server diagnostic reader: ' + stdout.slice(0, 200)))
          }
        })
        stream.end(JSON.stringify(req))
      })
    })
    ssh.connect({
      host: config.host,
      port: 22,
      username: 'lucid-diag',
      privateKey,
      readyTimeout: 15000,
      hostVerifier: (key) => fingerprint(key) === saved.trusted,
    })
  })
}

function flagValue(args, name) {
  const idx = args.indexOf(name)
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : undefined
}

async function run() {
  const [cmd, ...rest] = process.argv.slice(2)
  if (cmd === 'setup') return setup()
  if (cmd === 'list') {
    const limit = Number(flagValue(rest, '--limit')) || 30
    const category = flagValue(rest, '--category')
    const data = await query({ action: 'list', limit, ...(category ? { category } : {}) })
    console.log(JSON.stringify(data, null, 2))
    return
  }
  if (cmd === 'summary') {
    const limit = Number(flagValue(rest, '--limit')) || 50
    const data = await query({ action: 'summary', limit })
    console.log(JSON.stringify(data, null, 2))
    return
  }
  if (cmd === 'get') {
    const id = Number(rest[0])
    if (!Number.isSafeInteger(id) || id <= 0) throw Error('Usage: node ops/diag-fetch.cjs get <reportId>')
    const data = await query({ action: 'get', id })
    console.log(JSON.stringify(data, null, 2))
    return
  }
  throw Error(
    'Usage: node ops/diag-fetch.cjs <setup | list [--limit N] [--category app|network|hardware] | summary [--limit N] | get <id>>',
  )
}

run().catch((err) => {
  console.error(err.message)
  process.exitCode = 1
})
