import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  extractStreamMetrics,
  initialScreenBitrate,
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

test('screen encoding uses congestion-safe start bitrates, single-layer H.264 and content preference', () => {
  assert.equal(initialScreenBitrate(sharpHD), 3_500_000)
  assert.equal(initialScreenBitrate(streamPresets['High detail']), 4_500_000)
  assert.equal(initialScreenBitrate(streamPresets['Data saver']), 2_500_000)
  assert.equal(initialScreenBitrate({ height: 1080, mbps: 2 }), 2_000_000)

  assert.deepEqual(screenEncoding(sharpHD, true), {
    simulcast: false,
    backupCodec: false,
    videoCodec: 'h264',
    screenShareEncoding: { maxBitrate: 3_500_000, maxFramerate: 60, priority: 'high' },
    degradationPreference: 'maintain-resolution',
  })
  const smooth = screenEncoding(streamPresets.Smooth, true)
  assert.equal(smooth.simulcast, false)
  assert.equal(smooth.backupCodec, false)
  assert.equal(smooth.degradationPreference, 'balanced')
  assert.equal(smooth.screenShareEncoding.maxBitrate, 3_500_000)
  const saver = screenEncoding(streamPresets['Data saver'], false)
  assert.equal(saver.backupCodec, false)
  assert.equal(saver.degradationPreference, 'balanced')
  assert.equal(saver.videoCodec, 'vp8')
  assert.equal(saver.screenShareEncoding.maxBitrate, 2_500_000)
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

test('detail (Sharp HD 1080p60) protects against 1 FPS collapse, preserves static text, and restores on recovery', async () => {
  const adapt = motionController()
  let params = {
    degradationPreference: 'maintain-resolution',
    encodings: [{ maxFramerate: 60, maxBitrate: 16_000_000, scaleResolutionDownBy: 1 }],
  }
  const history = []
  const sender = {
    track: { readyState: 'live', contentHint: 'detail', getSettings: () => ({ height: 1080 }) },
    getParameters: () => structuredClone(params),
    setParameters: async (next) => {
      params = structuredClone(next)
      history.push({
        deg: params.degradationPreference,
        scale: params.encodings[0].scaleResolutionDownBy,
        bitrate: params.encodings[0].maxBitrate,
      })
    },
  }

  // Static desktop (2 FPS capture, 2 FPS sent) must stay crystal-clear 1080p even when BWE < 16 Mbps
  for (let i = 0; i < 6; i++) {
    await adapt(sender, { framesPerSecond: 2, qualityLimitationReason: 'bandwidth' }, 2, {
      availableKbps: 4000,
    })
  }
  assert.deepEqual(history, [])

  // Active 60 FPS screen collapsing to 1 FPS under 2.5 Mbps uplink triggers anti-1-FPS protection in 2 ticks
  await adapt(sender, { framesPerSecond: 1, qualityLimitationReason: 'bandwidth' }, 60, {
    availableKbps: 2500,
  })
  assert.equal(history.length, 0)
  await adapt(sender, { framesPerSecond: 1, qualityLimitationReason: 'bandwidth' }, 60, {
    availableKbps: 2500,
  })
  assert.equal(history.length, 1)
  assert.equal(params.degradationPreference, 'balanced')
  assert.equal(params.encodings[0].scaleResolutionDownBy, 1.5)
  assert.equal(params.encodings[0].maxBitrate, 2_125_000)

  // Continued 1 FPS under PLI storm steps further down to 540p (scale 2)
  await adapt(sender, { framesPerSecond: 1, qualityLimitationReason: 'bandwidth' }, 60, {
    pliDelta: 6,
    availableKbps: 1500,
  })
  await adapt(sender, { framesPerSecond: 1, qualityLimitationReason: 'bandwidth' }, 60, {
    pliDelta: 6,
    availableKbps: 1500,
  })
  assert.equal(params.encodings[0].scaleResolutionDownBy, 2)
  assert.equal(params.encodings[0].maxBitrate, 1_275_000)

  // Sustained healthy recovery smoothly restores 1080p, 16 Mbps and maintain-resolution
  for (let i = 0; i < 24; i++) {
    await adapt(sender, { framesPerSecond: 58, qualityLimitationReason: 'none' }, 60, {
      availableKbps: 20_000,
    })
  }
  assert.equal(params.encodings[0].scaleResolutionDownBy, 1)
  assert.equal(params.encodings[0].maxBitrate, 16_000_000)
  assert.equal(params.degradationPreference, 'maintain-resolution')
})

test('0 FPS stall, 30 FPS game lag in 60 FPS stream, and voiceYielded coordination behave safely', async () => {
  const adapt = motionController()
  let params = {
    degradationPreference: 'balanced',
    encodings: [{ maxFramerate: 60, maxBitrate: 12_000_000, scaleResolutionDownBy: 1 }],
  }
  const sender = {
    track: { readyState: 'live', contentHint: 'motion', getSettings: () => ({ height: 1080 }) },
    getParameters: () => structuredClone(params),
    setParameters: async (next) => {
      params = structuredClone(next)
    },
  }

  // 0 FPS encoder stall while capture feeds 30 FPS recovers in 2 ticks without overwriting yielded bitrate
  await adapt(sender, { framesPerSecond: 0, qualityLimitationReason: 'none' }, 30, { voiceYielded: true })
  await adapt(sender, { framesPerSecond: 0, qualityLimitationReason: 'none' }, 30, { voiceYielded: true })
  assert.equal(params.encodings[0].scaleResolutionDownBy, 1.5)
  assert.equal(params.encodings[0].maxBitrate, 12_000_000)

  // 30 FPS game recovering cleanly at 30/30 FPS restores 1080p after 8 healthy ticks
  for (let i = 0; i < 8; i++) {
    await adapt(sender, { framesPerSecond: 30, qualityLimitationReason: 'none' }, 30)
  }
  assert.equal(params.encodings[0].scaleResolutionDownBy, 1)
})

test('motionController ramps smoothly from safe start bitrate to user ceiling when BWE allows and handles unified voiceYield', async () => {
  const events = []
  const adapt = motionController({
    targetMaxBitrate: 16_000_000,
    onAdapt: (e) => events.push(e),
  })
  let params = {
    degradationPreference: 'maintain-resolution',
    encodings: [{ maxFramerate: 60, maxBitrate: 3_500_000, scaleResolutionDownBy: 1, priority: 'high' }],
  }
  const sender = {
    track: { readyState: 'live', contentHint: 'detail', getSettings: () => ({ height: 1080 }) },
    getParameters: () => structuredClone(params),
    setParameters: async (next) => {
      params = structuredClone(next)
    },
  }

  // On a 20 Mbps link, ramps smoothly upward toward the 16 Mbps ceiling
  for (let i = 0; i < 16; i++) {
    await adapt(sender, { framesPerSecond: 60, qualityLimitationReason: 'none' }, 60, {
      availableKbps: 20_000,
      voiceYield: 'none',
    })
  }
  assert.equal(params.encodings[0].maxBitrate, 16_000_000)
  assert.ok(events.some((e) => e.kind === 'rampUp'))

  // Unified voiceYield lowers priority & bitrate gently and switches to balanced, then restores cleanly
  await adapt(sender, { framesPerSecond: 58, qualityLimitationReason: 'none' }, 60, {
    availableKbps: 10_000,
    voiceYield: 'moderate',
  })
  assert.equal(params.encodings[0].priority, 'low')
  assert.equal(params.degradationPreference, 'balanced')
  assert.equal(params.encodings[0].maxBitrate, 10_400_000)

  await adapt(sender, { framesPerSecond: 58, qualityLimitationReason: 'none' }, 60, {
    availableKbps: 10_000,
    voiceYield: 'none',
  })
  assert.equal(params.encodings[0].priority, 'high')
  assert.equal(params.degradationPreference, 'maintain-resolution')
  assert.equal(params.encodings[0].maxBitrate, 16_000_000)
})

test('extractStreamMetrics reads outbound FPS, capture FPS, PLI delta, packet loss and BWE', () => {
  const trackReport1 = new Map([
    [
      'out1',
      {
        type: 'outbound-rtp',
        kind: 'video',
        ssrc: 42,
        bytesSent: 500_000,
        packetsSent: 1000,
        framesPerSecond: 60,
        pliCount: 2,
        mediaSourceId: 'src1',
        remoteId: 'rem1',
      },
    ],
    ['src1', { type: 'media-source', framesPerSecond: 60 }],
    ['rem1', { type: 'remote-inbound-rtp', kind: 'video', packetsLost: 10 }],
  ])
  const transport1 = new Map([
    [
      'cp1',
      { type: 'candidate-pair', state: 'succeeded', nominated: true, availableOutgoingBitrate: 8_400_000 },
    ],
  ])
  const first = extractStreamMetrics(trackReport1, transport1)
  assert.ok(first)
  assert.equal(first.sourceFps, 60)
  assert.equal(first.extras.pliDelta, 0)
  assert.equal(first.extras.availableKbps, 8400)

  const trackReport2 = new Map([
    [
      'out1',
      {
        type: 'outbound-rtp',
        kind: 'video',
        ssrc: 42,
        bytesSent: 900_000,
        packetsSent: 1180,
        framesPerSecond: 2,
        pliCount: 8,
        mediaSourceId: 'src1',
        remoteId: 'rem1',
      },
    ],
    ['src1', { type: 'media-source', framesPerSecond: 60 }],
    ['rem1', { type: 'remote-inbound-rtp', kind: 'video', packetsLost: 30 }],
  ])
  const second = extractStreamMetrics(trackReport2, transport1, first.nextState)
  assert.ok(second)
  assert.equal(second.extras.pliDelta, 6)
  assert.equal(Math.round(second.extras.packetLossPct), 10)
})
