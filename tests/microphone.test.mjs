import { test } from 'node:test'
import assert from 'node:assert/strict'
import { syncMicMode } from '../src/microphone.ts'

test('syncMicMode keeps tracks whose suppression and echo cancellation already match', async () => {
  const calls = []
  const track = {
    getSourceTrackSettings: () => ({ noiseSuppression: false, echoCancellation: true }),
    restartTrack: async (opts) => calls.push(opts),
  }
  await syncMicMode(track, { input: '', noiseMode: 'rnnoise' })
  assert.equal(calls.length, 0)
})

test('syncMicMode reacquires with exact echoCancellation when AEC drops to false', async () => {
  const calls = []
  const track = {
    getSourceTrackSettings: () => ({ noiseSuppression: false, echoCancellation: false }),
    restartTrack: async (opts) => calls.push(opts),
  }
  await syncMicMode(track, { input: 'mic-1', noiseMode: 'rnnoise' })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].deviceId, 'mic-1')
  assert.deepEqual(calls[0].echoCancellation, { exact: true })
  assert.equal(calls[0].noiseSuppression, false)
})

test('syncMicMode falls back to ideal echoCancellation when the device rejects exact', async () => {
  const calls = []
  const track = {
    getSourceTrackSettings: () => ({ noiseSuppression: true, echoCancellation: false }),
    restartTrack: async (opts) => {
      calls.push(opts)
      if (typeof opts.echoCancellation === 'object') throw new Error('OverconstrainedError')
    },
  }
  await syncMicMode(track, { input: '', noiseMode: 'rnnoise' })
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0].echoCancellation, { exact: true })
  assert.deepEqual(calls[0].noiseSuppression, { exact: false })
  assert.equal(calls[1].echoCancellation, true)
  assert.deepEqual(calls[1].noiseSuppression, { exact: false })
})
