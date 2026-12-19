import type { StreamQuality } from './model'

export type DiagSeverity = 'healthy' | 'warning' | 'critical'
export type DiagCategory = 'app' | 'network' | 'hardware'
export type DiagAttribution = 'healthy' | 'app' | 'network' | 'hardware' | 'mixed'
export type DiagTrigger = 'manual' | 'auto-call-end' | 'auto-stream-issue' | 'auto-audio-issue' | 'auto-error'

export type DiagGpuInfo = {
  vendor: string
  model?: string
  driver?: string
  videoEncode?: string
  videoDecode?: string
  compositor?: string
  deviceCount?: number
}

export type DiagFinding = {
  code: string
  severity: DiagSeverity
  category: DiagCategory
  title: string
  detail: string
}

export type DiagTransportSample = {
  protocol?: string
  localType?: string
  remoteType?: string
  rttMs?: number | null
  availOutKbps?: number | null
  availInKbps?: number | null
}

export type DiagAudioSample = {
  targetKbps: number
  ceilingKbps: number
  health: string
  reason: string | null
  adapted: boolean
  adaptivePtime: boolean
  videoYield: string
  lossPct: number
  jitterMs: number
  rttMs: number | null
  minRttMs: number | null
  queueMs: number
  sendKbps: number | null
  lkQuality?: string
}

export type DiagOutboundScreenSample = {
  encoder?: string
  hw?: boolean
  codec?: string
  capW?: number
  capH?: number
  srcFps?: number
  encW?: number
  encH?: number
  fps?: number
  sendKbps?: number
  maxKbps?: number
  scale?: number
  deg?: string
  qLim?: string
  pliDelta?: number
  nackDelta?: number
  keyframes?: number
  hugeFrames?: number
  avgEncMs?: number
  lossPct?: number
}

export type DiagInboundScreenSample = {
  peer: string
  codec?: string
  decoder?: string
  hwDecode?: boolean
  w?: number
  h?: number
  fps?: number
  recvKbps?: number
  dropped?: number
  freezes?: number
  freezeDurSec?: number
  jitterBufMs?: number
  loss?: number
  lossPct?: number
  nackDelta?: number
  pliDelta?: number
  paused?: boolean
}

export type DiagSample = {
  t: number
  transport?: DiagTransportSample
  audio?: DiagAudioSample
  outScreen?: DiagOutboundScreenSample
  inScreens?: DiagInboundScreenSample[]
}

export type DiagEvent = {
  t: number
  type: string
  detail?: Record<string, unknown>
}

export type DiagIncident = {
  id?: string
  kind: string
  stage?: string
  elapsedMs?: number
  reason?: string
  action?: string
  message?: string
  routeReachable?: boolean
  consecutiveFailures?: number
  version?: string
  at?: number
}

export type DiagCallContext = {
  active: boolean
  startedAt?: number
  channelType?: string
  audioBitrate?: number
  route?: string
  turnActive?: boolean
  nodeId?: number
  streamPreset?: StreamQuality | null
  sharing?: boolean
  watchingCount?: number
}

export type DiagReport = {
  version: string
  platform: string
  trigger: DiagTrigger
  severity: DiagSeverity
  attribution: DiagAttribution
  summary: string
  findings: DiagFinding[]
  env: Record<string, unknown>
  call: DiagCallContext | null
  metrics: Record<string, unknown>
  samples: DiagSample[]
  events: DiagEvent[]
  capturedAt: number
}

export type DiagStoredSummary = {
  id?: number
  uploaded: boolean
  uploadError?: string
  capturedAt: number
  trigger: DiagTrigger
  severity: DiagSeverity
  attribution?: DiagAttribution
  summary: string
  findings: DiagFinding[]
  report: DiagReport
}

const AUTO_KEY = 'lucid:diagAuto'
const HISTORY_KEY = 'lucid:diagHistory'
const MAX_SAMPLES = 60
const MAX_EVENTS = 80
const MAX_HISTORY = 5

export function getAutoDiagnostics(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== 'false'
  } catch {
    return true
  }
}

export function saveAutoDiagnostics(enabled: boolean) {
  try {
    localStorage.setItem(AUTO_KEY, String(enabled))
  } catch {}
  notifyListeners()
}

function readHistory(): DiagStoredSummary[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY) : []
  } catch {
    return []
  }
}

function writeHistory(list: DiagStoredSummary[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY)))
  } catch {}
}

function avg(nums: number[]): number | null {
  if (!nums.length) return null
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10
}

function maxVal(nums: number[]): number | null {
  if (!nums.length) return null
  return Math.round(Math.max(...nums) * 10) / 10
}

function minVal(nums: number[]): number | null {
  if (!nums.length) return null
  return Math.round(Math.min(...nums) * 10) / 10
}

/**
 * Lucid Diagnostic analyzer covering outbound/inbound screen shares,
 * GPU encoder/decoder health, WebRTC transport/ICE fallback, Iran/weak-ISP
 * network constraints, and Smart Voice Upload behavior — separating root
 * causes into `app`, `network`, and `hardware`.
 */
