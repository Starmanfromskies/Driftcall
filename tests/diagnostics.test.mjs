import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { analyzeDiagnostics, extractTransportStats } from '../src/diagnostics.ts'
import { createDiagnostics } from '../server/diagnostics.mjs'

test('analyzeDiagnostics identifies 1 FPS stream collapse, software encoder, PLI storm, TCP fallback and BWE bottleneck', () => {
  const samples = [
    {
      t: 1000,
      transport: { protocol: 'tcp', localType: 'relay', rttMs: 240, availOutKbps: 1400 },
      audio: {
        targetKbps: 48,
        ceilingKbps: 64,
        health: 'fair',
        reason: 'Bufferbloat',
        adapted: true,
        adaptivePtime: false,
        videoYield: 'none',
        lossPct: 0.5,
        jitterMs: 12,
        rttMs: 240,
        minRttMs: 220,
        queueMs: 20,
        sendKbps: 38,
      },
      outScreen: {
        encoder: 'OpenH264',
        hw: false,
        capW: 1920,
        capH: 1080,
        srcFps: 60,
        encW: 1280,
        encH: 720,
        fps: 1,
        sendKbps: 900,
        maxKbps: 3500,
        qLim: 'bandwidth',
        pliDelta: 6,
      },
      inScreens: [{ peer: '2', w: 1920, h: 1080, fps: 0, freezes: 3, paused: true }],
    },
    {
      t: 4000,
      transport: { protocol: 'tcp', localType: 'relay', rttMs: 260, availOutKbps: 1300 },
      audio: {
        targetKbps: 32,
        ceilingKbps: 64,
        health: 'fair',
        reason: 'Bufferbloat',
        adapted: true,
        adaptivePtime: true,
        videoYield: 'none',
        lossPct: 0.4,
        jitterMs: 14,
        rttMs: 260,
        minRttMs: 220,
        queueMs: 40,
        sendKbps: 28,
      },
      outScreen: {
        encoder: 'OpenH264',
        hw: false,
        capW: 1920,
        capH: 1080,
        srcFps: 60,
        encW: 960,
        encH: 540,
        fps: 2,
        sendKbps: 850,
        maxKbps: 2200,
        qLim: 'bandwidth',
        pliDelta: 5,
      },
      inScreens: [{ peer: '2', w: 1920, h: 1080, fps: 0, freezes: 4, paused: true }],
    },
  ]

  const result = analyzeDiagnostics({
    samples,
    events: [
      { t: 1200, type: 'smartAudio.stepDown' },
      { t: 2200, type: 'smartAudio.stepDown' },
      { t: 3200, type: 'smartAudio.stepDown' },
    ],
    call: { active: true, streamPreset: { height: 1080, fps: 60, mbps: 16, priority: 'detail' } },
    smartTelemetry: { stepDownCount: 3, recoveryCount: 0, triggerCounts: { Bufferbloat: 3 } },
  })

  assert.equal(result.severity, 'critical')
  const codes = new Set(result.findings.map((f) => f.code))
  assert.ok(codes.has('stream.low_fps'))
  assert.ok(codes.has('stream.software_encoder'))
  assert.ok(codes.has('stream.pli_storm'))
  assert.ok(codes.has('stream.bwe_bottleneck'))
  assert.ok(codes.has('stream.sfu_paused'))
  assert.ok(codes.has('transport.tcp_fallback'))
  assert.ok(codes.has('audio.frequent_adaptation'))
})

test('analyzeDiagnostics reports healthy on a clean 235 ms RTT international 1080p60 stream', () => {
  const samples = Array.from({ length: 5 }, (_, i) => ({
    t: 1000 + i * 3000,
    transport: { protocol: 'udp', localType: 'srflx', rttMs: 235, availOutKbps: 14000 },
    audio: {
      targetKbps: 64,
      ceilingKbps: 64,
      health: 'excellent',
      reason: null,
      adapted: false,
      adaptivePtime: false,
      videoYield: 'none',
      lossPct: 0.2,
      jitterMs: 8,
      rttMs: 235,
      minRttMs: 225,
      queueMs: 10,
      sendKbps: 45,
    },
    outScreen: {
      encoder: 'MediaFoundationVideoEncodeAccelerator (AMDh264Encoder)',
      hw: true,
      capW: 1920,
      capH: 1080,
      srcFps: 60,
      encW: 1920,
      encH: 1080,
      fps: 58,
      sendKbps: 8500,
      maxKbps: 12000,
      qLim: 'none',
      pliDelta: 0,
    },
  }))

  const result = analyzeDiagnostics({
    samples,
    events: [],
    call: { active: true, streamPreset: { height: 1080, fps: 60, mbps: 16, priority: 'detail' } },
  })
  assert.equal(result.severity, 'healthy')
  assert.equal(result.findings.length, 0)
  assert.match(result.summary, /Healthy session/)
})

