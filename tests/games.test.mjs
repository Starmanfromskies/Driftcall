import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalog, detect } from '../desktop/games.cjs'
test('installed game names are resolved locally from multiple launchers and nested installations', () => {
  const roots = { steam: 'C:/Steam', epic: 'C:/Epic', gog: [{ name: 'GOG example', path: 'D:/GOG/Example' }] }
  const entries = new Map([
    ['C:\\Steam\\steamapps\\libraryfolders.vdf', '"path" "D:\\\\Library"'],
    ['D:\\Library\\steamapps\\appmanifest_100.acf', '"name" "Space Racing" "installdir" "Racing"'],
    [
      'C:\\Epic\\example.item',
      JSON.stringify({ DisplayName: 'Zoom', LaunchExecutable: 'zoom.exe', InstallLocation: 'D:/Epic/Zoom' }),
    ],
  ])
  const games = catalog(
    roots,
    (f) => entries.get(f),
    (d) => (d === 'C:\\Epic' ? ['example.item', 'invalid.item'] : ['appmanifest_100.acf']),
  )
  assert.equal(detect(['D:\\LIBRARY\\steamapps\\common\\Racing\\Bin\\Game.exe'], games), 'Space Racing')
  assert.equal(detect(['D:\\Epic\\Zoom\\game.exe'], games), 'Zoom')
  assert.equal(detect(['D:\\GOG\\Example\\App.exe'], games), 'GOG example')
  assert.equal(detect(['D:\\XboxGames\\Tigers\\Content\\game.exe'], games), 'Tigers')
  assert.equal(detect(['D:\\GOG\\Example2\\app.exe', 'D:\\Epic\\Zoom\\launcher.exe'], games), '')
})
test('unrecognized software stays private and only the title of a custom match is returned', () => {
  const exe = 'C:\\Games\\Other.EXE'
  assert.equal(detect([exe], new Map()), '')
  assert.equal(detect([exe], new Map(), { 'other.exe': 'Chess' }), 'Chess')
  assert.equal(detect(['CS2.EXE'], new Map()), 'Counter-Strike 2')
})