export function analyzeDiagnostics(input: {
  samples: DiagSample[]
  events: DiagEvent[]
  call: DiagCallContext | null
  gpu?: DiagGpuInfo | null
  smartTelemetry?: { stepDownCount: number; recoveryCount: number; triggerCounts: Record<string, number> }
}): {
  severity: DiagSeverity
  attribution: DiagAttribution
  summary: string
  findings: DiagFinding[]
  metrics: Record<string, unknown>
} {
  const { samples, events, call, gpu, smartTelemetry } = input
  const findings: DiagFinding[] = []

  const rtts = samples
    .map((s) => s.transport?.rttMs ?? s.audio?.rttMs)
    .filter((n): n is number => typeof n === 'number' && n > 0)
  const queues = samples.map((s) => s.audio?.queueMs).filter((n): n is number => typeof n === 'number')
  const losses = samples.map((s) => s.audio?.lossPct).filter((n): n is number => typeof n === 'number')
  const jitters = samples.map((s) => s.audio?.jitterMs).filter((n): n is number => typeof n === 'number')
  const availOut = samples
    .map((s) => s.transport?.availOutKbps)
    .filter((n): n is number => typeof n === 'number' && n > 0)

  const protocols = [...new Set(samples.map((s) => s.transport?.protocol).filter(Boolean))]
  const candidateTypes = [...new Set(samples.map((s) => s.transport?.localType).filter(Boolean))]

  const outScreens = samples.map((s) => s.outScreen).filter((x): x is DiagOutboundScreenSample => !!x)
  const activeOutScreens = outScreens.filter(
    (s) => (s.srcFps ?? 0) >= 8 || (s.fps ?? 0) > 0 || s.qLim === 'bandwidth' || s.qLim === 'cpu',
  )
  const outFps = activeOutScreens.map((s) => s.fps).filter((n): n is number => typeof n === 'number')
  const srcFps = activeOutScreens
    .map((s) => s.srcFps)
    .filter((n): n is number => typeof n === 'number' && n > 0)
  const outKbps = activeOutScreens.map((s) => s.sendKbps).filter((n): n is number => typeof n === 'number')
  const encoders = [...new Set(outScreens.map((s) => s.encoder).filter(Boolean))]
  const anySwEncoder = outScreens.some(
    (s) => s.hw === false || (s.encoder && /openh264|libvpx/i.test(s.encoder)),
  )
  const pliSpikes = outScreens.filter((s) => (s.pliDelta ?? 0) >= 4).length
  const totalPliDelta = outScreens.reduce((sum, s) => sum + (s.pliDelta ?? 0), 0)
  const bwLimitedCount = activeOutScreens.filter((s) => s.qLim === 'bandwidth').length
  const cpuLimitedCount = activeOutScreens.filter((s) => s.qLim === 'cpu').length
  const isTinyBwCollapse = (s: DiagOutboundScreenSample) =>
    s.qLim === 'bandwidth' && typeof s.encH === 'number' && s.encH > 0 && s.encH < 480
  const isSourcePacedSample = (s: DiagOutboundScreenSample) =>
    typeof s.srcFps === 'number' &&
    s.srcFps > 0 &&
    typeof s.fps === 'number' &&
    s.fps >= Math.max(1, s.srcFps * 0.8) &&
    !isTinyBwCollapse(s)
  const lowFpsCount = activeOutScreens.filter(
    (s) =>
      !isSourcePacedSample(s) &&
      (s.fps ?? 0) < 15 &&
      ((s.srcFps ?? 0) >= 10 || s.qLim === 'bandwidth' || s.qLim === 'cpu'),
  ).length
  const freezeOutCount = activeOutScreens.filter(
    (s) =>
      !isSourcePacedSample(s) &&
      (s.fps ?? 0) <= 2 &&
      ((s.srcFps ?? 0) >= 8 || s.qLim === 'bandwidth' || s.qLim === 'cpu'),
  ).length
  const tinyBwCount = activeOutScreens.filter(isTinyBwCollapse).length
  const encHeights = outScreens.map((s) => s.encH).filter((n): n is number => typeof n === 'number' && n > 0)
  const capHeights = outScreens.map((s) => s.capH).filter((n): n is number => typeof n === 'number' && n > 0)
  const tinyResSamples = outScreens.filter((s) => typeof s.encH === 'number' && s.encH > 0 && s.encH <= 360)

  const inScreens = samples.flatMap((s) => s.inScreens ?? [])
  const inFps = inScreens.map((s) => s.fps).filter((n): n is number => typeof n === 'number')
  const inJitterBufs = inScreens
    .map((s) => s.jitterBufMs)
    .filter((n): n is number => typeof n === 'number' && n >= 0)
  const inLossPcts = inScreens
    .map((s) => s.lossPct)
    .filter((n): n is number => typeof n === 'number' && n >= 0)
  const inDecoders = [...new Set(inScreens.map((s) => s.decoder).filter(Boolean))]
  const sfuPausedCount = inScreens.filter((s) => s.paused).length
  const maxFreezes =
    maxVal(inScreens.map((s) => s.freezes).filter((n): n is number => typeof n === 'number')) ?? 0
  const maxInJitterBuf = maxVal(inJitterBufs) ?? 0
  const maxInLossPct = maxVal(inLossPcts) ?? 0
  const encMsVals = activeOutScreens
    .map((s) => s.avgEncMs)
    .filter((n): n is number => typeof n === 'number' && n > 0)
  const hugeFrameVals = outScreens
    .map((s) => s.hugeFrames)
    .filter((n): n is number => typeof n === 'number' && n >= 0)
  const hugeFramesDelta =
    hugeFrameVals.length >= 2 ? Math.max(0, hugeFrameVals[hugeFrameVals.length - 1] - hugeFrameVals[0]) : 0
  const adaptStepDowns = events.filter(
    (e) => e.type === 'stream.adapt' && e.detail?.kind === 'stepDown',
  ).length

  const audioSamples = samples.map((s) => s.audio).filter((x): x is DiagAudioSample => !!x)
  const adaptedSamples = audioSamples.filter((a) => a.adapted).length
  const adaptedRatio = audioSamples.length ? Math.round((adaptedSamples / audioSamples.length) * 100) : 0
  const yieldSamples = audioSamples.filter((a) => a.videoYield !== 'none').length
  const stepDowns =
    smartTelemetry?.stepDownCount ?? events.filter((e) => e.type === 'smartAudio.stepDown').length
  const reconnects = events.filter((e) => e.type === 'call.reconnecting').length
  const errors = events.filter((e) => e.type.endsWith('.error'))
  const launchStalls = events.filter((e) => e.type === 'app.launch_stall')
  const launchAbandons = events.filter((e) => e.type === 'app.launch_abandoned')
  const rendererCrashes = events.filter((e) => e.type === 'app.renderer_crash')
  const gpuCrashes = events.filter((e) => e.type === 'app.gpu_process_crash')
  const unresponsiveEvents = events.filter((e) => e.type === 'app.unresponsive')
  const renderErrors = events.filter((e) => e.type === 'app.render_error')
  const loadFailures = events.filter((e) => e.type === 'app.load_failed')

  const avgLoss = avg(losses) ?? 0
  const maxQueue = maxVal(queues) ?? 0
  const avgRtt = avg(rtts)
  const avgJitter = avg(jitters) ?? 0
  const presetHeight = call?.streamPreset?.height ?? maxVal(capHeights) ?? 0
  const presetFps = call?.streamPreset?.fps ?? 60

  // 1. Outbound screen share FPS collapse / 1-FPS detection
  const avgOutFps = avg(outFps)
  const avgSrcFps = avg(srcFps)
  const staticDesktopPaced =
    avgSrcFps !== null &&
    avgSrcFps < 15 &&
    avgOutFps !== null &&
    avgOutFps >= avgSrcFps * 0.8 &&
    tinyBwCount === 0
  if (
    !staticDesktopPaced &&
    (freezeOutCount >= 2 || (activeOutScreens.length >= 3 && lowFpsCount / activeOutScreens.length >= 0.4))
  ) {
    const causeParts = [
      bwLimitedCount > 0 && `bandwidth-limited (${bwLimitedCount} samples)`,
      cpuLimitedCount > 0 && `CPU-limited (${cpuLimitedCount} samples)`,
      anySwEncoder && `software encoder (${encoders.join(', ')})`,
      pliSpikes > 0 && `PLI keyframe storms (${pliSpikes} bursts)`,
      yieldSamples > 0 && `voice-yield active (${yieldSamples} samples)`,
    ].filter(Boolean)
    const category: DiagCategory =
      bwLimitedCount > 0 || pliSpikes > 0 || avgLoss >= 3 ? 'network' : anySwEncoder ? 'app' : 'hardware'
    findings.push({
      code: 'stream.low_fps',
      severity: freezeOutCount >= 2 ? 'critical' : 'warning',
      category,
      title: freezeOutCount >= 2 ? 'Screen share stalled near 0–2 FPS' : 'Screen share dropped below 15 FPS',
      detail:
        `Avg ${avgOutFps ?? 0} FPS (min ${minVal(outFps) ?? 0}, capture avg ${avgSrcFps ?? 0} FPS, avg ${avg(outKbps) ?? 0} kbps)` +
        (causeParts.length ? ` — likely cause: ${causeParts.join(', ')}.` : '.'),
    })
  }

  // 1b. Severe outbound resolution collapse (e.g. 1080p/720p stream crushed to <= 360p)
  const presetKbps = call?.streamPreset ? call.streamPreset.mbps * 1000 : null
  const avgAvail = avg(availOut)
  if (
    presetHeight >= 720 &&
    (tinyResSamples.length >= 2 ||
      (outScreens.length > 0 && tinyResSamples.length / outScreens.length >= 0.3))
  ) {
    const minEncH = minVal(tinyResSamples.map((s) => s.encH!))
    findings.push({
      code: 'stream.tiny_resolution',
      severity:
        (minEncH !== null && minEncH <= 240) ||
        (outScreens.length >= 2 && tinyResSamples.length / outScreens.length >= 0.5)
          ? 'critical'
          : 'warning',
      category: bwLimitedCount > 0 || (avgAvail !== null && avgAvail < 1200) ? 'network' : 'app',
      title: `Screen share resolution collapsed to ${minEncH ?? 360}p`,
      detail: `Encoded height dropped to ${minEncH ?? 360}p (${tinyResSamples.length}/${outScreens.length} samples <= 360p) while streaming a ${presetHeight}p preset.`,
    })
  }

  // 2. Software encoder fallback
  if (anySwEncoder) {
    findings.push({
      code: 'stream.software_encoder',
      severity: 'warning',
      category: gpu?.videoEncode === 'enabled' ? 'app' : 'hardware',
      title: 'Software video encoder in use',
      detail: `Encoder reported ${encoders.join(', ') || 'CPU software'} instead of GPU hardware acceleration, which can reduce 1080p 60 FPS throughput.`,
    })
  }

  // 2b. GPU hardware encode disabled at Chromium/driver level
  if (outScreens.length > 0 && gpu?.videoEncode && gpu.videoEncode.startsWith('disabled')) {
    findings.push({
      code: 'stream.gpu_encode_disabled',
      severity: 'warning',
      category: 'hardware',
      title: 'Hardware video encoding disabled by GPU/driver',
      detail: `${gpu.vendor}${gpu.model ? ' ' + gpu.model : ''} reported video_encode=${gpu.videoEncode}${gpu.driver ? ` (driver ${gpu.driver})` : ''}. Update GPU drivers or enable hardware acceleration.`,
    })
  }

  // 2c. Slow frame encoding time
  const encThresholdMs = presetFps >= 50 ? 16.5 : 30
  const slowEncSamples = activeOutScreens.filter(
    (s) => typeof s.avgEncMs === 'number' && s.avgEncMs >= encThresholdMs,
  )
  if (slowEncSamples.length >= 3) {
    findings.push({
      code: 'stream.encoder_slow',
      severity: 'warning',
      category: anySwEncoder ? 'app' : 'hardware',
      title: 'Video encoder slower than target frame rate',
      detail: `Average encode time reached ${avg(encMsVals) ?? 0} ms/frame across ${slowEncSamples.length} samples (budget ${encThresholdMs} ms for ${presetFps} FPS).`,
    })
  }

  // 2d. Keyframe / huge-frame bursts on a clean link
  if (hugeFramesDelta >= 15 && avgLoss < 1) {
    findings.push({
      code: 'stream.keyframe_burst',
      severity: 'warning',
      category: 'app',
      title: 'Excessive large video frame bursts',
      detail: `Observed +${hugeFramesDelta} oversized frames while packet loss stayed at ${avgLoss}%, which can trip WebRTC delay-based congestion control.`,
    })
  }

  // 2e. Adaptation thrashing (repeated step-downs)
  if (adaptStepDowns >= 5) {
    findings.push({
      code: 'stream.adaptation_thrashing',
      severity: 'warning',
      category: 'app',
      title: 'Stream quality stepped down repeatedly',
      detail: `Adaptive controller issued ${adaptStepDowns} stepDown adjustments during this session.`,
    })
  }

  // 2f. Recovery trapped at low resolution or <= 1 Mbps on a clean source-paced link
  let trappedStreak = 0
  let maxTrappedStreak = 0
  for (const s of samples) {
    const o = s.outScreen
    if (
      o &&
      ((o.scale ?? 1) > 1.2 || (typeof o.maxKbps === 'number' && o.maxKbps > 0 && o.maxKbps <= 1000)) &&
      isSourcePacedSample(o) &&
      (o.lossPct ?? 0) < 1 &&
      (o.pliDelta ?? 0) === 0 &&
      (s.audio?.queueMs ?? 0) < 60
    ) {
      trappedStreak += 1
      if (trappedStreak > maxTrappedStreak) maxTrappedStreak = trappedStreak
    } else {
      trappedStreak = 0
    }
  }
  if (maxTrappedStreak >= 6) {
    findings.push({
      code: 'stream.recovery_trapped',
      severity: 'critical',
      category: 'app',
      title: 'Stream stayed trapped at reduced quality',
      detail: `Stayed downscaled or capped <= 1000 kbps for ${maxTrappedStreak} consecutive clean samples (0% loss, no PLI bursts, low queue delay).`,
    })
  }

  // 2g. Capture resolution mismatch against preset
  const mismatchSamples = outScreens.filter(
    (s) =>
      presetHeight >= 720 &&
      typeof s.capH === 'number' &&
      s.capH > 0 &&
      Math.abs(s.capH - presetHeight) / presetHeight > 0.2,
  )
  if (mismatchSamples.length >= 3) {
    findings.push({
      code: 'stream.capture_mismatch',
      severity: 'warning',
      category: 'app',
      title: 'Captured resolution differs from selected preset',
      detail: `Captured height averaged ${avg(capHeights) ?? 0}p while streaming a ${presetHeight}p preset (${mismatchSamples.length} samples).`,
    })
  }

  // 3. PLI keyframe storms
  if (pliSpikes >= 2 || totalPliDelta >= 12) {
    findings.push({
      code: 'stream.pli_storm',
      severity: pliSpikes >= 4 ? 'critical' : 'warning',
      category: 'network',
      title: 'Frequent keyframe (PLI) requests from viewers',
      detail: `Observed ${totalPliDelta} PLI requests across ${pliSpikes} bursts, indicating dropped video packets on uplink or subscriber links.`,
    })
  }

  // 4. Uplink BWE bottleneck vs selected stream preset
  const avgOutKbps = avg(outKbps) ?? 0
  if (
    presetKbps &&
    avgAvail !== null &&
    outScreens.length >= 2 &&
    avgAvail < presetKbps * 0.55 &&
    (bwLimitedCount > 0 || lowFpsCount > 0 || tinyResSamples.length > 0 || avgOutKbps >= 500)
  ) {
    findings.push({
      code: 'stream.bwe_bottleneck',
      severity: avgAvail < 1800 ? 'critical' : 'warning',
      category: 'network',
      title: 'Available upload bandwidth below stream preset',
      detail: `Estimated uplink averaged ${Math.round(avgAvail)} kbps while streaming with a ${presetKbps} kbps ceiling (${call?.streamPreset?.height}p ${call?.streamPreset?.fps} FPS).`,
    })
  }

  // 5. Remote watched stream paused by SFU or frozen
  if (sfuPausedCount > 0 || maxFreezes >= 2) {
    const netSfu = sfuPausedCount > 0 || maxInLossPct >= 2 || maxInJitterBuf >= 120
    findings.push({
      code: 'stream.sfu_paused',
      severity: sfuPausedCount >= 2 ? 'critical' : 'warning',
      category: netSfu ? 'network' : 'app',
      title:
        sfuPausedCount > 0
          ? 'Watched stream paused by media server'
          : 'Watched stream experienced video freezes',
      detail: `Paused samples: ${sfuPausedCount}, freezes: ${maxFreezes}, inbound avg FPS: ${avg(inFps) ?? 0}.`,
    })
  }

  // 5b. Viewer low FPS (non-paused), jitter buffer bloat, downlink packet loss
  const lowInFpsCount = inScreens.filter((s) => !s.paused && typeof s.fps === 'number' && s.fps < 15).length
  if (sfuPausedCount === 0 && lowInFpsCount >= 3) {
    const netViewer = maxInLossPct >= 2 || maxInJitterBuf >= 120
    findings.push({
      code: 'viewer.low_fps',
      severity: 'warning',
      category: netViewer ? 'network' : 'hardware',
      title: 'Watched stream played below 15 FPS',
      detail: `Inbound video averaged ${avg(inFps) ?? 0} FPS (${lowInFpsCount} low samples${inDecoders.length ? `, decoder: ${inDecoders.join(', ')}` : ''}).`,
    })
  }
  const highJbCount = inScreens.filter((s) => (s.jitterBufMs ?? 0) >= 150).length
  if (highJbCount >= 2) {
    findings.push({
      code: 'viewer.jitter_buffer_bloat',
      severity: 'warning',
      category: 'network',
      title: 'Watched stream buffered heavily',
      detail: `Inbound jitter buffer reached ${Math.round(maxInJitterBuf)} ms (avg ${avg(inJitterBufs) ?? 0} ms across ${highJbCount} high samples).`,
    })
  }
  const highInLossCount = inScreens.filter((s) => (s.lossPct ?? 0) >= 3).length
  if (highInLossCount >= 2) {
    findings.push({
      code: 'viewer.downlink_loss',
      severity: maxInLossPct >= 10 ? 'critical' : 'warning',
      category: 'network',
      title: 'Downlink video packet loss while watching',
      detail: `Inbound video loss peaked at ${maxInLossPct}% across ${highInLossCount} samples.`,
    })
  }

  // 6. TCP media fallback
  if (protocols.includes('tcp') && !protocols.includes('udp')) {
    findings.push({
      code: 'transport.tcp_fallback',
      severity: 'warning',
      category: 'network',
      title: 'Media transport fell back to TCP',
      detail:
        'WebRTC is carrying media over TCP instead of UDP (often due to ISP/firewall UDP blocking), which adds head-of-line delay for 60 FPS streams.',
    })
  }

  // 7. Sustained packet loss, bufferbloat, high jitter, high RTT
  if (avgLoss >= 4 || (maxVal(losses) ?? 0) >= 12) {
    findings.push({
      code: 'transport.packet_loss',
      severity: avgLoss >= 8 ? 'critical' : 'warning',
      category: 'network',
      title: 'Elevated audio upload packet loss',
      detail: `Audio upload loss averaged ${avgLoss}% (peak ${maxVal(losses) ?? 0}%).`,
    })
  }
  if (maxQueue >= 180) {
    findings.push({
      code: 'transport.bufferbloat',
      severity: maxQueue >= 320 ? 'critical' : 'warning',
      category: 'network',
      title: 'Upload bufferbloat detected',
      detail: `RTT spiked +${Math.round(maxQueue)} ms above baseline (avg RTT ${avgRtt ?? 0} ms).`,
    })
  }
  if (jitters.length >= 3 && avgJitter >= 40) {
    findings.push({
      code: 'transport.high_jitter',
      severity: 'warning',
      category: 'network',
      title: 'High network jitter detected',
      detail: `Audio uplink jitter averaged ${avgJitter} ms (peak ${maxVal(jitters) ?? 0} ms).`,
    })
  }
  if (rtts.length >= 3 && (avgRtt ?? 0) >= 300) {
    findings.push({
      code: 'transport.high_rtt',
      severity: 'warning',
      category: 'network',
      title: 'High baseline latency to media server',
      detail: `Round-trip time averaged ${avgRtt} ms (peak ${maxVal(rtts) ?? 0} ms).`,
    })
  }

  // 8. Smart Voice Upload sensitivity check
  if (stepDowns >= 3 || (audioSamples.length >= 6 && adaptedRatio >= 50 && avgLoss < 2 && maxQueue < 120)) {
    const triggers = smartTelemetry?.triggerCounts
      ? Object.entries(smartTelemetry.triggerCounts)
          .map(([k, v]) => `${k}×${v}`)
          .join(', ')
      : ''
    findings.push({
      code: 'audio.frequent_adaptation',
      severity: 'warning',
      category: avgLoss < 2 && maxQueue < 120 && adaptedRatio >= 50 ? 'app' : 'network',
      title: 'Smart Voice Upload adapted frequently',
      detail: `Stepped down ${stepDowns} times (${adaptedRatio}% of samples adapted, avg loss ${avgLoss}%, avg RTT ${avgRtt ?? 0} ms${triggers ? ', triggers: ' + triggers : ''}).`,
    })
  }

  // 9. Reconnects / runtime errors
  if (reconnects > 0 || errors.length > 0) {
    findings.push({
      code: 'call.instability',
      severity: reconnects >= 2 || errors.length >= 2 ? 'critical' : 'warning',
      category: errors.length > 0 ? 'app' : 'network',
      title: 'Call reconnects or media errors recorded',
      detail: `Reconnects: ${reconnects}, media errors: ${errors.length}.`,
    })
  }

  // 10. Startup stalls, abandoned launches, freezes, and process crashes
  if (launchStalls.length > 0) {
    const latest = launchStalls[launchStalls.length - 1]
    const stage = String(latest.detail?.stage ?? 'unknown')
    const elapsedSec =
      typeof latest.detail?.elapsedMs === 'number'
        ? Math.round((latest.detail.elapsedMs / 1000) * 10) / 10
        : null
    const action = typeof latest.detail?.action === 'string' ? latest.detail.action : ''
    const allNetworkBlocked = launchStalls.every(
      (e) =>
        ['routing', 'state', 'messages'].includes(String(e.detail?.stage ?? '')) &&
        e.detail?.routeReachable === false,
    )
    findings.push({
      code: 'app.launch_stall',
      severity: allNetworkBlocked ? 'warning' : 'critical',
      category: allNetworkBlocked ? 'network' : 'app',
      title: allNetworkBlocked
        ? 'Launcher stalled waiting for network route'
        : 'Launcher stalled during startup',
      detail: `Stalled at stage "${stage}"${elapsedSec !== null ? ` after ${elapsedSec}s` : ''}${action ? ` (recovery: ${action})` : ''}${launchStalls.length > 1 ? ` · ${launchStalls.length} events` : ''}.`,
    })
  }
  if (launchAbandons.length > 0) {
    const latest = launchAbandons[launchAbandons.length - 1]
    const stage = String(latest.detail?.stage ?? 'unknown')
    const reason =
      typeof latest.detail?.reason === 'string' ? latest.detail.reason : 'Unclean exit during launch'
    findings.push({
      code: 'app.launch_abandoned',
      severity: 'critical',
      category: 'app',
      title: 'Previous launch froze or exited before opening',
      detail: `${reason} (stage "${stage}", ${launchAbandons.length}×).`,
    })
  }
  if (rendererCrashes.length > 0) {
    const latest = rendererCrashes[rendererCrashes.length - 1]
    const reason = String(latest.detail?.reason ?? 'crashed')
    const msg = typeof latest.detail?.message === 'string' ? ` — ${latest.detail.message}` : ''
    findings.push({
      code: 'app.renderer_crash',
      severity: 'critical',
      category: 'app',
      title: 'App renderer process crashed',
      detail: `Observed ${rendererCrashes.length} renderer crash(es), latest reason: ${reason}${msg}.`,
    })
  }
  if (gpuCrashes.length > 0) {
    const latest = gpuCrashes[gpuCrashes.length - 1]
    const reason = String(latest.detail?.reason ?? 'crashed')
    findings.push({
      code: 'app.gpu_process_crash',
      severity: 'critical',
      category: 'hardware',
      title: 'GPU process crashed',
      detail: `Chromium GPU process exited (${reason}, ${gpuCrashes.length}×)${gpu?.vendor ? ` on ${gpu.vendor}${gpu.model ? ' ' + gpu.model : ''}` : ''}.`,
    })
  }
  if (unresponsiveEvents.length > 0) {
    const latest = unresponsiveEvents[unresponsiveEvents.length - 1]
    const stage = typeof latest.detail?.stage === 'string' ? latest.detail.stage : ''
    findings.push({
      code: 'app.unresponsive',
      severity: 'critical',
      category: 'app',
      title: 'App window froze (unresponsive)',
      detail: `Main window stopped responding (${unresponsiveEvents.length}×${stage ? `, stage "${stage}"` : ''}).`,
    })
  }
  if (renderErrors.length > 0) {
    const latest = renderErrors[renderErrors.length - 1]
    const msg =
      typeof latest.detail?.message === 'string' && latest.detail.message
        ? latest.detail.message
        : String(latest.detail?.reason ?? 'Uncaught error')
    findings.push({
      code: 'app.render_error',
      severity: 'critical',
      category: 'app',
      title: 'Unhandled UI crash or runtime error',
      detail: `${renderErrors.length} unhandled error(s) — latest: ${msg}.`,
    })
  }
  if (loadFailures.length > 0) {
    const latest = loadFailures[loadFailures.length - 1]
    const reason = String(latest.detail?.reason ?? 'did-fail-load')
    findings.push({
      code: 'app.load_failed',
      severity: 'critical',
      category: 'app',
      title: 'App window failed to load',
      detail: `Main window load failed (${loadFailures.length}×): ${reason}.`,
    })
  }

  const appFindingCount = findings.filter((f) => f.category === 'app').length
  const networkFindingCount = findings.filter((f) => f.category === 'network').length
  const hardwareFindingCount = findings.filter((f) => f.category === 'hardware').length
  const presentCats = [
    appFindingCount > 0 ? 'app' : null,
    networkFindingCount > 0 ? 'network' : null,
    hardwareFindingCount > 0 ? 'hardware' : null,
  ].filter(Boolean) as DiagCategory[]
  const attribution: DiagAttribution =
    presentCats.length === 0 ? 'healthy' : presentCats.length === 1 ? presentCats[0] : 'mixed'

  const severity: DiagSeverity = findings.some((f) => f.severity === 'critical')
    ? 'critical'
    : findings.some((f) => f.severity === 'warning')
      ? 'warning'
      : 'healthy'

  const summary =
    findings.length === 0
      ? samples.length > 0
        ? `Healthy session · RTT ${avgRtt ?? '—'} ms · Loss ${avgLoss}%${outFps.length ? ` · Stream ${avg(outFps)} FPS` : ''}`
        : 'Ready · No call or stream issues recorded yet'
      : findings
          .map((f) => f.title)
          .slice(0, 2)
          .join(' · ')

  const metrics: Record<string, unknown> = {
    attribution,
    appFindingCount,
    networkFindingCount,
    hardwareFindingCount,
    gpu: gpu ?? undefined,
    sampleCount: samples.length,
    avgRttMs: avgRtt,
    maxRttMs: maxVal(rtts),
    maxQueueMs: maxVal(queues),
    avgLossPct: avg(losses),
    maxLossPct: maxVal(losses),
    avgJitterMs: avg(jitters),
    avgAvailOutKbps: avgAvail,
    protocols,
    candidateTypes,
    outScreenSamples: outScreens.length,
    outEncoders: encoders,
    outAvgEncMs: avg(encMsVals),
    outHugeFramesDelta: hugeFramesDelta,
    adaptStepDowns,
    outAvgFps: avgOutFps,
    outMinFps: minVal(outFps),
    outAvgSrcFps: avgSrcFps,
    outMinEncH: minVal(encHeights),
    outAvgKbps: avg(outKbps),
    outPliTotal: totalPliDelta,
    inScreenSamples: inScreens.length,
    inDecoders,
    inAvgFps: avg(inFps),
    inAvgJitterBufMs: avg(inJitterBufs),
    inMaxLossPct: maxVal(inLossPcts),
    inSfuPausedCount: sfuPausedCount,
    smartStepDowns: stepDowns,
    smartAdaptedPct: adaptedRatio,
    smartTriggers: smartTelemetry?.triggerCounts ?? {},
    reconnects,
    errorCount: errors.length,
    launchStallCount: launchStalls.length + launchAbandons.length,
    appCrashCount: rendererCrashes.length + renderErrors.length + loadFailures.length,
    gpuCrashCount: gpuCrashes.length,
    unresponsiveCount: unresponsiveEvents.length,
  }

  return { severity, attribution, summary, findings, metrics }
}

