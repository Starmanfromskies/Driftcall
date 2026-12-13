import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  motionController,
  personalQuality,
  screenEncoding,
  sharpHD,
  streamPresets,
  streamValues,
} from '../src/streamQuality.ts'

test('new profiles and the old personal default use Sharp HD, including saved audio-only settings', () => {
  const previous = { height: 720, fps: 60, mbps: 6, priority: 'detail' }
  assert.deepEqual(personalQuality({}), sharpHD)
  assert.deepEqual(personalQuality({ ...previous, systemAudio: true }), sharpHD)
  assert.deepEqual(personalQuality({ ...previous, streamVersion: 1 }), previous)
  assert.deepEqual(personalQuality({ ...previous, mbps: 8 }), { ...previous, mbps: 8 })
  assert.deepEqual(streamValues({ ...previous, input: 'default' }), previous)
})

test('screen encoding respects each selected ceiling, content preference and codec availability', () => {
  assert.deepEqual(screenEncoding(sharpHD, true), {
    simulcast: false,
    videoCodec: 'h264',
    screenShareEncoding: { maxBitrate: 16_000_000, maxFramerate: 60, priority: 'high' },
    degradationPreference: 'maintain-resolution',
  })
  const saver = screenEncoding(streamPresets['Data saver'], false)
  assert.equal(saver.degradationPreference, 'maintain-resolution')
  assert.equal(saver.videoCodec, 'vp8')
  assert.equal(saver.screenShareEncoding.maxBitrate, 4_000_000)
  assert.equal(saver.screenShareEncoding.maxFramerate, 30)
})

test('motion adapts sustained pressure down to 720p and restores quality after recovery', async () => {
  const adapt = motionController()
  const changes = []
  let height = 1080
  const sender = {
    track: { readyState: 'live', contentHint: 'motion', getSettings: () => ({ height }) },
    getParameters: () => ({ encodings: [{ maxFramerate: 60, scaleResolutionDownBy: changes.at(-1) ?? 1 }] }),
    setParameters: async (params) => changes.push(params.encodings[0].scaleResolutionDownBy),
  }
  async function sample(n, framesPerSecond, qualityLimitationReason, sourceFps) {
    for (let i = 0; i < n; i++) await adapt(sender, { framesPerSecond, qualityLimitationReason }, sourceFps)
  }
  await sample(8, 2, 'none')
  await sample(2, 20, 'bandwidth')
  assert.deepEqual(changes, [])
  await sample(10, 20, 'bandwidth')
  assert.deepEqual(changes, [1.5])
  await sample(7, 59, 'none')
  assert.deepEqual(changes, [1.5])
  await sample(1, 59, 'none')
  assert.deepEqual(changes, [1.5, 1])
  await sample(3, 25, 'cpu')
  height = 640
  await sample(1, 25, 'cpu')
  sender.track.contentHint = 'detail'
  height = 1080
  await sample(9, 25, 'cpu')
  assert.deepEqual(changes, [1.5, 1, 1.5, 1])
  sender.track.contentHint = 'motion'
  await sample(5, 10, 'none', 10)
  assert.equal(changes.at(-1), 1)
  await sample(3, 10, 'none', 60)
  assert.equal(changes.at(-1), 1.5)
})
