import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import authStoreModule from './auth-store.cjs'
import helloModule from './hello.cjs'

const { createAuthStore, makeSshKey, normalizeHost, normalizePort } = authStoreModule
const { createHello, sanitizeMessage } = helloModule

function fakeCrypto(enabled = true) {
  const xorKey = 0x5a
  return {
    isEncryptionAvailable: () => enabled,
    encryptString: (plain) => {
      const buf = Buffer.from(String(plain), 'utf8')
      return Buffer.from(buf.map((b) => b ^ xorKey))
    },
    decryptString: (cipher) => {
      const buf = Buffer.from(cipher)
      return Buffer.from(buf.map((b) => b ^ xorKey)).toString('utf8')
    },
  }
}

test('auth-store encrypts login and SSH credentials, redacts metadata, and supports forgetting', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lucid-admin-auth-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  assert.equal(normalizeHost('  Core.Example.ORG  '), 'core.example.org')
  assert.equal(normalizePort('2222'), 2222)
  assert.equal(normalizePort('invalid'), 22)
  assert.equal(makeSshKey('Core.Example.ORG', 2222), 'core.example.org:2222')

  const store = createAuthStore(dir, fakeCrypto(true))
  assert.equal(store.available(), true)
  assert.deepEqual(store.getLoginMeta(), {
    hasSavedLogin: false,
    username: '',
    helloEnabled: false,
    savedAt: 0,
  })
  assert.equal(store.loadLogin(), null)

  // Save owner login with Windows Hello enabled
  const loginMeta = store.saveLogin({
    username: 'alex',
    password: 'super-secret-owner-password',
    helloEnabled: true,
  })
  assert.equal(loginMeta.hasSavedLogin, true)
  assert.equal(loginMeta.username, 'alex')
  assert.equal(loginMeta.helloEnabled, true)
  assert.ok(loginMeta.savedAt > 0)
  assert.equal('password' in loginMeta, false)
  assert.equal('secret' in loginMeta, false)

  // Vault on disk must never contain plaintext secrets
  const diskBeforeSsh = readFileSync(store.path, 'utf8')
  assert.ok(!diskBeforeSsh.includes('super-secret-owner-password'))

  // Round-trip login load
  const loadedLogin = store.loadLogin()
  assert.equal(loadedLogin.username, 'alex')
  assert.equal(loadedLogin.password, 'super-secret-owner-password')
  assert.equal(loadedLogin.helloEnabled, true)

  // Save SSH credentials and verify redaction in getSshMeta / listSshMeta
  const sshMeta = store.saveSsh({
    host: 'EU-Core.Example.ORG',
    port: 2222,
    username: 'operator',
    method: 'password',
    password: 'ssh-secret-password',
    sudo: 'sudo-secret-pass',
  })
  assert.equal(sshMeta.host, 'eu-core.example.org')
  assert.equal(sshMeta.port, 2222)
  assert.equal(sshMeta.username, 'operator')
  assert.equal(sshMeta.method, 'password')
  assert.equal(sshMeta.hasPassword, true)
  assert.equal(sshMeta.hasSudo, true)
  assert.equal('password' in sshMeta, false)
  assert.equal('sudo' in sshMeta, false)
  assert.equal('secret' in sshMeta, false)

  const diskAfterSsh = readFileSync(store.path, 'utf8')
  assert.ok(!diskAfterSsh.includes('ssh-secret-password'))
  assert.ok(!diskAfterSsh.includes('sudo-secret-pass'))

  // Lookup by host only (falls back to most recent entry for host) and by exact port
  assert.equal(store.getSshMeta('eu-core.example.org')?.port, 2222)
  assert.equal(store.getSshMeta('eu-core.example.org', 2222)?.username, 'operator')
  const allMeta = store.listSshMeta()
  assert.ok(allMeta['eu-core.example.org:2222'])
  assert.equal('password' in allMeta['eu-core.example.org:2222'], false)

  // Load decrypted SSH secrets
  const loadedSsh = store.loadSsh('EU-CORE.EXAMPLE.ORG', 2222)
  assert.equal(loadedSsh.password, 'ssh-secret-password')
  assert.equal(loadedSsh.sudo, 'sudo-secret-pass')

  // Clear SSH entry and verify login remains intact
  store.clearSsh('eu-core.example.org', 2222)
  assert.equal(store.getSshMeta('eu-core.example.org', 2222), null)
  assert.equal(store.loadSsh('eu-core.example.org', 2222), null)
  assert.equal(store.getLoginMeta().hasSavedLogin, true)

  // Clear login and verify vault is clean
  store.clearLogin()
  assert.equal(store.getLoginMeta().hasSavedLogin, false)
  assert.equal(store.loadLogin(), null)
})

