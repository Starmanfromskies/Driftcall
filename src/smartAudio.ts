// Adaptive voice upload controller for Lucid.
//
// Monitors real-time WebRTC outbound/remote-inbound RTP stats, ICE RTT/BWE, and
// LiveKit server-side connection quality to keep outgoing speech uninterrupted
// on weak, lossy, or bufferbloated uplinks:
//   1. Perceptual Opus bitrate ladder (ceiling -> 12 kbps floor, never above channel max)
//   2. EWMA-smoothed multi-signal congestion scoring (loss, jitter, RTT, BWE, send stalls)
//   3. Delay-gradient bufferbloat detection (tracks rolling min-RTT baseline before loss starts)
//   4. Asymmetric AIMD adaptation with hysteresis deadband, hold-down cooldown & flap damping
//   5. Adaptive Opus packetization (`adaptivePtime`: 20 ms -> 40-60 ms to slash header overhead)
//   6. Voice-first QoS (`priority: 'high'`, DSCP) and competing video/screen-share yield
//   7. Conservative post-reconnect ramp-up so freshly re-established paths stabilize smoothly

export type SmartAudioHealth = 'excellent' | 'good' | 'fair' | 'poor' | 'critical'
export type LiveKitQuality = 'excellent' | 'good' | 'poor' | 'lost' | 'unknown'
export type VideoYieldLevel = 'none' | 'moderate' | 'severe'

export type SmartAudioReason =
  | 'Packet loss'
  | 'Bufferbloat'
  | 'High latency'
  | 'Jitter'
  | 'Low bandwidth'
  | 'Upload stall'
  | 'Poor connection'
  | 'Reconnecting'
  | null

export type SmartAudioSnapshot = {
  enabled: boolean
  active: boolean
  health: SmartAudioHealth
  targetKbps: number
  ceilingKbps: number
  adapted: boolean
  adaptivePtime: boolean
  videoYield: VideoYieldLevel
  dtx: boolean
  red: boolean
  packetLossPct: number
  rttMs: number | null
  minRttMs: number | null
  queuingDelayMs: number
  jitterMs: number
  availableKbps: number | null
  sendKbps: number | null
  reason: SmartAudioReason
  updatedAt: number
}

export type StatsReportLike = {
  get(id: string): Record<string, unknown> | undefined
  values(): IterableIterator<Record<string, unknown>>
}

export type RawAudioCounters = {
  timestamp: number
  packetsSent: number
  bytesSent: number
  packetsLost: number
  retransmittedPacketsSent: number
}

export type AudioUploadSample = {
  timestamp: number
  packetLossPct: number | null
  rttMs: number | null
  jitterMs: number | null
  availableKbps: number | null
  sendKbps: number | null
  speaking: boolean | null
  stalled: boolean
  counters: RawAudioCounters | null
}

const STANDARD_LADDER_KBPS = [256, 192, 128, 96, 64, 48, 32, 24, 16, 12] as const
export const MIN_VOICE_KBPS = 12
export const MAX_VOICE_KBPS = 256

const MIN_RTT_WINDOW_SAMPLES = 20
const FLAP_WINDOW_MS = 15_000
const FLAP_DECAY_MS = 30_000
const BASE_RECOVERY_TICKS = 3
const MAX_RECOVERY_TICKS = 16

