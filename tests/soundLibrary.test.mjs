import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { builtinSounds, renderBuiltinSamples, soundGenres, soundSampleRate } from '../src/soundLibrary.ts'

test('every requested genre has multiple distinct high-quality sounds', () => {
  const required = [
    'Classic',
    'Spooky',
    'Violent',
    'Rock',
    'Heavy Metal',
    'Rap',
    'Hip Hop',
    'Car Engine',
    'Aircraft Jet',
    'Urban',
  ]
  assert.deepEqual(soundGenres, required)
  assert.ok(builtinSounds.length >= 65, 'expected rich catalog, got ' + builtinSounds.length)
  for (const genre of required) {
    const count = builtinSounds.filter((s) => s.genre === genre).length
    assert.ok(count >= 6, genre + ' should have at least 6 sounds, got ' + count)
  }
})

test('all built-in sounds synthesize cleanly with bounded loudness, smooth edges and unique audio', () => {
  const hashes = new Set()
  const ids = new Set()
  for (let idx = 0; idx < builtinSounds.length; idx++) {
    const sound = builtinSounds[idx]
    assert.equal(sound.index, idx)
    assert.ok(!ids.has(sound.id), 'duplicate id ' + sound.id)
    ids.add(sound.id)
    const data = renderBuiltinSamples(sound.id)
    assert.ok(data.length >= soundSampleRate * 0.6, sound.id + ' too short')
    assert.ok(data.length <= soundSampleRate * 4.0, sound.id + ' too long')
    let peak = 0
    for (let i = 0; i < data.length; i++) {
      const v = data[i]
      assert.ok(Number.isFinite(v), sound.id + ' produced non-finite sample')
      const a = Math.abs(v)
      if (a > peak) peak = a
    }
    assert.ok(peak > 0.25 && peak <= 0.96, sound.id + ' unexpected peak ' + peak)
    assert.ok(Math.abs(data[0]) < 0.02, sound.id + ' missing fade-in')
    assert.ok(Math.abs(data[data.length - 1]) < 0.02, sound.id + ' missing fade-out')
    hashes.add(createHash('sha256').update(Buffer.from(data.buffer)).digest('hex'))
  }
  assert.equal(hashes.size, builtinSounds.length)
})