/**
 * Extracts selected ICE candidate pair details (protocol udp/tcp, candidate type host/srflx/relay,
 * RTT and bandwidth estimates) from a WebRTC transport RTCStatsReport.
 */
export function extractTransportStats(
  report: ReadonlyMap<string, any> | undefined,
): DiagTransportSample | undefined {
  if (!report) return undefined
  let pair: any
  report.forEach((stat) => {
    if (stat?.type === 'transport' && typeof stat.selectedCandidatePairId === 'string') {
      const candidate = report.get(stat.selectedCandidatePairId)
      if (candidate?.type === 'candidate-pair') pair = candidate
    }
  })
  if (!pair) {
    report.forEach((stat) => {
      if (stat?.type === 'candidate-pair' && stat.state === 'succeeded' && stat.nominated) pair = stat
    })
  }
  if (!pair) return undefined
  const local = typeof pair.localCandidateId === 'string' ? report.get(pair.localCandidateId) : undefined
  const remote = typeof pair.remoteCandidateId === 'string' ? report.get(pair.remoteCandidateId) : undefined
  return {
    protocol: local?.protocol ?? remote?.protocol,
    localType: local?.candidateType,
    remoteType: remote?.candidateType,
    rttMs:
      typeof pair.currentRoundTripTime === 'number' ? Math.round(pair.currentRoundTripTime * 1000) : null,
    availOutKbps:
      typeof pair.availableOutgoingBitrate === 'number' && pair.availableOutgoingBitrate > 0
        ? Math.round(pair.availableOutgoingBitrate / 1000)
        : null,
    availInKbps:
      typeof pair.availableIncomingBitrate === 'number' && pair.availableIncomingBitrate > 0
        ? Math.round(pair.availableIncomingBitrate / 1000)
        : null,
  }
}

