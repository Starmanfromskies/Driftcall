// Packages the Lucid web version for a release: release/web/Lucid-Web-<version>.zip and its
// SHA-256 file. Run `npm run package:web`, which builds dist-web/ first.
//
// The archive unpacks to a folder that runs as is with `node web/server.mjs`: the browser build,
// the gateway and the public core certificate. It holds no keys or credentials. Before
// archiving, the staged gateway is started on a free loopback port and must serve this version.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const http = require('node:http')
const { spawn, execFileSync } = require('node:child_process')

const root = path.join(__dirname, '..')
const { version } = require('../package.json')
const built = JSON.parse(fs.readFileSync(path.join(root, 'dist-web', 'version.json'), 'utf8')).version
if (built !== version) throw Error(`dist-web is ${built}, package.json is ${version}. Run npm run build:web.`)

const out = path.join(root, 'release', 'web')
const name = 'lucid-web-' + version
const stage = path.join(out, name)
const zip = path.join(out, 'Lucid-Web-' + version + '.zip')
fs.rmSync(stage, { recursive: true, force: true })
fs.rmSync(zip, { force: true })
fs.mkdirSync(path.join(stage, 'web'), { recursive: true })
fs.mkdirSync(path.join(stage, 'desktop'), { recursive: true })
fs.cpSync(path.join(root, 'dist-web'), path.join(stage, 'dist-web'), { recursive: true })
fs.copyFileSync(path.join(root, 'web', 'server.mjs'), path.join(stage, 'web', 'server.mjs'))
for (const file of ['host.json', 'server.crt'])
  fs.copyFileSync(path.join(root, 'desktop', file), path.join(stage, 'desktop', file))

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = require('node:net').createServer().listen(0, '127.0.0.1')
    probe.on('error', reject)
    probe.on('listening', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}
function get(port, file) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: file }, (res) => {
        let raw = ''
        res.on('data', (chunk) => (raw += chunk))
        res.on('end', () => resolve({ status: res.statusCode, body: raw }))
      })
      .on('error', reject)
  })
}

async function smoke() {
  const port = await freePort()
  const child = spawn(process.execPath, [path.join(stage, 'web', 'server.mjs')], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', LUCID_WEB_ROOT: '', LUCID_HOST_DIR: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    let ready = ''
    child.stdout.on('data', (chunk) => (ready += chunk))
    for (let i = 0; !ready.includes('Lucid web on'); i++) {
      if (child.exitCode !== null || i > 100) throw Error('The staged gateway did not start.')
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    const page = await get(port, '/')
    const served = await get(port, '/version.json')
    if (page.status !== 200 || !page.body.includes('<div id="root">'))
      throw Error('The staged page is missing.')
    if (JSON.parse(served.body).version !== version) throw Error('The staged gateway serves another version.')
  } finally {
    child.kill()
  }
}

smoke()
  .then(() => {
    // Windows 10+ and macOS ship bsdtar, which writes zip archives with -a. Name it on Windows,
    // because Git Bash puts GNU tar first on PATH.
    const tar =
      process.platform === 'win32'
        ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
        : 'tar'
    execFileSync(tar, ['-a', '-c', '-f', path.basename(zip), name], { cwd: out, stdio: 'inherit' })
    fs.rmSync(stage, { recursive: true, force: true })
    const digest = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
    fs.writeFileSync(zip + '.sha256', digest + '  ' + path.basename(zip) + '\n')
    console.log(path.relative(root, zip) + ' ' + fs.statSync(zip).size + ' bytes')
    console.log('SHA-256 ' + digest)
  })
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