test('extractTransportStats reads protocol, candidate type, RTT and bandwidth estimates', () => {
  const report = new Map([
    ['tr', { type: 'transport', selectedCandidatePairId: 'cp1' }],
    [
      'cp1',
      {
        type: 'candidate-pair',
        state: 'succeeded',
        localCandidateId: 'loc',
        remoteCandidateId: 'rem',
        currentRoundTripTime: 0.232,
        availableOutgoingBitrate: 9_600_000,
        availableIncomingBitrate: 18_000_000,
      },
    ],
    ['loc', { type: 'local-candidate', protocol: 'udp', candidateType: 'relay' }],
    ['rem', { type: 'remote-candidate', protocol: 'udp', candidateType: 'host' }],
  ])
  assert.deepEqual(extractTransportStats(report), {
    protocol: 'udp',
    localType: 'relay',
    remoteType: 'host',
    rttMs: 232,
    availOutKbps: 9600,
    availInKbps: 18000,
  })
})

test('server diagnostics module stores, rate-limits, lists, inspects and clears reports safely', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, displayName TEXT)')
  db.prepare('INSERT INTO users VALUES(1, ?, ?)').run('soheil', 'Soheil')

  const diag = createDiagnostics({
    db,
    all: (sql, ...args) => db.prepare(sql).all(...args),
    get: (sql, ...args) => db.prepare(sql).get(...args),
    run: (sql, ...args) => db.prepare(sql).run(...args),
    requireValue: (ok, msg = 'Invalid', status = 400) => {
      if (!ok) {
        const e = new Error(msg)
        e.status = status
        throw e
      }
    },
    id: (v) => {
      if (!Number.isSafeInteger(v) || v <= 0) throw new Error('Invalid ID')
      return v
    },
  })

  const r1 = diag.submit(1, {
    version: '1.0.35',
    platform: 'win32',
    trigger: 'manual',
    severity: 'warning',
    summary: 'Screen share dropped below 15 FPS',
    findings: [{ code: 'stream.low_fps', severity: 'warning', title: 'Low FPS', detail: 'Avg 9 FPS' }],
    metrics: { outAvgFps: 9, avgRttMs: 232 },
    samples: [{ t: 1000 }],
    events: [{ t: 1000, type: 'stream.start' }],
  })
  assert.equal(r1.id, 1)
  assert.equal(r1.severity, 'warning')

  const list = diag.list(10)
  assert.equal(list.length, 1)
  assert.equal(list[0].username, 'soheil')
  assert.equal(list[0].findings[0].code, 'stream.low_fps')

  const full = diag.detail(r1.id)
  assert.equal(full.report.metrics.outAvgFps, 9)

  // Burst rate limit: 3 per minute allowed, 4th rejected with 429
  diag.submit(1, { version: '1.0.35', platform: 'win32', trigger: 'manual', summary: 'Report 2' })
  diag.submit(1, { version: '1.0.35', platform: 'win32', trigger: 'manual', summary: 'Report 3' })
  assert.throws(
    () => diag.submit(1, { version: '1.0.35', platform: 'win32', trigger: 'manual', summary: 'Report 4' }),
    (err) => err.status === 429,
  )

  diag.clear()
  assert.equal(diag.list(10).length, 0)
  db.close()
})