export class DiagnosticsEngine {
  private samples: DiagSample[] = []
  private events: DiagEvent[] = []
  private call: DiagCallContext | null = null
  private smartTelemetry: {
    stepDownCount: number
    recoveryCount: number
    triggerCounts: Record<string, number>
  } = {
    stepDownCount: 0,
    recoveryCount: 0,
    triggerCounts: {},
  }
  private appVersion = 'unknown'
  private routeInfo: Record<string, unknown> = {}
  private gpuInfo: DiagGpuInfo | null = null
  private lastAutoUploadAt = 0
  private hasUnreportedAppIncident = false
  private history: DiagStoredSummary[] = readHistory()
  private uploading = false
  private uploader?: (report: DiagReport) => Promise<{ id: number; severity: DiagSeverity; summary: string }>

  setUploader(fn: (report: DiagReport) => Promise<{ id: number; severity: DiagSeverity; summary: string }>) {
    this.uploader = fn
  }

  setVersion(version: string) {
    if (version) this.appVersion = version
  }

  setRoute(route: Record<string, unknown>) {
    this.routeInfo = route
  }

  setGpu(gpu: DiagGpuInfo) {
    if (gpu && typeof gpu.vendor === 'string') this.gpuInfo = gpu
  }

  startCall(ctx: Omit<DiagCallContext, 'active' | 'startedAt'>) {
    this.samples = []
    this.events = []
    this.smartTelemetry = { stepDownCount: 0, recoveryCount: 0, triggerCounts: {} }
    this.call = { ...ctx, active: true, startedAt: Date.now() }
    this.recordEvent('call.start', {
      channelType: ctx.channelType,
      audioBitrate: ctx.audioBitrate,
      turnActive: !!ctx.turnActive,
      nodeId: ctx.nodeId,
    })
  }

