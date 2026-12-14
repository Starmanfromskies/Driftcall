import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { callCue, cueNames, renderCue, sampleRate } from '../src/cues.ts'

test('Lucid cues are distinct, short, bounded and fade to silence', () => {
  const signals = new Set()
  for (const cue of Object.keys(cueNames)) {
    const data = renderCue(cue)
    const peak = data.reduce((p, v) => Math.max(p, Math.abs(v)), 0)
    assert.ok(peak > 0.08 && peak < 0.65, cue + ' peak ' + peak)
    assert.equal(data[0], 0)
    assert.equal(data.at(-1), 0)
    assert.ok(data.length < sampleRate * (['incoming', 'outgoing'].includes(cue) ? 1.5 : 0.85))
    signals.add(createHash('sha256').update(data).digest('hex'))
  }
  assert.equal(signals.size, Object.keys(cueNames).length)
})

const idle = { muted: false, deafened: false, sharing: false, camera: false, members: [], streams: [] }
test('call sounds follow the change once, including stream and microphone controls', () => {
  for (const [key, on, off] of [
    ['muted', 'mute', 'unmute'],
    ['deafened', 'deafen', 'undeafen'],
    ['sharing', 'stream', 'stopStream'],
    ['camera', 'camera', 'stopCamera'],
  ]) {
    const active = { ...idle, [key]: true }
    assert.equal(callCue(idle, active), on)
    assert.equal(callCue(active, active), undefined)
    assert.equal(callCue(active, idle), off)
  }
})

test('a participant with several tracks makes just one arrival or departure sound', () => {
  const joined = { ...idle, members: ['2', '3'] }
  const streaming = { ...joined, streams: ['2'] }
  assert.equal(callCue(idle, streaming), 'arrive')
  assert.equal(callCue(streaming, idle), 'depart')
  assert.equal(callCue(joined, streaming), 'stream')
  assert.equal(callCue(streaming, joined), 'stopStream')
  assert.equal(callCue(streaming, { ...streaming, members: ['3', '2'] }), undefined)
  assert.equal(callCue({ ...idle, deafened: true }, { ...joined, deafened: true }), undefined)
})
