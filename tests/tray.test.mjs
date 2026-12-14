import assert from 'node:assert/strict'
import test from 'node:test'
import { trayAnimator, trayMenu } from '../desktop/tray.cjs'

const call = { signedIn: true, inCall: true, speaking: true }
const icons = { idle: 'original', frames: ['a', 'b', 'c'], muted: 'red dots' }

test('tray animates only during speech and clears its timer on mute, disconnect and shutdown', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const images = []
  const wave = trayAnimator({ setImage: (icon) => images.push(icon) }, () => false)
  wave.icons(icons)
  wave.update(call)
  wave.update({ ...call, sharing: true })
  t.mock.timers.tick(340)
  assert.deepEqual(images, ['original', 'a', 'b'])
  for (const flag of ['muted', 'deafened']) {
    wave.update({ ...call, [flag]: true })
    t.mock.timers.tick(1500)
    assert.equal(images.at(-1), 'red dots')
    wave.update(call)
  }
  wave.update({ ...call, inCall: false, muted: true })
  t.mock.timers.tick(1500)
  assert.equal(images.at(-1), 'original')
  wave.update(call)
  wave.stop()
  const count = images.length
  t.mock.timers.tick(1500)
  assert.equal(images.length, count)
})

test('reduced motion, changing palettes while muted and signing out', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const images = []
  const wave = trayAnimator({ setImage: (icon) => images.push(icon) }, () => true)
  wave.update(call)
  wave.icons(icons)
  t.mock.timers.tick(2500)
  assert.deepEqual(images, ['a'])
  wave.update({ ...call, muted: true })
  wave.icons({ ...icons, idle: 'violet' })
  assert.equal(images.at(-1), 'red dots')
  wave.update({ ...call, signedIn: false })
  assert.equal(images.at(-1), 'violet')
})

test('tray controls stay available between calls and show live server status', () => {
  const clicks = []
  const draw = (state) =>
    trayMenu(
      { signedIn: true, online: true, serverName: 'R&D', ...state },
      { idle: 'Lucid', muted: 'dots', speaker: 'speaker', silent: 'silent' },
      () => {},
      (a) => () => clicks.push(a),
      () => {},
    ).items
  const get = (rows, label) => rows.find((r) => r.label === label)
  const idle = draw({})
  assert.equal(get(idle, 'Server · Connected · R&&D').enabled, false)
  assert.equal(get(idle, 'Mute microphone').icon, 'Lucid')
  get(idle, 'Mute microphone').click()
  get(idle, 'Mute speakers and mic').click()
  assert.deepEqual(clicks, ['mute', 'deafen'])
  const lost = draw({ online: false, manualMute: true, deafened: true })
  assert.ok(get(lost, 'Server · Reconnecting… · R&&D'))
  assert.equal(get(lost, 'Unmute microphone').icon, 'dots')
  assert.equal(get(lost, 'Unmute speakers').icon, 'silent')
  assert.ok(!get(idle, 'Leave call'))
  const live = draw({ inCall: true, connected: true, sharing: true, channelName: 'Voice' })
  for (const text of ['Show call · Voice', 'Stop sharing', 'Leave call']) get(live, text).click()
  assert.deepEqual(clicks.slice(2), ['show-call', 'stop-share', 'leave'])
  assert.ok(!get(draw({ signedIn: false }), 'Mute microphone'))
})

test('idle microphone preference shows dots until cleared', () => {
  const seen = []
  const wave = trayAnimator({ setImage: (i) => seen.push(i) }, () => true)
  wave.icons(icons)
  wave.update({ signedIn: true, manualMute: true })
  wave.update({ signedIn: true, manualMute: false })
  assert.deepEqual(seen, ['original', 'red dots', 'original'])
})
