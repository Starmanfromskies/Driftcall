import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import path from 'node:path'
import fs from 'node:fs'
import { brandWindow, taskbarDetails, separateDevShortcut } from '../desktop/identity.cjs'

test('both Windows launch paths have an explicit Lucid taskbar identity outside ASAR', () => {
  const { build } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)))
  const options = {
    packaged: true,
    resources: 'resources',
    root: 'app.asar',
    exe: 'Program Files/Lucid.exe',
    exists: () => true,
  }
  const details = taskbarDetails(options)
  assert.equal(details.appId, build.appId)
  assert.ok(
    build.extraResources.some(
      (r) => r.from === build.win.icon && path.join(options.resources, r.to) === details.appIconPath,
    ),
  )
  assert.equal(details.relaunchCommand, '"Program Files/Lucid.exe"')
  assert.equal(taskbarDetails({ ...options, exists: () => false }).appIconPath, options.exe)
  const dev = taskbarDetails({ ...options, packaged: false, root: 'project', exe: 'electron.exe' })
  assert.notEqual(dev.appId, details.appId)
  assert.equal(dev.appIconPath, path.join('project', 'build', 'icon.ico'))
})

test('apply before showing and restore the latest selected icon', () => {
  const images = [],
    details = []
  const w = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    setIcon: (i) => images.push(i.name),
    setAppDetails: (d) => details.push(d),
  })
  let name = 'Lucid'
  brandWindow(w, 'identity', () => ({ name, isEmpty: () => false }))
  w.emit('show')
  name = 'Violet'
  w.emit('restore')
  assert.deepEqual(images, ['Lucid', 'Lucid', 'Violet'])
  assert.deepEqual(details, ['identity', 'identity', 'identity'])
})

test('only legacy Electron shortcuts for this development app are reassigned', () => {
  const old = {
    target: 'C:/Projects/Driftcall/node_modules/electron/dist/electron.exe',
    appUserModelId: 'app.driftcall.desktop',
  }
  const writes = []
  const shell = {
    readShortcutLink: () => old,
    writeShortcutLink: (...args) => {
      writes.push(args)
      return true
    },
  }
  assert.equal(separateDevShortcut(shell, 'Start'), true)
  old.target = 'C:/Projects/Other/node_modules/electron/dist/electron.exe'
  assert.equal(separateDevShortcut(shell, 'Start'), false)
  assert.deepEqual(writes, [
    [path.join('Start', 'Electron.lnk'), 'update', { appUserModelId: 'app.driftcall.desktop.dev' }],
  ])
})
