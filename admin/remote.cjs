const { Client } = require('ssh2')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { isIPv4 } = require('node:net')
function validate(host) {
  if (
    typeof host !== 'string' ||
    host.length > 253 ||
    !(isIPv4(host) || /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host))
  )
    throw Error('Use an IPv4 address or a domain name.')
  return host
}
function script(root, host, core, mode) {
  validate(host)
  validate(core)
  const files = [
    'server/index.mjs',
    'server/fleet.mjs',
    'server/admin.mjs',
    'server/node.mjs',
    'server/customization.mjs',
    'server/livekit.mjs',
    'server/store.mjs',
    'server/package.json',
    'server/package-lock.json',
    'ops/prepare.sh',
    'ops/backup.mjs',
    'ops/driftcall.service',
    'ops/drift-media.service',
    'desktop/server.crt',
  ]
  const staging = files.map((file) => {
    const target = file.startsWith('ops/') ? file.slice(4) : file.startsWith('desktop/') ? 'core.crt' : file
    return "printf '%s' '" + readFileSync(join(root, file)).toString('base64') + "' | base64 -d > " + target
  })
  const commands = [
    'set -euo pipefail',
    'umask 077',
    'work=$(mktemp -d)',
    'trap \'rm -rf -- "$work"\' EXIT',
    'cd "$work"',
    'mkdir server',
    'endpoint=' + host,
    'core=' + core,
  ]
  if (mode !== 'attach') {
    const name = mode === 'upgrade' ? 'upgrade.sh' : 'prepare-node.sh'
    commands.push(
      ...staging,
      '(',
      readFileSync(join(__dirname, name), 'utf8').replaceAll('\r', ''),
      ') </dev/null',
    )
  }
  if (mode !== 'upgrade')
    commands.push(
      'test "$(cat /etc/driftcall/media-endpoint)" = "$endpoint"',
      'grep -Fxq "CORE=$core" /etc/driftcall/service.env',
      'echo LUCID_RESULT',
      'grep -E "^LK_(KEY|SECRET)=" /etc/driftcall/service.env',
      'cat /etc/driftcall/tls.crt',
    )
  return commands.join('\n') + '\n'
}
async function run(options, root, core, verify, onStage, release) {
  const { mode, username, password, privateKey } = options
  const host = validate(options.host.trim().toLowerCase())
  const endpoint = validate((options.endpoint || host).trim().toLowerCase())
  const port = Number(options.port)
  if (
    !['upgrade', 'install', 'attach', 'publish'].includes(mode) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !/^[_a-z][_a-z0-9-]{0,31}$/.test(username)
  )
    throw Error('Invalid SSH options.')
  if (['install', 'attach'].includes(mode) && (!options.name?.trim() || options.name.trim().length > 48))
    throw Error('Use 1–48 characters for the location name.')
  if (['install', 'attach'].includes(mode) && endpoint === core) throw Error('Use a separate host for media.')
  const input = release ? null : script(root, endpoint, core, mode)
  const ssh = new Client()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error('SSH timed out. Check the target service before retrying.')),
      900000,
    )
    timer.unref()
    ssh.once('error', () => reject(Error('SSH failed. Check your credentials, host key and network.')))
    ssh.once('close', () => {
      clearTimeout(timer)
      reject(Error('SSH connection closed.'))
    })
    ssh.once('ready', () => {
      if (release) {
        require('./publish.cjs').publish(ssh, release, onStage).then(resolve, reject)
        return
      }
      onStage(
        mode === 'upgrade'
          ? 'Backing up and updating the core…'
          : mode === 'attach'
            ? 'Reading node configuration…'
            : 'Installing Node.js, LiveKit and the gateway…',
      )
      ssh.exec(username === 'root' ? 'bash -s' : 'sudo -n bash -s', (err, stream) => {
        if (err) return reject(Error('Could not start the installer.'))
        let output = '',
          errors = ''
        stream.on('data', (data) => {
          output = (output + data).slice(-8192)
        })
        stream.stderr.on('data', (data) => {
          errors = (errors + data).slice(-4096)
        })
        stream.on('error', () => reject(Error('Connection interrupted.')))
        stream.on('close', (code) => {
          if (code !== 0)
            return reject(
              Error(
                'SSH operation failed at ' +
                  (/Failed at (\w+)/.exec(errors)?.[1] || 'setup') +
                  '. Check prerequisites, sudo and service status.',
              ),
            )
          if (mode === 'upgrade') return resolve()
          const result = output.split('LUCID_RESULT\n').at(-1)
          const lk = /LK_KEY=(DC[a-f0-9]{20})/.exec(result)?.[1],
            secret = /LK_SECRET=([a-f0-9]{64})/.exec(result)?.[1]
          const cert = /-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/.exec(result)?.[0]
          if (!cert || !lk || !secret) return reject(Error('Incomplete node configuration.'))
          resolve({ op: 'nodeAdd', host: endpoint, name: options.name, lk, secret, cert })
        })
        stream.end(input)
      })
    })
    ssh.connect({
      host,
      port,
      username,
      ...(privateKey ? { privateKey, passphrase: password || undefined } : { password }),
      readyTimeout: 90000,
      keepaliveInterval: 15000,
      hostVerifier: (key, cb) => {
        const fingerprint = 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '')
        verify(host, port, fingerprint).then(cb, () => cb(false))
      },
    })
  }).finally(() => ssh.end())
}
module.exports = { run, script, validate }
