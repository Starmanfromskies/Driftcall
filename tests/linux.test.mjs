import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'
import { autostart, loginEntry, newerRelease, canSaveSession } from '../desktop/linux.cjs'
import { detect } from '../desktop/games.cjs'
import { libraries, executables } from '../desktop/linux-games.cjs'

function temp(t) {
  const root = mkdtempSync(join(tmpdir(), 'lucid-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

test('XDG startup quotes the original AppImage, handles hidden login and leaves unrelated entries alone', (t) => {
  const root = temp(t)
  const startup = autostart(root, '/home/example/My Apps/Lucid 100%.AppImage')
  assert.equal(startup.enabled(), false)
  startup.save({ openAtLogin: true, startHidden: true })
  const file = join(root, 'autostart/lucid-desktop.desktop')
  assert.ok(startup.enabled())
  assert.ok(
    readFileSync(file, 'utf8').includes('Exec="/home/example/My Apps/Lucid 100%%.AppImage" --hidden\n'),
  )
  assert.ok(loginEntry('/home/$user/file', false).includes('\\\\$user'))
  assert.throws(() => loginEntry('/bad\nExec=bad', true))
  assert.throws(() => loginEntry('relative', false))
  startup.save({ openAtLogin: true, startHidden: false })
  assert.ok(!readFileSync(file, 'utf8').includes('--hidden'))
  startup.save({ openAtLogin: false })
  assert.ok(!existsSync(file))
  writeFileSync(file, '[Desktop Entry]\nName=Other\n')
  assert.throws(() => startup.save({ openAtLogin: false }))
  assert.equal(readFileSync(file, 'utf8'), '[Desktop Entry]\nName=Other\n')
})

test('Linux updates ignore previews, unrelated assets, malformed tags and older versions', () => {
  const release = (version, suffix = 'amd64.deb') => ({
    tag_name: 'v' + version,
    assets: [{ name: 'Lucid-' + version + '-linux-' + suffix, size: 456 }],
  })
  const feed = [
    { ...release('2.0.0'), draft: true },
    { ...release('1.2.0'), prerelease: true },
    release('1.0.13', 'x64.exe'),
    release('1.0.12-rc'),
    release('1.0.10'),
  ]
  assert.deepEqual(newerRelease(feed, '1.0.9'), { version: '1.0.10', size: 456 })
  assert.equal(newerRelease(feed, '1.0.10'), null)
  assert.equal(newerRelease(feed, '1.1.0'), null)
  assert.equal(newerRelease([release('1.4.0', 'x86_64.AppImage')], '1.0.99').version, '1.4.0')
})

test('Linux persists sessions only with a usable desktop keyring', () => {
  const storage = (backend, ok = true) => ({
    getSelectedStorageBackend: () => backend,
    isEncryptionAvailable: () => ok,
  })
  for (const name of ['basic_text', 'unknown', '']) assert.equal(canSaveSession(storage(name)), false)
  for (const name of ['gnome_libsecret', 'kwallet6']) {
    assert.equal(canSaveSession(storage(name)), true)
    assert.equal(canSaveSession(storage(name, false)), false)
  }
})

test('Linux matches native games and custom titles while ignoring unknown apps', () => {
  assert.equal(detect(['/opt/Games/cs2'], new Map(), {}, posix), 'Counter-Strike 2')
  assert.equal(detect(['/home/user/Play'], new Map(), { play: 'Platformer' }, posix), 'Platformer')
  assert.equal(detect(['/bin/unknown'], new Map(), {}, posix), '')
})

test(
  'Linux Steam discovery handles new libraries and private process links',
  { skip: process.platform !== 'linux' },
  async (t) => {
    const root = temp(t)
    const apps = join(root, 'External Drive', 'steamapps')
    const exe = join(apps, 'common/Example/game')
    mkdirSync(apps, { recursive: true })
    writeFileSync(join(apps, 'appmanifest_13.acf'), '"name" "Space Racing" "installdir" "Example"')
    const catalog = await libraries([exe])
    assert.equal(detect([exe], catalog, {}, posix), 'Space Racing')
    assert.equal(detect([exe.replace('Example', 'Example2')], catalog, {}, posix), '')
    const { symlink } = await import('node:fs/promises')
    mkdirSync(join(root, '123'))
    await symlink(exe, join(root, '123/exe'))
    assert.deepEqual(await executables(root, process.getuid()), [exe])
    assert.deepEqual(await executables(root, process.getuid() + 1), [])
  },
)
