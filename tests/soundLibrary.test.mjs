import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { builtinSounds, findBuiltinSound, soundGenres } from '../src/soundLibrary.ts'

test('curated studio sound catalog covers all selected genres with valid metadata', () => {
  const expectedGenres = [
    'Violent',
    'Rock',
    'Heavy Metal',
    'Rap',
    'Hip Hop',
    'Car Engine',
    'Aircraft Jet',
    'Urban',
  ]
  assert.deepEqual([...soundGenres], expectedGenres)
  assert.equal(builtinSounds.length, 87)
  assert.ok(builtinSounds.length <= 255, 'must fit in single-byte LiveKit sound index')
  for (const genre of expectedGenres) {
    const count = builtinSounds.filter((s) => s.genre === genre).length
    assert.ok(count >= 7, genre + ' should have at least 7 sounds, got ' + count)
  }
})

test('every built-in sound maps to a unique, non-empty Opus OGG audio file in public/sounds', () => {
  const soundsDir = join(process.cwd(), 'public', 'sounds')
  const hashes = new Set()
  const ids = new Set()
  for (let idx = 0; idx < builtinSounds.length; idx++) {
    const sound = builtinSounds[idx]
    assert.equal(sound.index, idx)
    assert.ok(!ids.has(sound.id), 'duplicate id ' + sound.id)
    ids.add(sound.id)
    assert.equal(findBuiltinSound(sound.id), sound)
    assert.equal(findBuiltinSound(idx), sound)
    assert.ok(
      sound.duration >= 0.5 && sound.duration <= 6.0,
      sound.id + ' unexpected duration ' + sound.duration,
    )

    const filePath = join(soundsDir, sound.file)
    const stat = statSync(filePath)
    assert.ok(stat.size >= 4000 && stat.size <= 250000, sound.id + ' unexpected file size ' + stat.size)

    const data = readFileSync(filePath)
    assert.equal(data.subarray(0, 4).toString('ascii'), 'OggS', sound.id + ' missing OggS header')
    hashes.add(createHash('sha256').update(data).digest('hex'))
  }
  assert.equal(hashes.size, builtinSounds.length)
})
