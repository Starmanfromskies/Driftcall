import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SmartAudioController,
  VideoYieldController,
  audioBitrateLadder,
  extractAudioUploadSample,
  formatSmartAudioDetail,
} from '../src/smartAudio.ts'
import { applyMicEncoding } from '../src/microphone.ts'

function statsReport(entries) {
  return new Map(entries)
}

function makeSample(overrides = {}) {
  return {
    timestamp: overrides.timestamp ?? 1000,
    packetLossPct: overrides.packetLossPct ?? 0,
    rttMs: overrides.rttMs ?? 40,
    jitterMs: overrides.jitterMs ?? 4,
    availableKbps: overrides.availableKbps ?? null,
    sendKbps: overrides.sendKbps ?? 48,
    speaking: overrides.speaking ?? true,
    stalled: overrides.stalled ?? false,
    counters: null,
  }
}

test('audioBitrateLadder builds descending Opus steps never exceeding the channel ceiling', () => {
  assert.deepEqual(audioBitrateLadder(64), [64, 48, 32, 24, 16, 12])
  assert.deepEqual(audioBitrateLadder(128), [128, 96, 64, 48, 32, 24, 16, 12])
  assert.deepEqual(audioBitrateLadder(256), [256, 192, 128, 96, 64, 48, 32, 24, 16, 12])
  assert.deepEqual(audioBitrateLadder(32), [32, 24, 16, 12])
  assert.deepEqual(audioBitrateLadder(12), [12])
  assert.deepEqual(audioBitrateLadder(0), [64, 48, 32, 24, 16, 12])
})

test('extractAudioUploadSample reads loss, RTT, jitter, BWE and distinguishes DTX silence from upload stalls', () => {
  const report1 = statsReport([
    [
      'out',
      {
        type: 'outbound-rtp',
        kind: 'audio',
        timestamp: 1000,
        packetsSent: 100,
        bytesSent: 12000,
        remoteId: 'rem',
        mediaSourceId: 'src',
      },
    ],
    [
      'rem',
      {
        type: 'remote-inbound-rtp',
        kind: 'audio',
        timestamp: 1000,
        fractionLost: 0.05,
        packetsLost: 5,
        jitter: 0.022,
        roundTripTime: 0.09,
      },
    ],
    ['src', { type: 'media-source', kind: 'audio', audioLevel: 0.12 }],
    ['tr', { type: 'transport', selectedCandidatePairId: 'pair' }],
    [
      'pair',
      {
        type: 'candidate-pair',
        state: 'succeeded',
        currentRoundTripTime: 0.082,
        availableOutgoingBitrate: 420000,
      },
    ],
  ])
  const s1 = extractAudioUploadSample(report1, report1, null, 1000)
  assert.equal(s1.packetLossPct, 5)
  assert.equal(s1.rttMs, 82)
  assert.equal(s1.jitterMs, 22)
  assert.equal(s1.availableKbps, 420)
  assert.equal(s1.stalled, false)
  assert.equal(s1.speaking, true)

  // Active speech with zero packets sent over >1s is detected as an upload stall
  const reportStall = statsReport([
    [
      'out',
      {
        type: 'outbound-rtp',
        kind: 'audio',
        timestamp: 2500,
        packetsSent: 100,
        bytesSent: 12000,
        mediaSourceId: 'src',
      },
    ],
    ['src', { type: 'media-source', kind: 'audio', audioLevel: 0.18 }],
  ])
  const sStall = extractAudioUploadSample(reportStall, undefined, s1.counters, 2500)
  assert.equal(sStall.stalled, true)

  // Silence (DTX) with zero packets sent is NOT an upload stall
  const reportSilence = statsReport([
    [
      'out',
      {
        type: 'outbound-rtp',
        kind: 'audio',
        timestamp: 2500,
        packetsSent: 100,
        bytesSent: 12000,
        mediaSourceId: 'src',
      },
    ],
    ['src', { type: 'media-source', kind: 'audio', audioLevel: 0.0 }],
  ])
  const sSilence = extractAudioUploadSample(reportSilence, undefined, s1.counters, 2500)
  assert.equal(sSilence.stalled, false)

  // Low-packet DTX interval with 1 single lost packet out of <15 must NOT trigger false 10% loss spike
  const reportDtxNoise = statsReport([
    [
      'out',
      {
        type: 'outbound-rtp',
        kind: 'audio',
        timestamp: 2500,
        packetsSent: 109,
        bytesSent: 12900,
        remoteId: 'rem',
      },
    ],
    [
      'rem',
      {
        type: 'remote-inbound-rtp',
        kind: 'audio',
        timestamp: 2500,
        fractionLost: 0.1,
        packetsLost: 6,
        jitter: 0.01,
      },
    ],
  ])
  const sDtx = extractAudioUploadSample(reportDtxNoise, undefined, s1.counters, 2500)
  assert.equal(sDtx.packetLossPct, null)

  // Fallback cumulative packet loss when fractionLost is absent
  const reportDelta = statsReport([
    [
      'out',
      {
        type: 'outbound-rtp',
        kind: 'audio',
        timestamp: 2500,
        packetsSent: 190,
        bytesSent: 21000,
        remoteId: 'rem',
      },
    ],
    ['rem', { type: 'remote-inbound-rtp', kind: 'audio', timestamp: 2500, packetsLost: 15, jitter: 0.01 }],
  ])
  const sDelta = extractAudioUploadSample(reportDelta, undefined, s1.counters, 2500)
  assert.equal(sDelta.packetLossPct, 10)
  assert.equal(sDelta.sendKbps, 48)
})