  updateCall(patch: Partial<DiagCallContext>) {
    if (!this.call) this.call = { active: true, startedAt: Date.now(), ...patch }
    else this.call = { ...this.call, ...patch }
    notifyListeners()
  }

  endCall() {
    if (this.call) {
      this.recordEvent('call.end', {
        durationSec: this.call.startedAt ? Math.round((Date.now() - this.call.startedAt) / 1000) : 0,
      })
      this.call = { ...this.call, active: false }
    }
    notifyListeners()
  }

  recordEvent(type: string, detail?: Record<string, unknown>) {
    this.events.push({ t: Date.now(), type, ...(detail ? { detail } : {}) })
    if (this.events.length > MAX_EVENTS) this.events.shift()
    notifyListeners()
  }

  recordIncident(incident: DiagIncident) {
    if (!incident || typeof incident.kind !== 'string') return
    const typeMap: Record<string, string> = {
      launch_stall: 'app.launch_stall',
      launch_abandoned: 'app.launch_abandoned',
      launch_unclean_exit: 'app.launch_abandoned',
      renderer_crash: 'app.renderer_crash',
      child_process_crash: 'app.renderer_crash',
      gpu_process_crash: 'app.gpu_process_crash',
      renderer_unresponsive: 'app.unresponsive',
      render_error: 'app.render_error',
      load_failed: 'app.load_failed',
    }
    const type = typeMap[incident.kind] ?? 'app.render_error'
    const detail: Record<string, unknown> = { kind: incident.kind }
    if (incident.stage) detail.stage = incident.stage
    if (typeof incident.elapsedMs === 'number') detail.elapsedMs = incident.elapsedMs
    if (incident.reason) detail.reason = incident.reason
    if (incident.action) detail.action = incident.action
    if (incident.message) detail.message = incident.message
    if (typeof incident.routeReachable === 'boolean') detail.routeReachable = incident.routeReachable
    if (typeof incident.consecutiveFailures === 'number')
      detail.consecutiveFailures = incident.consecutiveFailures
    if (incident.version) detail.version = incident.version
    this.events.push({
      t: typeof incident.at === 'number' && Number.isFinite(incident.at) ? incident.at : Date.now(),
      type,
      detail,
    })
    if (this.events.length > MAX_EVENTS) this.events.shift()
    this.hasUnreportedAppIncident = true
    notifyListeners()
  }