test('auth-store handles unavailable encryption safely without writing plaintext', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lucid-admin-noenc-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  const lockedStore = createAuthStore(dir, fakeCrypto(false))
  assert.equal(lockedStore.available(), false)
  assert.throws(
    () => lockedStore.saveLogin({ username: 'alex', password: 'secret' }),
    /Secure credential storage is unavailable/,
  )
  assert.throws(
    () => lockedStore.saveSsh({ host: 'node.example.org', password: 'secret' }),
    /Secure credential storage is unavailable/,
  )
  assert.equal(lockedStore.loadLogin(), null)
  assert.equal(lockedStore.loadSsh('node.example.org', 22), null)

  // Even when a vault already exists from an encrypted session, unavailable crypto returns null safely
  const encStore = createAuthStore(dir, fakeCrypto(true))
  encStore.saveLogin({ username: 'alex', password: 'secret', helloEnabled: true })
  assert.equal(lockedStore.getLoginMeta().hasSavedLogin, true)
  assert.equal(lockedStore.loadLogin(), null)
})

test('hello.cjs parses availability, verification states, errors, and sanitizes prompt messages', async () => {
  assert.equal(sanitizeMessage('  Sign\nin\t\u0000to\r\nLucid  '), 'Sign in to Lucid')
  assert.equal(sanitizeMessage('   '), 'Sign in to Lucid Admin')
  assert.equal(sanitizeMessage('x'.repeat(250)).length, 160)

  const seenScripts = []
  const okHello = createHello(async (script) => {
    seenScripts.push(script)
    if (script.includes('CheckAvailabilityAsync')) return '  \r\nAvailable\r\n'
    return 'Verified\n'
  })
  const avail = await okHello.isAvailable()
  assert.deepEqual(avail, { available: true, status: 'Available' })
  assert.match(seenScripts[0], /\$ProgressPreference = 'SilentlyContinue'/)

  const verified = await okHello.verify("Owner's PIN; $(calc)")
  assert.deepEqual(verified, { verified: true, status: 'Verified' })
  // Message is base64 encoded, never interpolated raw into PowerShell
  assert.doesNotMatch(seenScripts[1], /\$\(calc\)/)
  assert.match(seenScripts[1], /FromBase64String\('/)

  const notConfigured = createHello(async () => 'NotConfiguredForUser\r\n')
  assert.deepEqual(await notConfigured.isAvailable(), {
    available: false,
    status: 'NotConfiguredForUser',
  })

  const canceled = createHello(async () => 'Canceled')
  assert.deepEqual(await canceled.verify('Test'), { verified: false, status: 'Canceled' })

  const timedOut = createHello(async () => {
    const err = new Error('timeout')
    err.killed = true
    throw err
  })
  assert.deepEqual(await timedOut.verify('Test'), { verified: false, status: 'Canceled' })

  const crashed = createHello(async () => {
    throw new Error('powershell unavailable')
  })
  assert.deepEqual(await crashed.isAvailable(), { available: false, status: 'Unavailable' })
  assert.deepEqual(await crashed.verify('Test'), { verified: false, status: 'Unavailable' })

  const malformed = createHello(async () => 'unexpected output with spaces!')
  assert.deepEqual(await malformed.isAvailable(), { available: false, status: 'Unavailable' })
  assert.deepEqual(await malformed.verify('Test'), { verified: false, status: 'Canceled' })
})