test('SmartAudioController stays stable on healthy 235 ms international links and ignores video-driven LiveKit Poor quality', () => {
  const ctrl = new SmartAudioController(64, true)
  let t = 1000
  // 20 ticks of normal 230–255 ms RTT with low loss/jitter must stay at full 64 kbps (never false-trigger!)
  let snap
  for (let i = 0; i < 20; i++) {
    snap = ctrl.ingest(
      makeSample({
        timestamp: (t += 1500),
        rttMs: 230 + (i % 5) * 6,
        packetLossPct: i % 4 === 0 ? 1.0 : 0,
        jitterMs: 12,
        availableKbps: 6000,
      }),
      { videoActive: true },
    )
  }
  assert.equal(snap.targetKbps, 64)
  assert.equal(snap.adapted, false)
  assert.equal(snap.videoYield, 'none')

  // LiveKit ConnectionQuality.Poor caused by a heavy screen share while audio loss is 0% must NOT choke voice or video
  snap = ctrl.setConnectionQuality('poor', (t += 1500), true)
  assert.equal(snap.targetKbps, 64)
  assert.equal(snap.videoYield, 'none')
  for (let i = 0; i < 5; i++) {
    snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 238, packetLossPct: 0.2, jitterMs: 10 }), {
      videoActive: true,
    })
  }
  assert.equal(snap.targetKbps, 64)
  assert.equal(snap.videoYield, 'none')
})

test('SmartAudioController detects real bufferbloat (queuing delay) before packet loss starts', () => {
  const ctrl = new SmartAudioController(96, true)
  let t = 1000
  // Establish clean 35 ms baseline
  for (let i = 0; i < 6; i++) {
    ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 35, packetLossPct: 0, jitterMs: 3 }))
  }
  assert.equal(ctrl.targetKbps, 96)

  // Sustained router queue buildup (+260 ms over baseline) with 0% packet loss
  let snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 280, packetLossPct: 0, jitterMs: 12 }))
  snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 320, packetLossPct: 0, jitterMs: 14 }))
  snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 360, packetLossPct: 0, jitterMs: 15 }))
  snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 380, packetLossPct: 0, jitterMs: 16 }))
  assert.ok(snap.targetKbps < 96, 'Expected proactive downgrade on bufferbloat, got ' + snap.targetKbps)
  assert.equal(snap.adapted, true)
  assert.equal(snap.reason, 'Bufferbloat')
})

