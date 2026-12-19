// Windows 10/11 includes tar.exe and the OpenSSH client. SSH handles credentials.
// DRIFTCALL_DEPLOY_USER selects the SSH account. Hosts prepared for it use driftcall-deploy.
// By default publishes to the Preferred Update/Traffic Server (via --host, DRIFTCALL_UPDATE_HOST,
// desktop/host.json updateHost, or live /routes updateOrigin) unless --core is passed.
const { spawn, execFileSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const hostConfig = require('../desktop/host.json')
const network = require('../desktop/network.cjs')

const HOST_RE = /^[a-z0-9][a-z0-9.-]{0,252}$/
const user = process.env.DRIFTCALL_DEPLOY_USER || 'root'
if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(user))
  throw Error('DRIFTCALL_DEPLOY_USER is not a valid Linux user name')

const root = path.resolve(__dirname, '..')
process.chdir(root)

function parseArgs(argv) {
  let version = ''
  let explicitHost = ''
  let forceCore = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--core') {
      forceCore = true
    } else if (arg === '--host') {
      explicitHost = argv[++i] || ''
      if (!explicitHost) throw Error('Missing value for --host')
    } else if (arg.startsWith('--host=')) {
      explicitHost = arg.slice('--host='.length)
    } else if (!version) {
      version = arg
    }
  }
  return { version, explicitHost, forceCore }
}

async function resolveTargetHost({ explicitHost, forceCore }) {
  if (explicitHost) {
    if (!HOST_RE.test(explicitHost)) throw Error('Invalid target host: ' + explicitHost)
    return explicitHost
  }
  if (forceCore) return hostConfig.host
  if (process.env.DRIFTCALL_UPDATE_HOST) {
    const envHost = process.env.DRIFTCALL_UPDATE_HOST.trim()
    if (!HOST_RE.test(envHost)) throw Error('Invalid DRIFTCALL_UPDATE_HOST: ' + envHost)
    return envHost
  }
  if (typeof hostConfig.updateHost === 'string' && HOST_RE.test(hostConfig.updateHost)) {
    return hostConfig.updateHost
  }
  for (const endpoint of network.allCores()) {
    try {
      const routes = await network.request(endpoint, '/routes', null, null, 2500)
      if (routes?.updateOrigin?.host && HOST_RE.test(routes.updateOrigin.host)) {
        return routes.updateOrigin.host
      }
      const updateNode = Array.isArray(routes?.nodes)
        ? routes.nodes.find((n) => n?.updates && HOST_RE.test(n.host))
        : null
      if (updateNode) return updateNode.host
      break
    } catch {}
  }
  return hostConfig.host
}

function npm(args) {
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: 'inherit' })
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const version = opts.version
  if (version !== '--upload-only') {
    if (!/^\d+\.\d+\.\d+$/.test(version))
      throw Error(
        'Use npm run publish:windows -- 1.0.1 [--host <host> | --core] or npm run publish:windows -- --upload-only',
      )
    if (version !== require('../package.json').version) npm(['version', version, '--no-git-tag-version'])
    npm(['run', 'release:windows'])
  }

  const targetHost = await resolveTargetHost(opts)
  if (targetHost !== hostConfig.host) {
    console.log('Publishing to preferred update server ' + targetHost + '...')
  } else {
    console.log('Publishing to core server ' + targetHost + '...')
  }

  const publisher = require('./publisher.cjs')
  if (!process.env.DRIFTCALL_DEPLOY_USER && publisher.configured(targetHost)) {
    await publisher.publish(false, targetHost)
    return
  }

  const dir = 'release/updates'
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'latest.json')))
  require('../desktop/update.cjs').verify(manifest, '0.0.0')
  if (manifest.version !== require('../package.json').version) throw Error('Rebuild before publishing')
  const filename = 'Driftcall-Setup-' + manifest.version + '.exe'
  const fallback = 'Driftcall-Full-' + manifest.version + '.exe'
  const files = [filename]
  const hash = (file) => require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  if (hash(path.join(dir, filename)) !== manifest.sha256) throw Error('Signed installer mismatch')
  const fullHash = hash(path.join('release', filename))
  if (fullHash !== manifest.sha256) {
    if (hash(path.join(dir, fallback)) !== fullHash) throw Error('Full installer mismatch')
    files.push(fallback)
  }
  const command = [
    'set -eu',
    'if [ -f /opt/lucid-media/media-endpoint ] || [ -d /opt/lucid-media/updates ]; then UPDATE_DIR=/opt/lucid-media/updates; else UPDATE_DIR=/opt/driftcall/updates; fi',
    'cd "$UPDATE_DIR"',
    'dir=$(mktemp -d .stage-XXXXXXXX)',
    'trap \'rm -rf -- "$UPDATE_DIR/$dir"\' EXIT',
    'tar -xf - -C "$dir"',
    'cd "$dir"',
    ...files.map(
      (file) =>
        'echo "' + (file === filename ? manifest.sha256 : fullHash) + '  ' + file + '" | sha256sum -c -',
    ),
    'chmod 644 ' + files.join(' ') + ' latest.json',
    'mv ' + files.join(' ') + ' ../',
    'mv latest.json ../',
    'cd ..',
    'rmdir "$dir"',
  ].join('; ')
  const pack = spawn('tar', ['-cf', '-', '-C', dir, ...files, 'latest.json'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const knownHosts = process.env.DRIFTCALL_KNOWN_HOSTS
  const options = knownHosts
    ? ['-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=' + path.resolve(knownHosts)]
    : []
  const ssh = spawn('ssh', [...options, user + '@' + targetHost, command], {
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  pack.stdout.pipe(ssh.stdin)
  ssh.stdin.on('error', () => pack.kill())
  await new Promise((resolve) => {
    ssh.once('close', (code) => {
      if (code === 0) console.log('Published Lucid ' + manifest.version + ' to ' + targetHost)
      else {
        console.error('Upload incomplete. Retry with npm run publish:windows -- --upload-only')
        process.exitCode = 1
      }
      resolve()
    })
  })
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message)
    process.exitCode = 1
  })
}

module.exports = { parseArgs, resolveTargetHost }
