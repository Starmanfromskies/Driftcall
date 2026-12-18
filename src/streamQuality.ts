import type { StreamQuality } from './model'
import type { TrackPublishOptions } from 'livekit-client'

export const sharpHD = { height: 1080, fps: 60, mbps: 16, priority: 'detail' } as const
export const streamPresets = {
  'Data saver': { height: 720, fps: 30, mbps: 4, priority: 'motion' },
  'Sharp HD': sharpHD,
  Smooth: { height: 1080, fps: 60, mbps: 12, priority: 'motion' },
  'High detail': { height: 1440, fps: 60, mbps: 24, priority: 'detail' },
} as const

// Only these four values belong to the server. Devices and loopback stay on the PC.
export function streamValues({ height, fps, mbps, priority }: StreamQuality): StreamQuality {
  return { height, fps, mbps, priority }
}

export function sameStream(a: StreamQuality | null, b: StreamQuality | null) {
  return (
    a === b ||
    (!!a && !!b && a.height === b.height && a.fps === b.fps && a.mbps === b.mbps && a.priority === b.priority)
  )
}

export function personalQuality(saved: Partial<StreamQuality> & { streamVersion?: number }) {
  // Older clients saved all four defaults even after a microphone-only change.
  const previous = { height: 720, fps: 60, mbps: 6, priority: 'detail' } as const
  const quality = streamValues({ ...sharpHD, ...saved })
  return !saved.streamVersion && sameStream(quality, previous) ? sharpHD : quality
}

export function screenEncoding({ fps, mbps, priority }: StreamQuality, h264: boolean): TrackPublishOptions {
  return {
    // Keep single-layer hardware H.264 active on Windows (simulcast causes Chromium to fall back to software OpenH264).
    simulcast: false,
    // Every Lucid client is Chromium/Electron with identical codec support; never spawn a second VP8 software backup encoder.
    backupCodec: false,
    videoCodec: h264 ? 'h264' : 'vp8',
    // Give the full-size screen more of the available video budget when a camera is also live.
    screenShareEncoding: { maxBitrate: mbps * 1_000_000, maxFramerate: fps, priority: 'high' },
    // Motion uses balanced so WebRTC never collapses to 1 FPS. Detail starts at maintain-resolution
    // for crisp text, while motionController dynamically switches it to balanced if FPS collapses.
    degradationPreference: priority === 'motion' ? 'balanced' : 'maintain-resolution',
  }
}

export type StreamAdaptExtras = {
  packetLossPct?: number
  pliDelta?: number
  availableKbps?: number
  voiceYielded?: boolean
}

export type StreamMetricsState = {
  pliCount?: number
  packetsLost?: number
  packetsSent?: number
}

export type ExtractedStreamMetrics = {
  outbound: RTCOutboundRtpStreamStats
  sourceFps: number
  extras: StreamAdaptExtras
  nextState: StreamMetricsState
}

/**
 * Extracts outbound video metrics (capture FPS, PLI keyframe storm count,
 * receiver packet loss, and available uplink bandwidth) from WebRTC stats reports.
 */
