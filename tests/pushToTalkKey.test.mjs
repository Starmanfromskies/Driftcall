import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keyName } from '../src/microphone.ts'

test('the default and other modifier keys name their side', () => {
  assert.equal(keyName('ControlRight'), 'Right Ctrl')
  assert.equal(keyName('ControlLeft'), 'Left Ctrl')
  assert.equal(keyName('ShiftLeft'), 'Left Shift')
  assert.equal(keyName('AltRight'), 'Right Alt')
  assert.equal(keyName('MetaLeft'), 'Left Windows')
  assert.equal(keyName('OSRight'), 'Right Windows')
})

test('letters, digits, symbols and the numpad read like the keyboard', () => {
  assert.equal(keyName('KeyV'), 'V')
  assert.equal(keyName('Digit4'), '4')
  assert.equal(keyName('Backquote'), '`')
  assert.equal(keyName('Slash'), '/')
  assert.equal(keyName('Numpad0'), 'Numpad 0')
  assert.equal(keyName('NumpadEnter'), 'Numpad Enter')
  assert.equal(keyName('NumpadAdd'), 'Numpad +')
})

test('named keys are split into words and function keys stay intact', () => {
  assert.equal(keyName('Space'), 'Space')
  assert.equal(keyName('CapsLock'), 'Caps Lock')
  assert.equal(keyName('PageDown'), 'Page Down')
  assert.equal(keyName('F13'), 'F13')
  assert.equal(keyName('MediaPlayPause'), 'Media Play Pause')
  assert.equal(keyName('ArrowUp'), 'Up Arrow')
  assert.equal(keyName(''), '')
})
