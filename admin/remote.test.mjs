import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes, createHash } from 'node:crypto'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import ssh from 'ssh2'
import remote from './remote.cjs'
import releases from './publish.cjs'
const root = resolve('..')
test('host validation and generated Bash syntax for every mode', () => {
  for (const bad of ['x.test;exit', '10.1.1.1:22', 'https://foo.org', '-o', 'bad test', 'x.test\nwhoami'])
    assert.throws(() => remote.validate(bad))
  const git = 'C:/Program Files/Git/bin/bash.exe'
  for (const mode of ['install', 'upgrade', 'attach']) {
    const input = remote.script(root, 'voice.example.org', '127.0.0.1', mode)
    execFileSync(existsSync(git) ? git : 'bash', ['-n'], { input })
    if (mode === 'install') assert.match(input, /bash prepare.sh/)
  }
})
test('SSH verifies host key before authentication, registers prepared node, streams signed release', async (t) => {
  const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
    type: 'pkcs1',
    format: 'pem',
  })
  const password = randomBytes(16).toString('hex')
  const secret = randomBytes(32).toString('hex')
  const dir = mkdtempSync(join(tmpdir(), 'lucid-publish-'))
  const payload = randomBytes(1320300)
  const filename = 'LucidAdmin-Setup-1.0.1.exe',
    manifest = join(dir, 'admin-latest.json')
  writeFileSync(join(dir, filename), payload)
  writeFileSync(
    manifest,
    JSON.stringify({
      version: '1.0.1',
      size: payload.length,
      sha256: createHash('sha256').update(payload).digest('hex'),
    }),
  )
  const checks = { verify: (_info, _v, admin) => admin }
  const release = releases.prepare(manifest, checks)
  let authenticated = false,
    received
  const server = new ssh.Server({ hostKeys: [key] }, (client) => {
    client.on('error', () => {})
    client.on('authentication', (ctx) => {
      if (ctx.method === 'password' && ctx.password === password) {
        authenticated = true
        ctx.accept()
      } else ctx.reject()
    })
    client.on('ready', () =>
      client.on('session', (accept) => {
        accept().on('exec', (ok, _no, info) => {
          const stream = ok(),
            chunks = []
          stream.on('data', (chunk) => chunks.push(chunk))
          stream.on('end', () => {
            const input = Buffer.concat(chunks)
            if (info.command === 'bash -s') {
              assert.ok(!input.toString().includes(password))
              stream.write(
                'LUCID_RESULT\nLK_KEY=DC00000000000000000000\nLK_SECRET=' +
                  secret +
                  '\n' +
                  readFileSync('../desktop/server.crt', 'utf8'),
              )
            } else {
              received = input
              assert.match(info.command, /sha256sum -c/)
              assert.match(info.command, /mv admin-latest.json/)
            }
            stream.exit(0)
            stream.end()
          })
        })
      }),
    )
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const options = {
    host: '127.0.0.1',
    port: server.address().port,
    username: 'root',
    password,
    mode: 'attach',
    name: 'Test',
  }
  await assert.rejects(
    remote.run(
      options,
      root,
      'core.example.org',
      async () => false,
      () => {},
    ),
  )
  assert.equal(authenticated, false)
  const verify = async (_host, _port, fingerprint) => fingerprint.startsWith('SHA256:')
  const result = await remote.run(options, root, 'core.example.org', verify, () => {})
  assert.equal(result.secret, secret)
  assert.equal(result.op, 'nodeAdd')
  await remote.run({ ...options, mode: 'publish' }, root, 'core.example.org', verify, () => {}, release)
  assert.deepEqual(received, payload)
  writeFileSync(join(dir, filename), 'broken')
  assert.throws(() => releases.prepare(manifest, checks))
})