export function extractStreamMetrics(
  trackReport: ReadonlyMap<string, any> | undefined,
  transportReport?: ReadonlyMap<string, any> | undefined,
  prev?: StreamMetricsState,
): ExtractedStreamMetrics | null {
  if (!trackReport) return null
  let outbound: any
  let remoteInbound: any
  let availableBps: number | undefined

  const scanCandidate = (r: any) => {
    if (
      r?.type === 'candidate-pair' &&
      (r.nominated || r.state === 'succeeded') &&
      typeof r.availableOutgoingBitrate === 'number' &&
      r.availableOutgoingBitrate > 0
    ) {
      availableBps = r.availableOutgoingBitrate
    }
  }

  trackReport.forEach((r) => {
    if (!r) return
    if (r.type === 'outbound-rtp' && r.kind === 'video') {
      // Pick the active video outbound stream with the highest bytes/frame activity.
      if (!outbound || (r.bytesSent ?? 0) >= (outbound.bytesSent ?? 0)) outbound = r
    } else if (r.type === 'remote-inbound-rtp' && r.kind === 'video') {
      remoteInbound = r
    } else {
      scanCandidate(r)
    }
  })

  if (!outbound) return null

  if (outbound.remoteId) {
    const linked = trackReport.get(outbound.remoteId)
    if (linked?.type === 'remote-inbound-rtp') remoteInbound = linked
  }

  if (availableBps === undefined && transportReport) {
    transportReport.forEach((r) => {
      if (!r) return
      if (
        !remoteInbound &&
        r.type === 'remote-inbound-rtp' &&
        r.kind === 'video' &&
        r.ssrc === outbound.ssrc
      ) {
        remoteInbound = r
      }
      scanCandidate(r)
    })
  }

  const mediaSource = outbound.mediaSourceId ? trackReport.get(outbound.mediaSourceId) : undefined
  const sourceFps = typeof mediaSource?.framesPerSecond === 'number' ? mediaSource.framesPerSecond : 0

  const pliCount = typeof outbound.pliCount === 'number' ? outbound.pliCount : undefined
  const pliDelta =
    pliCount !== undefined && prev?.pliCount !== undefined && pliCount >= prev.pliCount
      ? pliCount - prev.pliCount
      : 0

  const packetsSent = typeof outbound.packetsSent === 'number' ? outbound.packetsSent : undefined
  const packetsLost = typeof remoteInbound?.packetsLost === 'number' ? remoteInbound.packetsLost : undefined

  let packetLossPct: number | undefined
  if (typeof remoteInbound?.fractionLost === 'number' && remoteInbound.fractionLost >= 0) {
    packetLossPct = remoteInbound.fractionLost * 100
  } else if (
    packetsLost !== undefined &&
    packetsSent !== undefined &&
    prev?.packetsLost !== undefined &&
    prev?.packetsSent !== undefined
  ) {
    const lostDelta = Math.max(0, packetsLost - prev.packetsLost)
    const sentDelta = Math.max(0, packetsSent - prev.packetsSent)
    const total = lostDelta + sentDelta
    if (total > 0) packetLossPct = (lostDelta / total) * 100
  }

  const extras: StreamAdaptExtras = {
    pliDelta,
    ...(packetLossPct !== undefined ? { packetLossPct } : {}),
    ...(availableBps !== undefined ? { availableKbps: Math.round(availableBps / 1000) } : {}),
  }

  return {
    outbound: outbound as RTCOutboundRtpStreamStats,
    sourceFps,
    extras,
    nextState: { pliCount, packetsLost, packetsSent },
  }
}

const BITRATE_FACTORS = [1, 0.65, 0.4, 0.25] as const
const MIN_VIDEO_BITRATE = 800_000

/**
 * Adaptive screen-share controller protecting both Motion and Detail streams
 * against 1 FPS slideshows, 0 FPS encoder stalls, CPU/GPU overload, bandwidth
 * drops and PLI keyframe storms — then smoothly restoring full quality on recovery.
 */