test('SmartAudioController steps down on sustained packet loss, enables adaptive ptime and recovers smoothly', () => {
  const ctrl = new SmartAudioController(64, true)
  let t = 1000
  ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 40, packetLossPct: 0, jitterMs: 4 }))

  // Sustained moderate packet loss drops to <= 32 kbps and yields video moderately
  let snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 90, packetLossPct: 12, jitterMs: 25 }))
  snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 95, packetLossPct: 12, jitterMs: 28 }))
  snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 95, packetLossPct: 12, jitterMs: 28 }))
  assert.equal(snap.targetKbps, 32)
  assert.equal(snap.adaptivePtime, true)
  assert.equal(snap.videoYield, 'moderate')
  assert.equal(snap.reason, 'Packet loss')

  // Severe packet loss drops to 16 kbps resilient speech tier and severe video yield
  snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 140, packetLossPct: 24, jitterMs: 50 }))
  snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 150, packetLossPct: 24, jitterMs: 55 }))
  assert.equal(snap.targetKbps, 16)
  assert.equal(snap.videoYield, 'severe')

  // Sustained critical drops to 12 kbps telephone floor
  snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 160, packetLossPct: 25, jitterMs: 55 }))
  assert.equal(snap.targetKbps, 12)

  // Brief clean ticks during hold-down must NOT bounce bitrate back up immediately
  for (let i = 0; i < 3; i++) {
    snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 40, packetLossPct: 0, jitterMs: 3 }))
  }
  assert.equal(snap.targetKbps, 12)

  // Sustained clean connection steps up gradually one tier at a time until restored to 64 kbps
  const seen = [snap.targetKbps]
  for (let i = 0; i < 40; i++) {
    snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 40, packetLossPct: 0, jitterMs: 3 }))
    if (seen.at(-1) !== snap.targetKbps) seen.push(snap.targetKbps)
  }
  assert.deepEqual(seen, [12, 16, 24, 32, 48, 64])
  assert.equal(snap.adapted, false)
  assert.equal(snap.adaptivePtime, false)
  assert.equal(snap.videoYield, 'none')
})

test('SmartAudioController applies flap damping when an upgrade immediately regresses', () => {
  const ctrl = new SmartAudioController(64, true)
  let t = 1000
  ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 35, packetLossPct: 0 }))

  // Drop one step from 64 -> 48 via sustained fair loss (3 ticks)
  let snap
  for (let i = 0; i < 4; i++) {
    snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 40, packetLossPct: 6 }))
  }
  assert.equal(snap.targetKbps, 48)

  // Recover back to 64
  let ticksToFirstRecovery = 0
  while (snap.targetKbps < 64 && ticksToFirstRecovery < 20) {
    ticksToFirstRecovery++
    snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 35, packetLossPct: 0 }))
  }
  assert.equal(snap.targetKbps, 64)

  // Immediately regress within 15s -> triggers flap penalty on tier 0 (64 kbps)
  for (let i = 0; i < 4; i++) {
    snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 40, packetLossPct: 6 }))
  }
  assert.equal(snap.targetKbps, 48)

  // Next recovery to 64 kbps must require strictly more clean ticks due to flap damping
  let ticksToSecondRecovery = 0
  while (snap.targetKbps < 64 && ticksToSecondRecovery < 30) {
    ticksToSecondRecovery++
    snap = ctrl.ingest(makeSample({ timestamp: (t += 1500), rttMs: 35, packetLossPct: 0 }))
  }
  assert.equal(snap.targetKbps, 64)
  assert.ok(
    ticksToSecondRecovery > ticksToFirstRecovery,
    `Expected flap damping (${ticksToSecondRecovery} > ${ticksToFirstRecovery})`,
  )
})