test('analyzeDiagnostics does not false-flag static 10 FPS desktop as stream.low_fps and detects stream.tiny_resolution', () => {
  // Static 10 FPS Windows desktop at full 1080p: OS only produced 10 FPS and encoder matched 10 FPS -> healthy!
  const staticSamples = Array.from({ length: 5 }, (_, i) => ({
    t: 1000 + i * 3000,
    transport: { protocol: 'udp', localType: 'relay', rttMs: 590, availOutKbps: 10000 },
    audio: {
      targetKbps: 128,
      ceilingKbps: 128,
      health: 'excellent',
      reason: null,
      adapted: false,
      adaptivePtime: false,
      videoYield: 'none',
      lossPct: 0,
      jitterMs: 12,
      rttMs: 590,
      minRttMs: 580,
      queueMs: 10,
      sendKbps: 42,
    },
    outScreen: {
      encoder: 'MediaFoundationVideoEncodeAccelerator (AMDh264Encoder)',
      hw: true,
      capW: 1920,
      capH: 1080,
      srcFps: 10,
      encW: 1920,
      encH: 1080,
      fps: 10,
      sendKbps: 1200,
      maxKbps: 3500,
      qLim: 'bandwidth',
      pliDelta: 0,
    },
  }))
  const staticResult = analyzeDiagnostics({
    samples: staticSamples,
    events: [],
    call: { active: true, streamPreset: { height: 1080, fps: 60, mbps: 12, priority: 'motion' } },
  })
  const staticCodes = new Set(staticResult.findings.map((f) => f.code))
  assert.equal(
    staticCodes.has('stream.low_fps'),
    false,
    'Static 10/10 FPS 1080p desktop must not flag low_fps',
  )
  assert.equal(staticCodes.has('stream.tiny_resolution'), false)

  // Resolution collapse to 240x135 / 640x360 on a 1080p preset MUST flag stream.tiny_resolution and stream.low_fps
  const collapsedSamples = [360, 180, 135, 135].map((encH, i) => ({
    t: 1000 + i * 3000,
    transport: { protocol: 'udp', localType: 'relay', rttMs: 590, availOutKbps: 90 },
    outScreen: {
      encoder: 'OpenH264',
      hw: false,
      capW: 1920,
      capH: 1080,
      srcFps: 10,
      encW: Math.round((encH * 16) / 9),
      encH,
      fps: 10,
      sendKbps: 39,
      maxKbps: 800,
      qLim: 'bandwidth',
      pliDelta: 0,
    },
  }))
  const collapsedResult = analyzeDiagnostics({
    samples: collapsedSamples,
    events: [],
    call: { active: true, streamPreset: { height: 1080, fps: 60, mbps: 12, priority: 'motion' } },
  })
  const collapsedCodes = new Set(collapsedResult.findings.map((f) => f.code))
  assert.equal(collapsedResult.severity, 'critical')
  assert.ok(collapsedCodes.has('stream.tiny_resolution'), 'Must detect resolution collapse <= 360p')
  assert.ok(
    collapsedCodes.has('stream.low_fps'),
    'Bandwidth-limited tiny-resolution collapse must still flag',
  )
  assert.equal(collapsedResult.metrics.outMinEncH, 135)
})

test('analyzeDiagnostics does not false-flag idle 1440p desktop as stream.bwe_bottleneck', () => {
  const idleSamples = Array.from({ length: 5 }, (_, i) => ({
    t: 1000 + i * 3000,
    transport: { protocol: 'udp', localType: 'prflx', rttMs: 28, availOutKbps: 900 },
    audio: {
      targetKbps: 128,
      ceilingKbps: 128,
      health: 'excellent',
      reason: null,
      adapted: false,
      adaptivePtime: false,
      videoYield: 'none',
      lossPct: 0,
      jitterMs: 12,
      rttMs: 28,
      minRttMs: 25,
      queueMs: 3,
      sendKbps: 10,
    },
    outScreen: {
      encoder: 'MediaFoundationVideoEncodeAccelerator (AMDh264Encoder)',
      hw: true,
      capW: 2560,
      capH: 1440,
      srcFps: 12,
      encW: 2560,
      encH: 1440,
      fps: 12,
      sendKbps: 30,
      maxKbps: 4000,
      qLim: 'none',
      pliDelta: 0,
    },
  }))
  const result = analyzeDiagnostics({
    samples: idleSamples,
    events: [],
    call: { active: true, streamPreset: { height: 1440, fps: 60, mbps: 4, priority: 'detail' } },
  })
  const codes = new Set(result.findings.map((f) => f.code))
  assert.equal(codes.has('stream.bwe_bottleneck'), false)
  assert.equal(result.severity, 'healthy')
  assert.equal(result.attribution, 'healthy')
})