  recordSample(
    sample: DiagSample,
    telemetry?: { stepDownCount: number; recoveryCount: number; triggerCounts: Record<string, number> },
  ) {
    this.samples.push(sample)
    if (this.samples.length > MAX_SAMPLES) this.samples.shift()
    if (telemetry) this.smartTelemetry = telemetry
    notifyListeners()
  }

  buildReport(trigger: DiagTrigger): DiagReport {
    const analysis = analyzeDiagnostics({
      samples: this.samples,
      events: this.events,
      call: this.call,
      gpu: this.gpuInfo,
      smartTelemetry: this.smartTelemetry,
    })
    const codecs =
      typeof RTCRtpSender !== 'undefined' && typeof RTCRtpSender.getCapabilities === 'function'
        ? [...new Set((RTCRtpSender.getCapabilities('video')?.codecs ?? []).map((c) => c.mimeType))]
        : []
    const env: Record<string, unknown> = {
      screen:
        typeof window !== 'undefined' && window.screen
          ? {
              width: window.screen.width,
              height: window.screen.height,
              dpr: window.devicePixelRatio || 1,
            }
          : undefined,
      cores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined,
      codecs,
      gpu: this.gpuInfo ?? undefined,
      route: this.routeInfo,
    }
    return {
      version: this.appVersion,
      platform: typeof window !== 'undefined' ? (window.drift?.platform ?? 'unknown') : 'node',
      trigger,
      severity: analysis.severity,
      attribution: analysis.attribution,
      summary: analysis.summary,
      findings: analysis.findings,
      env,
      call: this.call,
      metrics: analysis.metrics,
      samples: this.samples.slice(-MAX_SAMPLES),
      events: this.events.slice(-MAX_EVENTS),
      capturedAt: Date.now(),
    }
  }