test('SmartAudioController reacts to reconnects, LiveKit quality, ceiling changes and toggling off', () => {
  const ctrl = new SmartAudioController(128, true)
  let snap = ctrl.onReconnect(5000)
  assert.equal(snap.targetKbps, 24)
  assert.equal(snap.adaptivePtime, true)
  assert.equal(snap.reason, 'Reconnecting')

  // Mid-call server ceiling change to 48 keeps adapted 24 kbps and caps future ceiling at 48
  snap = ctrl.setCeiling(48, 6000)
  assert.equal(snap.ceilingKbps, 48)
  assert.equal(snap.targetKbps, 24)

  // LiveKit poor/lost quality triggers immediate protection
  snap = ctrl.setConnectionQuality('lost', 7000)
  assert.equal(snap.health, 'critical')
  assert.equal(snap.targetKbps, 16)

  // Turning off Smart Voice Upload restores full ceiling and releases protections immediately
  snap = ctrl.setEnabled(false, 8000)
  assert.equal(snap.enabled, false)
  assert.equal(snap.targetKbps, 48)
  assert.equal(snap.adapted, false)
  assert.equal(snap.adaptivePtime, false)
  assert.equal(snap.videoYield, 'none')
  assert.match(formatSmartAudioDetail(ctrl.setEnabled(true, 9000)), /Smart voice upload/)
})

test('VideoYieldController yields competing video bitrate/priority and cleanly restores originals', async () => {
  let state = {
    degradationPreference: 'maintain-resolution',
    encodings: [{ maxBitrate: 4_000_000, priority: 'high', networkPriority: 'high' }],
  }
  const sender = {
    track: { readyState: 'live' },
    getParameters: () => structuredClone(state),
    setParameters: async (next) => {
      state = structuredClone(next)
    },
  }
  const yielder = new VideoYieldController()
  await yielder.apply([sender], 'moderate')
  assert.equal(state.encodings[0].maxBitrate, 2_600_000)
  assert.equal(state.encodings[0].priority, 'low')
  assert.equal(state.encodings[0].networkPriority, 'low')
  assert.equal(state.degradationPreference, 'balanced')

  await yielder.apply([sender], 'severe')
  assert.equal(state.encodings[0].maxBitrate, 1_200_000)
  assert.equal(state.encodings[0].priority, 'very-low')
  assert.equal(state.degradationPreference, 'balanced')

  await yielder.apply([sender], 'none')
  assert.equal(state.encodings[0].maxBitrate, 4_000_000)
  assert.equal(state.encodings[0].priority, 'high')
  assert.equal(state.encodings[0].networkPriority, 'high')
  assert.equal(state.degradationPreference, 'maintain-resolution')
})

test('applyMicEncoding sets bitrate, priority and adaptivePtime and falls back if adaptivePtime is unsupported', async () => {
  let state = { encodings: [{ maxBitrate: 64000 }] }
  let calls = 0
  const modernSender = {
    getParameters: () => structuredClone(state),
    setParameters: async (next) => {
      calls++
      state = structuredClone(next)
    },
  }
  await applyMicEncoding(modernSender, { kbps: 24, adaptivePtime: true, priority: 'high' })
  assert.equal(calls, 1)
  assert.equal(state.encodings[0].maxBitrate, 24000)
  assert.equal(state.encodings[0].adaptivePtime, true)
  assert.equal(state.encodings[0].priority, 'high')
  // Identical second call is a no-op
  await applyMicEncoding(modernSender, { kbps: 24, adaptivePtime: true, priority: 'high' })
  assert.equal(calls, 1)

  // Legacy sender rejecting adaptivePtime falls back cleanly and remembers not to retry extended params
  let legacyState = { encodings: [{ maxBitrate: 64000 }] }
  let legacyCalls = 0
  const legacySender = {
    getParameters: () => structuredClone(legacyState),
    setParameters: async (next) => {
      legacyCalls++
      if ('adaptivePtime' in next.encodings[0]) throw new TypeError('adaptivePtime unsupported')
      legacyState = structuredClone(next)
    },
  }
  await applyMicEncoding(legacySender, { kbps: 16, adaptivePtime: true, priority: 'high' })
  assert.equal(legacyState.encodings[0].maxBitrate, 16000)
  assert.equal(legacyCalls, 2)
  await applyMicEncoding(legacySender, { kbps: 16, adaptivePtime: true, priority: 'high' })
  assert.equal(legacyCalls, 2)
})