test('Lucid Diagnostic classifies app, network and hardware issues accurately and detects expanded conditions', () => {
  // App-side bugs: SW encoder despite gpu.videoEncode=enabled, slow encode, huge-frame burst, thrashing, recovery trap, capture mismatch
  const appSamples = Array.from({ length: 6 }, (_, i) => ({
    t: 1000 + i * 3000,
    transport: { protocol: 'udp', localType: 'prflx', rttMs: 28, availOutKbps: 5000 },
    audio: {
      targetKbps: 128,
      ceilingKbps: 128,
      health: 'excellent',
      reason: null,
      adapted: false,
      adaptivePtime: false,
      videoYield: 'none',
      lossPct: 0,
      jitterMs: 8,
      rttMs: 28,
      minRttMs: 25,
      queueMs: 5,
      sendKbps: 30,
    },
    outScreen: {
      encoder: 'OpenH264',
      hw: false,
      capW: 1920,
      capH: 1080,
      srcFps: 20,
      encW: 960,
      encH: 540,
      fps: 20,
      sendKbps: 200,
      maxKbps: 800,
      scale: 2,
      qLim: 'none',
      pliDelta: 0,
      avgEncMs: 22,
      hugeFrames: i * 4,
      lossPct: 0,
    },
  }))
  const appEvents = Array.from({ length: 5 }, (_, i) => ({
    t: 1000 + i * 1000,
    type: 'stream.adapt',
    detail: { kind: 'stepDown' },
  }))
  const appRes = analyzeDiagnostics({
    samples: appSamples,
    events: appEvents,
    call: { active: true, streamPreset: { height: 1440, fps: 60, mbps: 16, priority: 'detail' } },
    gpu: { vendor: 'NVIDIA', model: 'RTX 4070', videoEncode: 'enabled' },
  })
  assert.equal(appRes.attribution, 'app')
  const appCodes = new Set(appRes.findings.map((f) => f.code))
  assert.ok(appCodes.has('stream.software_encoder'))
  assert.ok(appCodes.has('stream.encoder_slow'))
  assert.ok(appCodes.has('stream.keyframe_burst'))
  assert.ok(appCodes.has('stream.adaptation_thrashing'))
  assert.ok(appCodes.has('stream.recovery_trapped'))
  assert.ok(appCodes.has('stream.capture_mismatch'))
  assert.ok(appRes.findings.every((f) => f.category === 'app'))

  // Hardware-only GPU encode disabled
  const hwRes = analyzeDiagnostics({
    samples: [
      {
        t: 1000,
        outScreen: {
          encoder: 'AMDh264',
          hw: true,
          capH: 1080,
          encH: 1080,
          srcFps: 60,
          fps: 60,
          qLim: 'none',
          pliDelta: 0,
        },
      },
    ],
    events: [],
    call: { active: true, streamPreset: { height: 1080, fps: 60, mbps: 12, priority: 'motion' } },
    gpu: { vendor: 'AMD', model: 'RX 6700 XT', videoEncode: 'disabled_software' },
  })
  assert.equal(hwRes.attribution, 'hardware')
  assert.equal(hwRes.findings[0].code, 'stream.gpu_encode_disabled')
  assert.equal(hwRes.findings[0].category, 'hardware')

  // Network-only Iran ISP / viewer issues: high RTT, high jitter, jitter buffer bloat, downlink loss
  const netSamples = Array.from({ length: 4 }, (_, i) => ({
    t: 1000 + i * 3000,
    transport: { protocol: 'udp', localType: 'relay', rttMs: 360, availOutKbps: 12000 },
    audio: {
      targetKbps: 64,
      ceilingKbps: 64,
      health: 'fair',
      reason: null,
      adapted: false,
      adaptivePtime: false,
      videoYield: 'none',
      lossPct: 0.5,
      jitterMs: 55,
      rttMs: 360,
      minRttMs: 340,
      queueMs: 20,
      sendKbps: 35,
    },
    inScreens: [
      {
        peer: '3',
        fps: 24,
        jitterBufMs: 220,
        lossPct: 6,
        freezes: 0,
        paused: false,
      },
    ],
  }))
  const netRes = analyzeDiagnostics({
    samples: netSamples,
    events: [],
    call: { active: true },
  })
  assert.equal(netRes.attribution, 'network')
  const netCodes = new Set(netRes.findings.map((f) => f.code))
  assert.ok(netCodes.has('transport.high_rtt'))
  assert.ok(netCodes.has('transport.high_jitter'))
  assert.ok(netCodes.has('viewer.jitter_buffer_bloat'))
  assert.ok(netCodes.has('viewer.downlink_loss'))
  assert.ok(netRes.findings.every((f) => f.category === 'network'))
})