export function motionController() {
  let slow = 0
  let stable = 0
  let pending = false
  let ceilingBitrate: number | undefined
  let bitrateStep = 0
  let detailFallback = false

  return async (
    sender: RTCRtpSender,
    stats: RTCOutboundRtpStreamStats,
    sourceFps = 0,
    extras?: StreamAdaptExtras,
  ) => {
    const track = sender.track
    if (pending || !track || track.readyState !== 'live') return
    const isMotion = track.contentHint === 'motion'
    const isDetail = track.contentHint === 'detail'
    if (!isMotion && !isDetail) return

    const params = sender.getParameters()
    const encoding = params.encodings[0]
    const height = track.getSettings().height
    const limit = encoding?.maxFramerate
    if (!height || !limit || params.encodings.length !== 1) return

    if (ceilingBitrate === undefined && encoding.maxBitrate && !extras?.voiceYielded) {
      ceilingBitrate = encoding.maxBitrate
    }

    const actual = stats.framesPerSecond ?? 0
    const pliStorm = (extras?.pliDelta ?? 0) >= 4
    const highLoss = (extras?.packetLossPct ?? 0) >= 5
    // A static desktop legitimately produces 1-7 FPS from the OS capturer; never mistake that for encoder lag.
    const staticOk = sourceFps > 0 && sourceFps < 8 && actual >= sourceFps * 0.8 && !pliStorm && !highLoss
    const encoderBehindSource =
      sourceFps > 0 ? sourceFps >= 8 && actual < sourceFps * 0.75 : actual < limit * 0.75
    const bweConstrained =
      extras?.availableKbps !== undefined &&
      extras.availableKbps > 0 &&
      encoding.maxBitrate !== undefined &&
      encoding.maxBitrate > extras.availableKbps * 1350 &&
      encoderBehindSource
    const reasonLimited =
      stats.qualityLimitationReason === 'cpu' || stats.qualityLimitationReason === 'bandwidth'
    // OpenH264 and hardware encoders can also drop frames while reporting no limitation,
    // including when capturing 24-30 FPS games/videos inside a 60 FPS stream.
    const fpsLag =
      (sourceFps >= limit * 0.75 && actual < sourceFps * 0.6) ||
      (sourceFps >= 12 && actual < sourceFps * 0.55)
    const limited = !staticOk && (reasonLimited || fpsLag || pliStorm || highLoss || bweConstrained)

    const severeCollapse =
      !staticOk &&
      ((actual <= 10 && (sourceFps >= 5 || reasonLimited || pliStorm || highLoss)) ||
        (actual === 0 && (sourceFps >= 5 || reasonLimited || pliStorm)))

    const scale = encoding.scaleResolutionDownBy ?? 1

    if (isMotion) {
      // Motion prioritizes smoothness: step down on sustained drops (including 0 FPS freezes).
      // Normal pressure stops at 720p; severe collapse or heavy loss can step down to 540p so it never hits 1 FPS.
      const lagging = limited && ((actual > 0 && actual < limit * 0.75) || severeCollapse)
      const motionHealthy =
        !limited &&
        (actual >= limit * 0.9 || (sourceFps > 0 && sourceFps < limit && actual >= sourceFps * 0.9))
      slow = lagging ? slow + 1 : 0
      stable = motionHealthy ? stable + 1 : 0

      const normalMaxScale = Math.max(1, height / 720)
      const severeMaxScale = Math.max(normalMaxScale, height / 540)
      const maxScale = severeCollapse || pliStorm || highLoss ? severeMaxScale : normalMaxScale
      const triggerTicks = pliStorm || (severeCollapse && actual <= 3) ? 2 : 3

      const needStepDown = slow >= triggerTicks
      const needStepUp = stable >= 8 && (scale > 1 || bitrateStep > 0)
      const needClampScale = scale > maxScale

      if (!needStepDown && !needStepUp && !needClampScale) return

      let nextScale = scale
      let nextBitrateStep = bitrateStep
      if (needStepDown) {
        nextScale = Math.min(maxScale, scale * 1.5)
        if (
          (pliStorm || highLoss || bweConstrained || stats.qualityLimitationReason === 'bandwidth') &&
          !extras?.voiceYielded
        ) {
          nextBitrateStep = Math.min(BITRATE_FACTORS.length - 1, bitrateStep + 1)
        }
      } else if (needStepUp) {
        nextScale = Math.max(1, scale / 1.5)
        if (!extras?.voiceYielded && bitrateStep > 0) {
          nextBitrateStep = bitrateStep - 1
        }
      } else if (needClampScale) {
        nextScale = maxScale
      }

      const scaleChanged = Math.abs(nextScale - scale) >= 0.001
      const bitrateChanged =
        nextBitrateStep !== bitrateStep && ceilingBitrate !== undefined && !extras?.voiceYielded
      if (!scaleChanged && !bitrateChanged) return

      slow = stable = 0
      encoding.scaleResolutionDownBy = nextScale
      if (bitrateChanged && ceilingBitrate !== undefined) {
        bitrateStep = nextBitrateStep
        const stepped = Math.round(ceilingBitrate * BITRATE_FACTORS[bitrateStep])
        const bweCap =
          needStepDown && bweConstrained && extras?.availableKbps
            ? Math.round(extras.availableKbps * 900)
            : stepped
        encoding.maxBitrate = Math.max(MIN_VIDEO_BITRATE, Math.min(ceilingBitrate, stepped, bweCap))
      }
      pending = true
      try {
        await sender.setParameters(params)
      } finally {
        pending = false
      }
      return
    }

    // Detail mode (e.g. Sharp HD 1080p60): preserve crisp native resolution under normal conditions,
    // but engage anti-1-FPS protection whenever bandwidth/CPU/PLI storms crush FPS below 15 FPS.
    const detailCollapsed =
      limited &&
      (actual < 15 || pliStorm || highLoss) &&
      (actual > 0 || sourceFps >= 5 || reasonLimited || pliStorm)
    const detailHealthy =
      !limited && (actual >= Math.min(limit, 30) * 0.85 || (sourceFps > 0 && actual >= sourceFps * 0.85))
    slow = detailCollapsed ? slow + 1 : 0
    stable = detailHealthy ? stable + 1 : 0

    const detailMaxScale = Math.max(1, height / (actual <= 6 || pliStorm ? 540 : 720))
    const needProtect = slow >= (actual <= 4 || pliStorm ? 2 : 3)
    const needRecover = stable >= 8 && (scale > 1 || bitrateStep > 0 || detailFallback)
    const needClampScale = scale > detailMaxScale

    if (!needProtect && !needRecover && !needClampScale) return

    let nextScale = scale
    let nextBitrateStep = bitrateStep
    let nextDeg = params.degradationPreference

    if (needProtect) {
      nextScale = Math.min(detailMaxScale, scale * 1.5)
      detailFallback = true
      nextDeg = 'balanced'
      if (!extras?.voiceYielded && ceilingBitrate !== undefined) {
        nextBitrateStep = Math.min(BITRATE_FACTORS.length - 1, bitrateStep + 1)
      }
    } else if (needRecover) {
      nextScale = Math.max(1, scale / 1.5)
      if (!extras?.voiceYielded && bitrateStep > 0) {
        nextBitrateStep = bitrateStep - 1
      }
      if (nextScale <= 1.001 && nextBitrateStep === 0 && !extras?.voiceYielded) {
        nextScale = 1
        detailFallback = false
        nextDeg = 'maintain-resolution'
      }
    } else if (needClampScale) {
      nextScale = detailMaxScale
    }

    const scaleChanged = Math.abs(nextScale - scale) >= 0.001
    const bitrateChanged =
      nextBitrateStep !== bitrateStep && ceilingBitrate !== undefined && !extras?.voiceYielded
    const degChanged = nextDeg !== params.degradationPreference
    if (!scaleChanged && !bitrateChanged && !degChanged) return

    slow = stable = 0
    encoding.scaleResolutionDownBy = nextScale
    if (nextDeg) params.degradationPreference = nextDeg
    if (bitrateChanged && ceilingBitrate !== undefined) {
      bitrateStep = nextBitrateStep
      const stepped = Math.round(ceilingBitrate * BITRATE_FACTORS[bitrateStep])
      const bweCap =
        needProtect && bweConstrained && extras?.availableKbps
          ? Math.round(extras.availableKbps * 900)
          : stepped
      encoding.maxBitrate = Math.max(MIN_VIDEO_BITRATE, Math.min(ceilingBitrate, stepped, bweCap))
    }
    pending = true
    try {
      await sender.setParameters(params)
    } finally {
      pending = false
    }
  }
}
