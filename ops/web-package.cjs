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
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function get(port, file) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: file }, (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          const buffer = Buffer.concat(chunks)
          resolve({ status: res.statusCode, headers: res.headers, body: buffer.toString('utf8'), buffer })
        })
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
    const manifest = await get(port, '/manifest.webmanifest')
    const sw = await get(port, '/sw.js')
    const touchIcon = await get(port, '/apple-touch-icon.png')
    if (page.status !== 200 || !page.body.includes('<div id="root">'))
      throw Error('The staged page is missing.')
    if (JSON.parse(served.body).version !== version) throw Error('The staged gateway serves another version.')
    if (manifest.status !== 200) throw Error('The staged PWA manifest is missing.')
    const parsedManifest = JSON.parse(manifest.body)
    if (
      parsedManifest.display !== 'standalone' ||
      parsedManifest.id !== './' ||
      parsedManifest.start_url !== './' ||
      parsedManifest.scope !== './'
    ) {
      throw Error(
        `The staged PWA manifest is invalid (display=${parsedManifest.display}, id=${parsedManifest.id}, start_url=${parsedManifest.start_url}, scope=${parsedManifest.scope}).`,
      )
    }
    if (sw.status !== 200 || !sw.body.includes('lucid-web-'))
      throw Error('The staged service worker is missing.')
    if (touchIcon.status !== 200 || !touchIcon.buffer.subarray(0, 8).equals(pngSignature))
      throw Error('The staged apple-touch-icon is not a valid PNG.')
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