function finiteNonNeg(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function finitePos(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function clampCeiling(kbps: number): number {
  if (!Number.isFinite(kbps) || kbps <= 0) return 64
  return Math.max(MIN_VOICE_KBPS, Math.min(MAX_VOICE_KBPS, Math.round(kbps)))
}

/**
 * Builds a descending perceptual Opus bitrate ladder starting at the channel's
 * configured ceiling and stepping down to the 12 kbps intelligible speech floor.
 */
export function audioBitrateLadder(ceilingKbps: number): number[] {
  const ceiling = clampCeiling(ceilingKbps)
  const steps = [ceiling]
  for (const rate of STANDARD_LADDER_KBPS) {
    if (rate < ceiling) steps.push(rate)
  }
  return steps
}

/**
 * Extracts normalized uplink audio transport metrics from WebRTC RTCStatsReports.
 */
export function extractAudioUploadSample(
  micStats: StatsReportLike | undefined,
  transportStats?: StatsReportLike | undefined,
  prev?: RawAudioCounters | null,
  now = Date.now(),
): AudioUploadSample {
  let outbound: Record<string, unknown> | undefined
  let remoteInbound: Record<string, unknown> | undefined
  let mediaSource: Record<string, unknown> | undefined

  if (micStats) {
    for (const stat of micStats.values()) {
      const kind = stat.kind ?? stat.mediaType
      if (stat.type === 'outbound-rtp' && kind === 'audio') {
        const sent = finiteNonNeg(stat.packetsSent) ?? 0
        const bestSent = finiteNonNeg(outbound?.packetsSent) ?? -1
        if (!outbound || sent >= bestSent) outbound = stat
      } else if (stat.type === 'remote-inbound-rtp' && kind === 'audio' && !remoteInbound) {
        remoteInbound = stat
      } else if (stat.type === 'media-source' && kind === 'audio' && !mediaSource) {
        mediaSource = stat
      }
    }
    if (outbound) {
      if (typeof outbound.remoteId === 'string') {
        const linked = micStats.get(outbound.remoteId)
        if (linked?.type === 'remote-inbound-rtp') remoteInbound = linked
      }
      if (typeof outbound.mediaSourceId === 'string') {
        const linked = micStats.get(outbound.mediaSourceId)
        if (linked?.type === 'media-source') mediaSource = linked
      }
    }
  }

  let pair: Record<string, unknown> | undefined
  const pairSource = transportStats ?? micStats
  if (pairSource) {
    for (const stat of pairSource.values()) {
      if (stat.type === 'transport' && typeof stat.selectedCandidatePairId === 'string') {
        const candidate = pairSource.get(stat.selectedCandidatePairId)
        if (candidate?.type === 'candidate-pair' && candidate.state === 'succeeded') {
          pair = candidate
          break
        }
      }
    }
    if (!pair) {
      for (const stat of pairSource.values()) {
        if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.nominated) {
          pair = stat
          break
        }
      }
    }
  }

  const timestamp = finitePos(outbound?.timestamp) ?? finitePos(remoteInbound?.timestamp) ?? now
  const packetsSent = finiteNonNeg(outbound?.packetsSent)
  const bytesSent = finiteNonNeg(outbound?.bytesSent)
  const packetsLost = finiteNonNeg(remoteInbound?.packetsLost) ?? 0
  const retransmittedPacketsSent = finiteNonNeg(outbound?.retransmittedPacketsSent) ?? 0

  const counters: RawAudioCounters | null =
    packetsSent !== null && bytesSent !== null
      ? { timestamp, packetsSent, bytesSent, packetsLost, retransmittedPacketsSent }
      : null

  const dtMs = prev && counters ? counters.timestamp - prev.timestamp : 0
  const sentDelta =
    prev && counters && counters.packetsSent >= prev.packetsSent
      ? counters.packetsSent - prev.packetsSent
      : null
  const bytesDelta =
    prev && counters && counters.bytesSent >= prev.bytesSent ? counters.bytesSent - prev.bytesSent : null
  const lostDelta =
    prev && counters && counters.packetsLost >= prev.packetsLost
      ? counters.packetsLost - prev.packetsLost
      : null
  const rtxDelta =
    prev && counters && counters.retransmittedPacketsSent >= prev.retransmittedPacketsSent
      ? counters.retransmittedPacketsSent - prev.retransmittedPacketsSent
      : 0

  const sendKbps = bytesDelta !== null && dtMs >= 200 ? Math.round(((bytesDelta * 8) / dtMs) * 10) / 10 : null

  const fractionLost = finiteNonNeg(remoteInbound?.fractionLost)
  // Opus DTX sends very few packets during quiet speech/pauses; a single lost packet out of <15
  // produces a noisy 10-20% fractionLost spike that is not real congestion.
  const lowVolumeDtxNoise = sentDelta !== null && sentDelta < 15 && (lostDelta === null || lostDelta <= 1)
  let packetLossPct: number | null = null
  if (lowVolumeDtxNoise) {
    packetLossPct = lostDelta === 0 ? 0 : null
  } else if (fractionLost !== null && fractionLost <= 1) {
    packetLossPct = Math.round(fractionLost * 1000) / 10
  } else if (sentDelta !== null && lostDelta !== null && sentDelta + lostDelta >= 10) {
    packetLossPct = Math.round((lostDelta / (sentDelta + lostDelta)) * 1000) / 10
  } else if (sentDelta !== null && sentDelta >= 15 && rtxDelta > 0) {
    packetLossPct = Math.min(100, Math.round((rtxDelta / sentDelta) * 1000) / 10)
  }

  const pairRttSec = finiteNonNeg(pair?.currentRoundTripTime)
  const remoteRttSec = finiteNonNeg(remoteInbound?.roundTripTime)
  const rttSec = pairRttSec ?? remoteRttSec
  const rttMs = rttSec !== null ? Math.round(rttSec * 1000) : null

  const jitterSec = finiteNonNeg(remoteInbound?.jitter)
  const jitterMs = jitterSec !== null ? Math.round(jitterSec * 1000 * 10) / 10 : null

  const availBps = finitePos(pair?.availableOutgoingBitrate)
  const availableKbps = availBps !== null ? Math.round(availBps / 1000) : null

  const audioLevel = finiteNonNeg(mediaSource?.audioLevel)
  const speaking = audioLevel !== null ? audioLevel > 0.015 : sendKbps !== null ? sendKbps > 8 : null

  // Only treat zero-packet intervals as an upload stall when the user is actively speaking;
  // Opus DTX naturally pauses packets during silence.
  const stalled =
    prev !== null &&
    counters !== null &&
    dtMs >= 1000 &&
    sentDelta === 0 &&
    audioLevel !== null &&
    audioLevel > 0.02

  return {
    timestamp,
    packetLossPct,
    rttMs,
    jitterMs,
    availableKbps,
    sendKbps,
    speaking,
    stalled,
    counters,
  }
}

export class SmartAudioController {
  private ceilingKbps: number
  private ladder: number[]
  private tierIndex = 0
  private enabled: boolean

  private ewmaLossPct = 0
  private ewmaRttMs: number | null = null
  private ewmaJitterMs = 0
  private rttWindow: number[] = []
  private lastRttMs: number | null = null
  private lastQueuingDelayMs = 0
  private risingRttStreak = 0
  private stallStreak = 0

  private fairTicks = 0
  private poorTicks = 0
  private criticalTicks = 0
  private healthyTicks = 0
  private cleanStreak = 0
  private goodTicks = 0
  private holdDownTicks = 0

  private flapPenalty = new Map<number, number>()
  private lastUpgrade: { tierIndex: number; atMs: number } | null = null
  private stableSinceMs = 0

  private livekitQuality: LiveKitQuality = 'unknown'
  private videoYield: VideoYieldLevel = 'none'
  private adaptivePtime = false
  private health: SmartAudioHealth = 'excellent'
  private reason: SmartAudioReason = null
  private availableKbps: number | null = null
  private sendKbps: number | null = null
  private prevCounters: RawAudioCounters | null = null
  private updatedAt = 0
  private lastVideoActive = false
  private stepDownCount = 0
  private recoveryCount = 0
  private triggerCounts: Record<string, number> = {}

  constructor(ceilingKbps = 64, enabled = true) {
    this.ceilingKbps = clampCeiling(ceilingKbps)
    this.ladder = audioBitrateLadder(this.ceilingKbps)
    this.enabled = enabled
  }

  get targetKbps(): number {
    return this.enabled ? this.ladder[this.tierIndex] : this.ceilingKbps
  }

  setEnabled(enabled: boolean, now = Date.now()): SmartAudioSnapshot {
    if (this.enabled === enabled) return this.snapshot(now)
    this.enabled = enabled
    if (!enabled) {
      this.tierIndex = 0
      this.adaptivePtime = false
      this.videoYield = 'none'
      this.reason = null
      this.fairTicks = 0
      this.poorTicks = 0
      this.criticalTicks = 0
      this.healthyTicks = 0
      this.cleanStreak = 0
      this.goodTicks = 0
      this.holdDownTicks = 0
    } else {
      this.stableSinceMs = now
    }
    this.updatedAt = now
    return this.snapshot(now)
  }

  setCeiling(ceilingKbps: number, now = Date.now()): SmartAudioSnapshot {
    const nextCeiling = clampCeiling(ceilingKbps)
    if (nextCeiling === this.ceilingKbps) return this.snapshot(now)
    const currentRate = this.ladder[this.tierIndex]
    const wasAtTop = this.tierIndex === 0
    this.ceilingKbps = nextCeiling
    this.ladder = audioBitrateLadder(nextCeiling)
    this.flapPenalty.clear()
    this.lastUpgrade = null
    if (wasAtTop || !this.enabled) {
      this.tierIndex = 0
    } else {
      // Preserve adapted bitrate position when server ceiling changes mid-call.
      const idx = this.ladder.findIndex((r) => r <= currentRate)
      this.tierIndex = idx >= 0 ? idx : this.ladder.length - 1
    }
    if (this.tierIndex === 0 && this.health !== 'poor' && this.health !== 'critical') {
      this.adaptivePtime = false
    }
    this.updatedAt = now
    return this.snapshot(now)
  }

  setConnectionQuality(
    quality: LiveKitQuality,
    now = Date.now(),
    videoActive = this.lastVideoActive,
  ): SmartAudioSnapshot {
    this.livekitQuality = quality
    this.lastVideoActive = videoActive
    if (!this.enabled) return this.snapshot(now)
    if (quality === 'lost') {
      this.health = 'critical'
      this.applySevereDrop('Reconnecting', now)
    } else if (quality === 'poor') {
      // LiveKit scores ConnectionQuality across all tracks, including high-bitrate screen shares.
      // When video is active, do not drop voice or choke video unless audio metrics confirm congestion.
      const audioDistressed =
        this.ewmaLossPct >= 3.5 || this.ewmaJitterMs >= 45 || this.currentQueuingDelay() >= 120
      if (!videoActive || audioDistressed) {
        if (this.health !== 'critical') this.health = 'poor'
        if (this.tierIndex === 0 || audioDistressed) {
          this.stepDown(
            audioDistressed ? 2 : 1,
            'Poor connection',
            now,
            audioDistressed ? 'moderate' : 'none',
          )
        }
      }
    }
    this.updatedAt = now
    return this.snapshot(now)
  }

  getTelemetry() {
    return {
      stepDownCount: this.stepDownCount,
      recoveryCount: this.recoveryCount,
      triggerCounts: { ...this.triggerCounts },
      livekitQuality: this.livekitQuality,
    }
  }

  /**
   * Called on ICE/room reconnect. Drops immediately to a resilient speech tier
   * with adaptive framing so the newly established transport stabilizes before ramping up.
   */
  onReconnect(now = Date.now()): SmartAudioSnapshot {
    this.prevCounters = null
    this.rttWindow = []
    this.ewmaRttMs = null
    this.lastRttMs = null
    this.lastQueuingDelayMs = 0
    this.risingRttStreak = 0
    this.stallStreak = 0
    if (!this.enabled) return this.snapshot(now)

    const safeIdx = this.findTierAtMost(24)
    if (safeIdx > this.tierIndex) this.recordPotentialFlap(this.tierIndex, now)
    this.tierIndex = Math.max(this.tierIndex, safeIdx)
    this.adaptivePtime = this.tierIndex > 0 || this.ceilingKbps <= 32
    this.videoYield = 'moderate'
    this.health = 'poor'
    this.reason = 'Reconnecting'
    this.healthyTicks = 0
    this.cleanStreak = 0
    this.goodTicks = 0
    this.fairTicks = 0
    this.poorTicks = 0
    this.criticalTicks = 0
    this.holdDownTicks = 6
    this.updatedAt = now
    return this.snapshot(now)
  }

  reset(now = Date.now()): SmartAudioSnapshot {
    this.tierIndex = 0
    this.ewmaLossPct = 0
    this.ewmaRttMs = null
    this.ewmaJitterMs = 0
    this.rttWindow = []
    this.lastRttMs = null
    this.lastQueuingDelayMs = 0
    this.risingRttStreak = 0
    this.stallStreak = 0
    this.fairTicks = 0
    this.poorTicks = 0
    this.criticalTicks = 0
    this.healthyTicks = 0
    this.cleanStreak = 0
    this.goodTicks = 0
    this.holdDownTicks = 0
    this.flapPenalty.clear()
    this.lastUpgrade = null
    this.stableSinceMs = now
    this.livekitQuality = 'unknown'
    this.videoYield = 'none'
    this.adaptivePtime = false
    this.health = 'excellent'
    this.reason = null
    this.availableKbps = null
    this.sendKbps = null
    this.prevCounters = null
    this.updatedAt = now
    this.lastVideoActive = false
    this.stepDownCount = 0
    this.recoveryCount = 0
    this.triggerCounts = {}
    return this.snapshot(now)
  }

  updateFromReports(
    micStats: StatsReportLike | undefined,
    transportStats?: StatsReportLike | undefined,
    opts?: { videoActive?: boolean; now?: number },
  ): SmartAudioSnapshot {
    const now = opts?.now ?? Date.now()
    const sample = extractAudioUploadSample(micStats, transportStats, this.prevCounters, now)
    if (sample.counters) this.prevCounters = sample.counters
    return this.ingest(sample, opts)
  }

  ingest(sample: AudioUploadSample, opts?: { videoActive?: boolean; now?: number }): SmartAudioSnapshot {
    const now = opts?.now ?? sample.timestamp ?? Date.now()
    const videoActive = !!opts?.videoActive
    this.lastVideoActive = videoActive
    this.updatedAt = now

    if (sample.availableKbps !== null) this.availableKbps = sample.availableKbps
    if (sample.sendKbps !== null) this.sendKbps = sample.sendKbps

    // Update asymmetric EWMA for loss (responsive without reacting to single-packet glitches)
    if (sample.packetLossPct !== null) {
      const alpha = sample.packetLossPct > this.ewmaLossPct ? 0.38 : 0.28
      this.ewmaLossPct = this.ewmaLossPct * (1 - alpha) + sample.packetLossPct * alpha
    } else {
      // Gently decay stale loss toward 0 if no loss report arrives during clean silence
      this.ewmaLossPct *= 0.82
    }

    // Update RTT baseline window, EWMA, and delay-gradient slope (bufferbloat detector)
    if (sample.rttMs !== null) {
      if (this.ewmaRttMs === null) {
        this.ewmaRttMs = sample.rttMs
      } else {
        // Track rapid RTT drops (queue drain or route improvement, e.g. 590 ms -> 116 ms)
        // faster so a lagging EWMA never creates phantom bufferbloat after the link clears.
        const alpha = sample.rttMs > this.ewmaRttMs ? 0.35 : this.ewmaRttMs - sample.rttMs >= 80 ? 0.45 : 0.22
        this.ewmaRttMs = this.ewmaRttMs * (1 - alpha) + sample.rttMs * alpha
      }
      this.rttWindow.push(sample.rttMs)
      if (this.rttWindow.length > MIN_RTT_WINDOW_SAMPLES) this.rttWindow.shift()

      if (this.lastRttMs !== null && sample.rttMs - this.lastRttMs >= 25) {
        this.risingRttStreak += 1
      } else if (this.lastRttMs !== null && sample.rttMs <= this.lastRttMs + 10) {
        this.risingRttStreak = 0
      }
      this.lastRttMs = sample.rttMs
    }

    // Update jitter EWMA
    if (sample.jitterMs !== null) {
      const alpha = sample.jitterMs > this.ewmaJitterMs ? 0.32 : 0.25
      this.ewmaJitterMs = this.ewmaJitterMs * (1 - alpha) + sample.jitterMs * alpha
    } else {
      this.ewmaJitterMs *= 0.88
    }

    this.stallStreak = sample.stalled ? this.stallStreak + 1 : 0

    const minRttMs = this.currentMinRtt()
    const rawQueueMs =
      this.ewmaRttMs !== null && minRttMs !== null ? Math.max(0, Math.round(this.ewmaRttMs - minRttMs)) : 0
    const sampleQueueMs =
      sample.rttMs !== null && minRttMs !== null ? Math.max(0, Math.round(sample.rttMs - minRttMs)) : null
    // When measured RTT drops back to baseline (e.g. route improves 590 ms -> 116 ms or queue drains),
    // do not report phantom bufferbloat from a lagging EWMA.
    const queuingDelayMs =
      sampleQueueMs !== null && sampleQueueMs <= 30 && this.risingRttStreak === 0
        ? Math.min(rawQueueMs, sampleQueueMs)
        : rawQueueMs
    this.lastQueuingDelayMs = queuingDelayMs
    const instantLoss = sample.packetLossPct ?? 0

    // Evaluate multi-signal severity (0 = healthy/deadband, 1 = fair/warn, 2 = poor, 3 = critical).
    // Constant baseline RTT (e.g. 200-700 ms on international/relay routes) is physical distance,
    // not upload congestion — only queuing spikes above baseline, loss, jitter, stalls or severe
    // bandwidth starvation trigger bitrate reduction.
    let severity: 0 | 1 | 2 | 3 = 0
    let trigger: SmartAudioReason = null

    const audioCongested = queuingDelayMs >= 100 || this.ewmaLossPct >= 3.0 || this.ewmaJitterMs >= 40
    const audioDistressed = this.ewmaLossPct >= 2.0 || queuingDelayMs >= 220 || this.ewmaJitterMs >= 50

    const bandwidthStarvedCritical =
      sample.availableKbps !== null &&
      ((videoActive &&
        sample.availableKbps < 90 &&
        audioDistressed &&
        !(this.ewmaLossPct < 1.0 && this.livekitQuality === 'excellent')) ||
        (sample.availableKbps < 24 && audioDistressed))

    const bandwidthStarvedPoor =
      sample.availableKbps !== null &&
      sample.availableKbps < this.targetKbps * 0.85 &&
      (videoActive ? audioDistressed : audioCongested)

    if (this.livekitQuality === 'lost') {
      severity = 3
      trigger = 'Reconnecting'
    } else if (this.stallStreak >= 2) {
      severity = 3
      trigger = 'Upload stall'
    } else if (this.ewmaLossPct >= 15 || (instantLoss >= 20 && this.ewmaLossPct >= 10)) {
      severity = 3
      trigger = 'Packet loss'
    } else if (queuingDelayMs >= 400) {
      severity = 3
      trigger = 'Bufferbloat'
    } else if (this.ewmaRttMs !== null && this.ewmaRttMs >= 1800) {
      severity = 3
      trigger = 'High latency'
    } else if (this.ewmaJitterMs >= 140) {
      severity = 3
      trigger = 'Jitter'
    } else if (bandwidthStarvedCritical) {
      severity = 3
      trigger = 'Low bandwidth'
    } else if (this.ewmaLossPct >= 7.5 || (instantLoss >= 10 && this.ewmaLossPct >= 5)) {
      severity = 2
      trigger = 'Packet loss'
    } else if (queuingDelayMs >= 240) {
      severity = 2
      trigger = 'Bufferbloat'
    } else if (this.ewmaRttMs !== null && this.ewmaRttMs >= 1400) {
      severity = 2
      trigger = 'High latency'
    } else if (this.ewmaJitterMs >= 80) {
      severity = 2
      trigger = 'Jitter'
    } else if (bandwidthStarvedPoor) {
      severity = 2
      trigger = 'Low bandwidth'
    } else if (this.livekitQuality === 'poor' && audioCongested) {
      severity = 2
      trigger = 'Poor connection'
    } else if (this.ewmaLossPct >= 3.5 || (instantLoss >= 5 && this.ewmaLossPct >= 2.5)) {
      severity = 1
      trigger = 'Packet loss'
    } else if (queuingDelayMs >= 135 || (queuingDelayMs >= 105 && this.risingRttStreak >= 3)) {
      severity = 1
      trigger = 'Bufferbloat'
    } else if (
      this.ewmaRttMs !== null &&
      this.ewmaRttMs >= 1050 &&
      (queuingDelayMs >= 60 || this.ewmaJitterMs >= 25)
    ) {
      severity = 1
      trigger = 'High latency'
    } else if (this.ewmaJitterMs >= 45) {
      severity = 1
      trigger = 'Jitter'
    } else if (this.livekitQuality === 'poor' && !videoActive && this.tierIndex === 0) {
      severity = 1
      trigger = 'Poor connection'
    }

    const strictlyClean =
      severity === 0 &&
      instantLoss < 2.5 &&
      this.ewmaLossPct < 2.2 &&
      queuingDelayMs < 80 &&
      this.ewmaJitterMs < 35 &&
      this.livekitQuality !== 'lost' &&
      (this.livekitQuality !== 'poor' || (videoActive && !audioCongested))

    const completelyClean =
      strictlyClean && this.ewmaLossPct < 0.8 && queuingDelayMs < 50 && this.ewmaJitterMs < 25

    // When video traffic spikes queuing delay while voice packets still arrive with <1% loss,
    // step voice down gracefully instead of slamming straight to 12 kbps telephone mode.
    const videoOnlyQueuePressure =
      videoActive &&
      this.ewmaLossPct < 1.0 &&
      instantLoss < 2.0 &&
      this.ewmaJitterMs < 50 &&
      this.livekitQuality !== 'lost' &&
      this.stallStreak < 2

    if (severity === 3) this.health = 'critical'
    else if (severity === 2) this.health = 'poor'
    else if (severity === 1) this.health = 'fair'
    else if (strictlyClean && this.ewmaLossPct < 0.8 && queuingDelayMs < 35 && this.ewmaJitterMs < 18) {
      this.health = 'excellent'
    } else {
      this.health = 'good'
    }

    if (!this.enabled) {
      this.reason = null
      return this.snapshot(now)
    }

    if (severity === 3) {
      this.criticalTicks += 1
      this.poorTicks = 0
      this.fairTicks = 0
      this.healthyTicks = 0
      this.cleanStreak = 0
      this.goodTicks = 0
      const immediate =
        this.livekitQuality === 'lost' ||
        this.stallStreak >= 2 ||
        this.ewmaLossPct >= 15 ||
        this.criticalTicks >= 2
      if (immediate) {
        if (videoOnlyQueuePressure) {
          this.stepDown(2, trigger ?? 'Bufferbloat', now, 'moderate', true)
          this.criticalTicks = 0
        } else {
          this.applySevereDrop(trigger ?? 'Packet loss', now)
        }
      } else {
        this.reason = trigger
      }
    } else if (severity === 2) {
      const escalated = this.fairTicks > 0
      this.criticalTicks = 0
      this.poorTicks += 1
      this.fairTicks = 0
      this.healthyTicks = 0
      this.cleanStreak = 0
      this.goodTicks = 0
      if (this.poorTicks >= 2 || escalated) {
        // Yield competing video only when actual voice audio upload is distressed.
        const yieldQueueThreshold = videoOnlyQueuePressure ? 260 : 200
        const shouldYield =
          this.ewmaLossPct >= 6 ||
          queuingDelayMs >= yieldQueueThreshold ||
          this.ewmaJitterMs >= 75 ||
          bandwidthStarvedPoor
        this.stepDown(
          2,
          trigger ?? 'Poor connection',
          now,
          shouldYield ? 'moderate' : 'none',
          videoOnlyQueuePressure,
        )
        this.poorTicks = 0
      } else {
        this.reason = trigger
      }
    } else if (severity === 1) {
      this.criticalTicks = 0
      this.poorTicks = 0
      this.fairTicks += 1
      this.healthyTicks = 0
      this.cleanStreak = 0
      this.goodTicks = 0
      if (this.fairTicks >= 3) {
        this.stepDown(1, trigger ?? 'Bufferbloat', now, 'none')
        this.fairTicks = 0
      } else if (this.tierIndex === 0) {
        this.reason = trigger
      }
    } else if (strictlyClean) {
      this.criticalTicks = 0
      this.poorTicks = 0
      this.fairTicks = 0
      this.cleanStreak += 1
      this.goodTicks += 1
      if (this.stableSinceMs === 0) this.stableSinceMs = now

      // Release competing video yield promptly (within 2 clean ticks) so screen share recovers immediately
      // once voice upload stabilizes, without waiting behind hold-down or multi-tier bitrate recovery.
      if (this.videoYield === 'severe' && this.cleanStreak >= 1) {
        this.videoYield = 'moderate'
      } else if (this.videoYield === 'moderate' && this.cleanStreak >= 2) {
        this.videoYield = 'none'
      }

      // Clear stale trigger reason once the link is healthy/clean for 2 ticks.
      if (this.cleanStreak >= 2) {
        this.reason = null
      }

      // Decay flap memory after sustained stability
      if (now - this.stableSinceMs >= FLAP_DECAY_MS) {
        for (const [tier, penalty] of this.flapPenalty) {
          if (penalty <= 1) this.flapPenalty.delete(tier)
          else this.flapPenalty.set(tier, penalty - 1)
        }
        this.stableSinceMs = now
      }

      if (this.holdDownTicks > 0) {
        this.holdDownTicks -= 1
      } else {
        this.healthyTicks += 1

        if (this.tierIndex > 0) {
          const nextTier = this.tierIndex - 1
          const penalty = this.flapPenalty.get(nextTier) ?? 0
          const baseTicks =
            completelyClean && penalty === 0 && this.targetKbps <= 24 ? 2 : BASE_RECOVERY_TICKS
          const required = Math.min(MAX_RECOVERY_TICKS, baseTicks * (1 << penalty))
          if (this.healthyTicks >= required) {
            this.tierIndex = nextTier
            this.recoveryCount += 1
            this.lastUpgrade = { tierIndex: nextTier, atMs: now }
            this.healthyTicks = 0
            this.stableSinceMs = now
            this.reason = null
            if (this.tierIndex === 0) {
              this.adaptivePtime = false
              this.videoYield = 'none'
            } else {
              this.adaptivePtime = this.targetKbps <= 32
            }
          }
        } else {
          this.adaptivePtime = false
          this.videoYield = 'none'
          this.reason = null
        }
      }
    } else {
      // Hysteresis deadband: hold current tier without flapping
      this.criticalTicks = 0
      this.poorTicks = 0
      this.fairTicks = 0
      this.cleanStreak = 0
      this.goodTicks += 1
      if (this.goodTicks >= 3 && (this.health === 'good' || this.health === 'excellent')) {
        this.reason = null
      }
      this.healthyTicks = Math.max(0, this.healthyTicks - 1)
    }

    return this.snapshot(now)
  }

  private currentMinRtt(): number | null {
    const len = this.rttWindow.length
    if (!len) return null
    if (len < 5) return Math.min(...this.rttWindow)
    // Use the 15th percentile instead of absolute min so a single lucky fast packet
    // never produces phantom bufferbloat queuing delay for the whole window.
    const sorted = [...this.rttWindow].sort((a, b) => a - b)
    return sorted[Math.floor(len * 0.15)]
  }

  private currentQueuingDelay(): number {
    return this.lastQueuingDelayMs
  }

  private findTierAtMost(kbps: number): number {
    const idx = this.ladder.findIndex((rate) => rate <= kbps)
    return idx >= 0 ? idx : this.ladder.length - 1
  }

  private recordPotentialFlap(leavingTier: number, now: number) {
    if (
      this.lastUpgrade &&
      this.lastUpgrade.tierIndex === leavingTier &&
      now - this.lastUpgrade.atMs <= FLAP_WINDOW_MS
    ) {
      const nextPenalty = Math.min(4, (this.flapPenalty.get(leavingTier) ?? 0) + 1)
      this.flapPenalty.set(leavingTier, nextPenalty)
    }
    this.lastUpgrade = null
    this.stableSinceMs = 0
  }

  private stepDown(
    steps: number,
    reason: SmartAudioReason,
    now: number,
    yieldLevel: VideoYieldLevel,
    gentle = false,
  ) {
    const prevTier = this.tierIndex
    let nextTier = Math.min(this.ladder.length - 1, this.tierIndex + steps)
    if (gentle) {
      // Cap graceful video-queue drops at >= 32 kbps (or current tier if already lower) so zero-loss
      // audio never slams straight to 12 kbps telephone mode on a video burst.
      const floorIdx = this.findTierAtMost(32)
      nextTier = Math.min(nextTier, Math.max(prevTier, floorIdx))
    } else if (steps >= 2 && this.ladder[nextTier] > 32) {
      // On poor connections, jump at least to <= 32 kbps if still above 48 kbps
      nextTier = Math.max(nextTier, this.findTierAtMost(32))
    }
    if (nextTier > prevTier) {
      this.recordPotentialFlap(prevTier, now)
      this.stepDownCount += 1
      if (reason) this.triggerCounts[reason] = (this.triggerCounts[reason] ?? 0) + 1
    }
    this.tierIndex = nextTier
    this.reason = reason
    this.adaptivePtime = this.tierIndex > 0 && (this.targetKbps <= 32 || (!gentle && steps >= 2))
    if (yieldLevel === 'severe' || (yieldLevel === 'moderate' && this.videoYield === 'none')) {
      this.videoYield = yieldLevel
    }
    const zeroLoss = this.ewmaLossPct < 0.8
    const hold = zeroLoss ? (steps >= 2 ? 3 : 2) : steps >= 2 ? 4 : 3
    this.holdDownTicks = Math.max(this.holdDownTicks, hold)
  }

  private applySevereDrop(reason: SmartAudioReason, now: number) {
    const prevTier = this.tierIndex
    const resilientIdx = this.findTierAtMost(16)
    let nextTier = Math.max(this.tierIndex, resilientIdx)
    // If already at <= 16 kbps and critical persists, drop to the 12 kbps telephone floor
    if (this.tierIndex >= resilientIdx && this.criticalTicks >= 2) {
      nextTier = this.ladder.length - 1
    }
    if (nextTier > prevTier) {
      this.recordPotentialFlap(prevTier, now)
      this.stepDownCount += 1
      if (reason) this.triggerCounts[reason] = (this.triggerCounts[reason] ?? 0) + 1
    }
    this.tierIndex = nextTier
    this.reason = reason
    this.adaptivePtime = true
    this.videoYield = 'severe'
    this.holdDownTicks = this.ewmaLossPct < 0.8 && this.livekitQuality !== 'lost' ? 3 : 4
  }

  snapshot(now = this.updatedAt || Date.now()): SmartAudioSnapshot {
    const minRttMs = this.currentMinRtt()
    const rttMs = this.ewmaRttMs !== null ? Math.round(this.ewmaRttMs) : null
    const queuingDelayMs = this.lastQueuingDelayMs
    const targetKbps = this.targetKbps
    const adapted =
      this.enabled && (targetKbps < this.ceilingKbps || this.adaptivePtime || this.videoYield !== 'none')
    return {
      enabled: this.enabled,
      active: true,
      health: this.health,
      targetKbps,
      ceilingKbps: this.ceilingKbps,
      adapted,
      adaptivePtime: this.enabled && this.adaptivePtime,
      videoYield: this.enabled ? this.videoYield : 'none',
      dtx: true,
      red: true,
      packetLossPct: Math.round(this.ewmaLossPct * 10) / 10,
      rttMs,
      minRttMs,
      queuingDelayMs,
      jitterMs: Math.round(this.ewmaJitterMs * 10) / 10,
      availableKbps: this.availableKbps,
      sendKbps: this.sendKbps,
      reason: adapted ? this.reason : null,
      updatedAt: now,
    }
  }
}

type SavedVideoEncoding = {
  maxBitrate?: number
  priority?: RTCPriorityType
  networkPriority?: RTCPriorityType
}

type SavedVideoSender = {
  encodings: SavedVideoEncoding[]
  degradationPreference?: RTCDegradationPreference
}

/**
 * Voice-first QoS guard: when uplink quality degrades to poor or critical,
 * temporarily lowers priority and caps bitrate of local camera/screen-share
 * senders so microphone packets stay ahead of heavy video traffic.
 */
export class VideoYieldController {
  private saved = new WeakMap<RTCRtpSender, SavedVideoSender>()
  private activeSenders = new Set<RTCRtpSender>()
  private lastLevel: VideoYieldLevel = 'none'

  async apply(senders: RTCRtpSender[], level: VideoYieldLevel): Promise<void> {
    if (level === 'none') {
      await this.restoreAll()
      return
    }
    const liveSenders = senders.filter((s) => s.track && s.track.readyState === 'live')
    // Restore senders that left the active set
    for (const prev of [...this.activeSenders]) {
      if (!liveSenders.includes(prev)) {
        await this.restoreSender(prev)
        this.activeSenders.delete(prev)
      }
    }
    if (!liveSenders.length) {
      this.lastLevel = level
      return
    }
    for (const sender of liveSenders) {
      if (this.lastLevel === level && this.activeSenders.has(sender)) continue
      const params = sender.getParameters()
      if (!params.encodings.length) continue
      if (!this.saved.has(sender)) {
        this.saved.set(sender, {
          degradationPreference: params.degradationPreference,
          encodings: params.encodings.map((enc) => ({
            maxBitrate: enc.maxBitrate,
            priority: enc.priority,
            networkPriority: (enc as RTCRtpEncodingParameters & { networkPriority?: RTCPriorityType })
              .networkPriority,
          })),
        })
      }
      const originals = this.saved.get(sender)!.encodings
      const targetPriority: RTCPriorityType = level === 'severe' ? 'very-low' : 'low'
      // Allow resolution scaling while video bitrate is capped so 1080p detail streams never freeze at 1 FPS.
      params.degradationPreference = 'balanced'
      params.encodings.forEach((enc, idx) => {
        const orig = originals[idx]?.maxBitrate
        if (level === 'severe') {
          enc.maxBitrate = orig
            ? Math.min(orig, Math.max(400_000, Math.min(1_200_000, Math.round(orig * 0.4))))
            : 800_000
        } else {
          enc.maxBitrate = orig ? Math.min(orig, Math.max(500_000, Math.round(orig * 0.65))) : 1_500_000
        }
        enc.priority = targetPriority
        ;(enc as RTCRtpEncodingParameters & { networkPriority?: RTCPriorityType }).networkPriority =
          targetPriority
      })
      try {
        await sender.setParameters(params)
        this.activeSenders.add(sender)
      } catch {
        // Retry without optional networkPriority if rejected by the WebRTC implementation
        for (const enc of params.encodings) {
          delete (enc as RTCRtpEncodingParameters & { networkPriority?: RTCPriorityType }).networkPriority
        }
        try {
          await sender.setParameters(params)
          this.activeSenders.add(sender)
        } catch {
          // Renegotiation can temporarily invalidate parameters; next tick will retry.
        }
      }
    }
    this.lastLevel = level
  }

  async restoreAll(): Promise<void> {
    for (const sender of [...this.activeSenders]) {
      await this.restoreSender(sender)
      this.activeSenders.delete(sender)
    }
    this.lastLevel = 'none'
  }

  private async restoreSender(sender: RTCRtpSender): Promise<void> {
    const saved = this.saved.get(sender)
    if (!saved) return
    this.saved.delete(sender)
    if (!sender.track || sender.track.readyState !== 'live') return
    const params = sender.getParameters()
    if (!params.encodings.length) return
    if (saved.degradationPreference === undefined) delete params.degradationPreference
    else params.degradationPreference = saved.degradationPreference
    params.encodings.forEach((enc, idx) => {
      const orig = saved.encodings[idx]
      if (!orig) return
      if (orig.maxBitrate === undefined) delete enc.maxBitrate
      else enc.maxBitrate = orig.maxBitrate
      if (orig.priority === undefined) delete enc.priority
      else enc.priority = orig.priority
      const ext = enc as RTCRtpEncodingParameters & { networkPriority?: RTCPriorityType }
      if (orig.networkPriority === undefined) delete ext.networkPriority
      else ext.networkPriority = orig.networkPriority
    })
    try {
      await sender.setParameters(params)
    } catch {
      // Ignore if sender was closed or renegotiated before restore.
    }
  }
}

export function formatSmartAudioDetail(state: SmartAudioSnapshot): string {
  const parts: string[] = [
    state.adapted
      ? `Smart voice upload · ${state.targetKbps} kbps (channel ceiling ${state.ceilingKbps} kbps)`
      : `Smart voice upload · ${state.targetKbps} kbps · Optimal`,
  ]
  const metrics: string[] = []
  if (state.rttMs !== null) {
    metrics.push(
      state.queuingDelayMs >= 20
        ? `RTT ${state.rttMs} ms (+${state.queuingDelayMs} ms queue)`
        : `RTT ${state.rttMs} ms`,
    )
  }
  if (state.packetLossPct > 0) metrics.push(`Loss ${state.packetLossPct.toFixed(1)}%`)
  if (state.jitterMs > 0) metrics.push(`Jitter ${state.jitterMs.toFixed(1)} ms`)
  if (state.availableKbps !== null) metrics.push(`Uplink est. ${state.availableKbps} kbps`)
  if (metrics.length) parts.push(metrics.join(' · '))

  const protections: string[] = []
  if (state.reason) protections.push(`Trigger: ${state.reason}`)
  if (state.adaptivePtime) protections.push('Adaptive framing (ptime)')
  if (state.videoYield !== 'none') protections.push('Voice-first video yield')
  if (state.dtx && state.red) protections.push('DTX + RED/FEC active')
  if (protections.length) parts.push(protections.join(' · '))
  return parts.join('\n')
}

// Lightweight live telemetry bridge so Voice Settings can display real-time status
// while a call is active without coupling Settings.tsx to LiveKit room internals.
let liveSnapshot: SmartAudioSnapshot | null = null
const snapshotListeners = new Set<(snapshot: SmartAudioSnapshot | null) => void>()

export function publishSmartAudioState(next: SmartAudioSnapshot | null) {
  liveSnapshot = next
  for (const listener of snapshotListeners) listener(next)
}

export function getSmartAudioState(): SmartAudioSnapshot | null {
  return liveSnapshot
}

export function subscribeSmartAudioState(listener: (snapshot: SmartAudioSnapshot | null) => void) {
  snapshotListeners.add(listener)
  return () => {
    snapshotListeners.delete(listener)
  }
}
