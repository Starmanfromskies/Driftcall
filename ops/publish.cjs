// Windows 10/11 includes tar.exe and the OpenSSH client. SSH handles credentials.
// DRIFTCALL_DEPLOY_USER selects the SSH account. Hosts prepared for it use driftcall-deploy.
const { spawn, execFileSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const { host } = require('../desktop/host.json')
const user = process.env.DRIFTCALL_DEPLOY_USER || 'root'
if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(user))
  throw Error('DRIFTCALL_DEPLOY_USER is not a valid Linux user name')
const root = path.resolve(__dirname, '..')
process.chdir(root)
function npm(args) {
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: 'inherit' })
}
const version = process.argv[2]
if (version !== '--upload-only') {
  if (!/^\d+\.\d+\.\d+$/.test(version))
    throw Error('Use npm run publish:windows -- 1.0.1 or npm run publish:windows -- --upload-only')
  if (version !== require('../package.json').version) npm(['version', version, '--no-git-tag-version'])
  npm(['run', 'release:windows'])
}
const publisher = require('./publisher.cjs')
if (!process.env.DRIFTCALL_DEPLOY_USER && publisher.configured()) {
  publisher.publish(false).catch((err) => {
    console.error(err.message)
    process.exitCode = 1
  })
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
  'cd /opt/driftcall/updates',
  'dir=$(mktemp -d .stage-XXXXXXXX)',
  'trap \'rm -rf -- "/opt/driftcall/updates/$dir"\' EXIT',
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
const ssh = spawn('ssh', [...options, user + '@' + host, command], { stdio: ['pipe', 'inherit', 'inherit'] })
pack.stdout.pipe(ssh.stdin)
ssh.stdin.on('error', () => pack.kill())
ssh.once('close', (code) => {
  if (code === 0) console.log('Published Lucid ' + manifest.version)
  else {
    console.error('Upload incomplete. Retry with npm run publish:windows -- --upload-only')
    process.exitCode = 1
  }
})
