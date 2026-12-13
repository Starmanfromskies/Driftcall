// Windows 10/11 includes tar.exe and the OpenSSH client. SSH handles credentials.
const { spawn, execFileSync } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const { host } = require('../desktop/host.json')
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
const manifest = JSON.parse(fs.readFileSync('release/latest.json'))
require('../desktop/update.cjs').verify(manifest, '0.0.0')
const filename = 'Driftcall-Setup-' + manifest.version + '.exe'
const command = [
  'set -eu',
  'cd /opt/driftcall/updates',
  'dir=$(mktemp -d .stage-XXXXXXXX)',
  'tar -xf - -C "$dir"',
  'cd "$dir"',
  'echo "' + manifest.sha256 + '  ' + filename + '" | sha256sum -c -',
  'chmod 644 ' + filename + ' latest.json',
  'mv ' + filename + ' ../',
  'mv latest.json ../',
  'cd ..',
  'rmdir "$dir"',
].join('; ')
const pack = spawn('tar', ['-cf', '-', '-C', 'release', filename, 'latest.json'], {
  stdio: ['ignore', 'pipe', 'inherit'],
})
const ssh = spawn('ssh', ['root@' + host, command], { stdio: ['pipe', 'inherit', 'inherit'] })
pack.stdout.pipe(ssh.stdin)
ssh.stdin.on('error', () => pack.kill())
ssh.once('close', (code) => {
  if (code === 0) console.log('Published Driftcall ' + manifest.version)
  else {
    console.error('Upload incomplete. Retry with npm run publish:windows -- --upload-only')
    process.exitCode = 1
  }
})