  async submit(trigger: DiagTrigger, opts?: { allowServer?: boolean }): Promise<DiagStoredSummary> {
    const report = this.buildReport(trigger)
    const allowServer = opts?.allowServer !== false
    let entry: DiagStoredSummary = {
      uploaded: false,
      capturedAt: report.capturedAt,
      trigger,
      severity: report.severity,
      attribution: report.attribution,
      summary: report.summary,
      findings: report.findings,
      report,
    }
    if (allowServer && this.uploader) {
      this.uploading = true
      notifyListeners()
      try {
        const res = await this.uploader(report)
        entry = { ...entry, id: res.id, uploaded: true }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        entry = {
          ...entry,
          uploaded: false,
          uploadError:
            msg === 'Unknown action.'
              ? 'Saved locally. Upgrade the Lucid server core to receive diagnostic reports on the server.'
              : msg,
        }
      } finally {
        this.uploading = false
      }
    }
    this.history = [entry, ...this.history].slice(0, MAX_HISTORY)
    writeHistory(this.history)
    notifyListeners()
    return entry
  }

  async maybeAutoUpload(trigger: DiagTrigger, featureEnabled: boolean): Promise<DiagStoredSummary | null> {
    if (!featureEnabled || !getAutoDiagnostics() || this.uploading) return null
    const now = Date.now()
    const hasAppIncident = this.events.some((e) => e.type.startsWith('app.'))
    const minInterval =
      trigger === 'auto-error' && this.hasUnreportedAppIncident
        ? 30_000
        : trigger === 'auto-call-end'
          ? 60_000
          : 5 * 60_000
    if (now - this.lastAutoUploadAt < minInterval) return null
    if (
      this.samples.length < 2 &&
      !hasAppIncident &&
      this.events.filter((e) => e.type.endsWith('.error')).length === 0
    )
      return null
    const preview = this.buildReport(trigger)
    if (preview.severity === 'healthy') return null
    this.lastAutoUploadAt = now
    const result = await this.submit(trigger, { allowServer: true })
    if (result.uploaded) this.hasUnreportedAppIncident = false
    return result
  }

  getState() {
    const live = this.buildReport('manual')
    return {
      autoEnabled: getAutoDiagnostics(),
      uploading: this.uploading,
      live,
      history: this.history,
    }
  }
}

export const diagnostics = new DiagnosticsEngine()

const diagListeners = new Set<() => void>()
function notifyListeners() {
  for (const fn of diagListeners) fn()
}

export function subscribeDiagnostics(fn: () => void) {
  diagListeners.add(fn)
  return () => {
    diagListeners.delete(fn)
  }
}
