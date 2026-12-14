import assert from 'node:assert/strict'
import test from 'node:test'
import { trayAnimator } from '../desktop/tray.cjs'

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