test('regression: steady 600 ms high-RTT 0% loss route (89.208.103.151) stays at full 128 kbps with zero false High latency drops', () => {
  const ctrl = new SmartAudioController(128, true)
  let t = 1000
  ctrl.setConnectionQuality('excellent', t, true)

  // 25 ticks of steady 580-660 ms physical RTT with 0% loss and low jitter while streaming video
  let snap
  for (let i = 0; i < 25; i++) {
    snap = ctrl.ingest(
      makeSample({
        timestamp: (t += 1500),
        rttMs: 590 + (i % 4) * 18,
        packetLossPct: 0,
        jitterMs: 12 + (i % 3),
        availableKbps: 3000,
      }),
      { videoActive: true },
    )
    assert.equal(snap.targetKbps, 128, `Unexpected step-down on tick ${i}: ${snap.reason}`)
    assert.equal(snap.videoYield, 'none')
    assert.equal(snap.reason, null)
  }
  assert.equal(ctrl.getTelemetry().stepDownCount, 0)

  // Video BWE glitch down to 40 kbps with 0% audio loss & excellent LiveKit quality must NOT cliff-drop voice to 12 kbps
  for (let i = 0; i < 4; i++) {
    snap = ctrl.ingest(
      makeSample({
        timestamp: (t += 1500),
        rttMs: 605,
        packetLossPct: 0,
        jitterMs: 14,
        availableKbps: 40,
      }),
      { videoActive: true },
    )
  }
  assert.equal(snap.targetKbps, 128)
  assert.equal(snap.videoYield, 'none')

  // Sudden route improvement from 600 ms -> 116 ms must NOT invent phantom bufferbloat
  for (let i = 0; i < 6; i++) {
    snap = ctrl.ingest(
      makeSample({
        timestamp: (t += 1500),
        rttMs: 116,
        packetLossPct: 0,
        jitterMs: 10,
        availableKbps: 8000,
      }),
      { videoActive: true },
    )
    assert.equal(snap.targetKbps, 128)
    assert.ok(snap.queuingDelayMs <= 30, `Phantom bufferbloat on RTT drop: ${snap.queuingDelayMs} ms`)
  }
})

