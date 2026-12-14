import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import settings from '../desktop/settings.cjs'

const { defaults } = settings

test('a missing, damaged or partial settings file keeps the defaults for unknown values', () => {
  assert.deepEqual(defaults, { closeToTray: true, openAtLogin: false, startHidden: false })
  for (const text of ['', '{', 'null', '[]', '"text"', '42'])
    assert.deepEqual(settings.parse(text), defaults, text)
  assert.deepEqual(settings.parse('{"closeToTray":false,"openAtLogin":"yes","startHidden":1,"extra":true}'), {
    ...defaults,
    closeToTray: false,
  })
  assert.deepEqual(settings.parse('{"openAtLogin":true,"startHidden":true}'), {
    closeToTray: true,
    openAtLogin: true,
    startHidden: true,
  })
})

test('renderer changes accept only known boolean settings and never edit the current object', () => {
  const current = { ...defaults }
  assert.deepEqual(settings.merge(current, {}), defaults)
  assert.deepEqual(settings.merge(current, { closeToTray: false, openAtLogin: true }), {
    closeToTray: false,
    openAtLogin: true,
    startHidden: false,
  })
  assert.deepEqual(current, defaults)
  for (const changes of [null, undefined, 'closeToTray', [], 1])
    assert.throws(() => settings.merge(current, changes))
  assert.throws(() => settings.merge(current, { closeToTray: 'false' }), /closeToTray/)
  assert.throws(() => settings.merge(current, { autoUpdate: true }), /autoUpdate/)
  assert.throws(() => settings.merge(current, JSON.parse('{"__proto__":true}')), /__proto__/)
})

test('the sign-in entry passes --hidden only when Driftcall should start in the tray', () => {
  const host = { packaged: true, appPath: 'C:/app/resources/app.asar', execPath: 'C:/app/Driftcall.exe' }
  assert.deepEqual(settings.loginItem({ ...defaults, openAtLogin: true }, host), {
    openAtLogin: true,
    path: 'C:/app/Driftcall.exe',
    args: [],
  })
  assert.deepEqual(settings.loginItem({ ...defaults, openAtLogin: true, startHidden: true }, host).args, [
    '--hidden',
  ])
  assert.equal(settings.loginItem({ ...defaults, startHidden: true }, host).openAtLogin, false)
  const dev = { packaged: false, appPath: 'C:/src/driftcall', execPath: 'C:/src/electron.exe' }
  assert.deepEqual(settings.loginItem({ ...defaults, openAtLogin: true, startHidden: true }, dev).args, [
    'C:/src/driftcall',
    '--hidden',
  ])
  assert.equal(settings.launchedHidden(['C:/app/Driftcall.exe', '--hidden']), true)
  assert.equal(settings.launchedHidden(['C:/app/Driftcall.exe']), false)
  assert.equal(settings.launchedHidden(['C:/app/Driftcall.exe', '--hidden=false']), false)
})

test('settings survive a save and reload, and an unreadable file falls back to the defaults', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'driftcall-settings-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'settings.json')
  assert.deepEqual(settings.load(file), defaults)
  const next = { closeToTray: false, openAtLogin: true, startHidden: true }
  settings.save(file, next)
  assert.deepEqual(settings.load(file), next)
  settings.save(file, defaults)
  assert.deepEqual(settings.load(file), defaults)
  assert.deepEqual(fs.readdirSync(dir), ['settings.json'])
  fs.writeFileSync(file, '\0garbage')
  assert.deepEqual(settings.load(file), defaults)
})