test('server diagnostics preserves category and attribution fields', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, displayName TEXT)')
  db.prepare('INSERT INTO users VALUES(1, ?, ?)').run('nika', 'Nika')
  const diag = createDiagnostics({
    db,
    all: (sql, ...args) => db.prepare(sql).all(...args),
    get: (sql, ...args) => db.prepare(sql).get(...args),
    run: (sql, ...args) => db.prepare(sql).run(...args),
    requireValue: (ok, msg = 'Invalid', status = 400) => {
      if (!ok) {
        const e = new Error(msg)
        e.status = status
        throw e
      }
    },
    id: (v) => v,
  })
  const saved = diag.submit(1, {
    version: '1.0.42',
    platform: 'win32',
    trigger: 'manual',
    findings: [
      {
        code: 'transport.high_rtt',
        severity: 'warning',
        category: 'network',
        title: 'High RTT',
        detail: '360 ms',
      },
    ],
  })
  assert.equal(saved.attribution, 'network')
  assert.equal(saved.findings[0].category, 'network')
  const detail = diag.detail(saved.id)
  assert.equal(detail.report.attribution, 'network')
  assert.equal(detail.findings[0].category, 'network')
  db.close()
})

test('analyzeDiagnostics classifies startup stalls, abandoned launches, freezes, renderer crashes, and GPU crashes', () => {
  const res = analyzeDiagnostics({
    samples: [],
    events: [
      {
        t: 1000,
        type: 'app.launch_stall',
        detail: { stage: 'messages', elapsedMs: 20400, action: 'clear-cache-reload', routeReachable: true },
      },
      {
        t: 2000,
        type: 'app.launch_abandoned',
        detail: { stage: 'messages', elapsedMs: 25000, reason: 'Launcher closed while stuck' },
      },
      {
        t: 3000,
        type: 'app.renderer_crash',
        detail: { reason: 'crashed', message: 'Renderer process terminated' },
      },
      {
        t: 4000,
        type: 'app.unresponsive',
        detail: { stage: 'state' },
      },
      {
        t: 5000,
        type: 'app.render_error',
        detail: { reason: 'React ErrorBoundary', message: 'Cannot read properties of undefined' },
      },
      {
        t: 6000,
        type: 'app.gpu_process_crash',
        detail: { reason: 'crashed' },
      },
    ],
    call: null,
    gpu: { vendor: 'AMD', model: 'Radeon RX 6700 XT', videoEncode: 'enabled' },
  })

  assert.equal(res.severity, 'critical')
  assert.equal(res.attribution, 'mixed')
  const byCode = new Map(res.findings.map((f) => [f.code, f]))
  assert.equal(byCode.get('app.launch_stall')?.category, 'app')
  assert.equal(byCode.get('app.launch_abandoned')?.category, 'app')
  assert.equal(byCode.get('app.renderer_crash')?.category, 'app')
  assert.equal(byCode.get('app.unresponsive')?.category, 'app')
  assert.equal(byCode.get('app.render_error')?.category, 'app')
  assert.equal(byCode.get('app.gpu_process_crash')?.category, 'hardware')
  assert.equal(res.metrics.launchStallCount, 2)
  assert.equal(res.metrics.appCrashCount, 2)
  assert.equal(res.metrics.gpuCrashCount, 1)
  assert.equal(res.metrics.unresponsiveCount, 1)

  // Launch stall caused purely by unreachable network route classifies as network
  const netStall = analyzeDiagnostics({
    samples: [],
    events: [
      {
        t: 1000,
        type: 'app.launch_stall',
        detail: { stage: 'routing', elapsedMs: 20100, action: 'retry-route', routeReachable: false },
      },
    ],
    call: null,
  })
  assert.equal(netStall.attribution, 'network')
  assert.equal(netStall.findings[0].code, 'app.launch_stall')
  assert.equal(netStall.findings[0].category, 'network')
})

test('DiagnosticsEngine records incidents and auto-uploads auto-error even outside a voice call', async () => {
  const { DiagnosticsEngine } = await import('../src/diagnostics.ts')
  const engine = new DiagnosticsEngine()
  const uploaded = []
  engine.setVersion('1.0.44')
  engine.setUploader(async (report) => {
    uploaded.push(report)
    return { id: 99, severity: report.severity, summary: report.summary }
  })
  engine.recordIncident({
    kind: 'launch_stall',
    stage: 'messages',
    elapsedMs: 20500,
    action: 'clear-cache-reload',
    routeReachable: true,
  })
  const result = await engine.maybeAutoUpload('auto-error', true)
  assert.ok(result)
  assert.equal(result.uploaded, true)
  assert.equal(result.id, 99)
  assert.equal(uploaded.length, 1)
  assert.equal(uploaded[0].findings[0].code, 'app.launch_stall')
})