test('regression: zero-loss video queue spikes degrade gently (never 12 kbps), release videoYield in 2 clean ticks, and clear stale reason', () => {
  const ctrl = new SmartAudioController(128, true)
  let t = 1000
  ctrl.setConnectionQuality('excellent', t, true)

  // Clean 120 ms baseline
  for (let i = 0; i < 6; i++) {
    ctrl.ingest(
      makeSample({ timestamp: (t += 1500), rttMs: 120, packetLossPct: 0, jitterMs: 10, availableKbps: 6000 }),
      { videoActive: true },
    )
  }

  // Heavy video-induced UDP queue spike (+500 ms) + BWE crash to 40 kbps while voice has 0% loss
  let snap
  for (let i = 0; i < 5; i++) {
    snap = ctrl.ingest(
      makeSample({ timestamp: (t += 1500), rttMs: 650, packetLossPct: 0, jitterMs: 18, availableKbps: 40 }),
      { videoActive: true },
    )
  }
  assert.ok(snap.targetKbps >= 32, `Zero-loss voice must never slam to 12 kbps (got ${snap.targetKbps})`)
  assert.ok(snap.targetKbps < 128, 'Voice should still step down gently on sustained +500 ms queue')
  assert.equal(snap.videoYield, 'moderate')
  assert.equal(snap.reason, 'Bufferbloat')

  // Once queue clears (2 clean ticks at 120 ms), videoYield releases to 'none' and stale reason clears immediately
  snap = ctrl.ingest(
    makeSample({ timestamp: (t += 1500), rttMs: 120, packetLossPct: 0, jitterMs: 12, availableKbps: 5000 }),
    { videoActive: true },
  )
  snap = ctrl.ingest(
    makeSample({ timestamp: (t += 1500), rttMs: 120, packetLossPct: 0, jitterMs: 12, availableKbps: 5000 }),
    { videoActive: true },
  )
  assert.equal(snap.videoYield, 'none', 'videoYield must release to none within 2 clean ticks')
  assert.equal(snap.reason, null, 'Stale trigger reason must clear once link is healthy')

  // Verify severe yield also releases to none in 2 clean ticks & stale Jitter reason clears during recovery
  const ctrl2 = new SmartAudioController(128, true)
  let t2 = 1000
  ctrl2.ingest(makeSample({ timestamp: (t2 += 1500), rttMs: 120, packetLossPct: 0, jitterMs: 10 }))
  for (let i = 0; i < 6; i++) {
    snap = ctrl2.ingest(makeSample({ timestamp: (t2 += 1500), rttMs: 120, packetLossPct: 0, jitterMs: 220 }))
  }
  assert.equal(snap.videoYield, 'severe')
  assert.equal(snap.reason, 'Jitter')

  // Wait for jitter EWMA to decay below 35 ms, then verify release within 2 clean ticks
  let cleanTicks = 0
  for (let i = 0; i < 12; i++) {
    snap = ctrl2.ingest(makeSample({ timestamp: (t2 += 1500), rttMs: 120, packetLossPct: 0, jitterMs: 12 }))
    if (snap.health === 'excellent' || (snap.health === 'good' && snap.jitterMs < 35)) {
      cleanTicks++
      if (cleanTicks === 1) assert.equal(snap.videoYield, 'moderate')
      if (cleanTicks === 2) {
        assert.equal(snap.videoYield, 'none')
        assert.equal(snap.reason, null)
        break
      }
    }
  }
  assert.ok(cleanTicks >= 2, 'Expected link to reach clean state and release yield within 2 clean ticks')
})

test('regression: zero-loss video queue spike around 220-245 ms does not trigger videoYield, while >=260 ms still yields', () => {
  const ctrl = new SmartAudioController(128, true)
  let t = 1000
  ctrl.setConnectionQuality('excellent', t, true)

  for (let i = 0; i < 6; i++) {
    ctrl.ingest(
      makeSample({ timestamp: (t += 1500), rttMs: 40, packetLossPct: 0, jitterMs: 10, availableKbps: 6000 }),
      { videoActive: true },
    )
  }

  // Queue buildup settling around ~245 ms with 0% loss & low jitter must NOT yield video
  let snap
  for (let i = 0; i < 6; i++) {
    snap = ctrl.ingest(
      makeSample({ timestamp: (t += 1500), rttMs: 285, packetLossPct: 0, jitterMs: 16, availableKbps: 6000 }),
      { videoActive: true },
    )
  }
  assert.ok(snap.queuingDelayMs >= 200 && snap.queuingDelayMs < 260, `Got queue ${snap.queuingDelayMs} ms`)
  assert.equal(snap.videoYield, 'none', 'Moderate 220-245 ms zero-loss queue must not yield video')

  // Sustained deeper queue (>= 260 ms) still yields video to protect voice
  for (let i = 0; i < 4; i++) {
    snap = ctrl.ingest(
      makeSample({ timestamp: (t += 1500), rttMs: 360, packetLossPct: 0, jitterMs: 16, availableKbps: 6000 }),
      { videoActive: true },
    )
  }
  assert.ok(snap.queuingDelayMs >= 260, `Got queue ${snap.queuingDelayMs} ms`)
  assert.equal(snap.videoYield, 'moderate', 'Sustained >= 260 ms queue must still yield video')
})
