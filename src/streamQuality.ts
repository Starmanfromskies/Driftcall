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

export function screenEncoding({ fps, mbps }: StreamQuality, h264: boolean): TrackPublishOptions {
  return {
    simulcast: false,
    videoCodec: h264 ? 'h264' : 'vp8',
    // Give the full-size screen more of the available video budget when a camera is also live.
    screenShareEncoding: { maxBitrate: mbps * 1_000_000, maxFramerate: fps, priority: 'high' },
    // Chromium's maintain-framerate dropped a 1080p window to 180p. Control
    // the resolution steps in Motion mode and leave rate control to WebRTC.
    degradationPreference: 'maintain-resolution',
  }
}

export function motionController() {
  let slow = 0
  let stable = 0
  let pending = false
  return async (sender: RTCRtpSender, stats: RTCOutboundRtpStreamStats, sourceFps = 0) => {
    const track = sender.track
    if (pending || !track || track.contentHint !== 'motion' || track.readyState !== 'live') return
    const params = sender.getParameters()
    const encoding = params.encodings[0]
    const height = track.getSettings().height
    const limit = encoding?.maxFramerate
    if (!height || !limit || params.encodings.length !== 1) return
    const actual = stats.framesPerSecond ?? 0
    // OpenH264 can also drop frames while reporting no limitation.
    const limited =
      stats.qualityLimitationReason === 'cpu' ||
      stats.qualityLimitationReason === 'bandwidth' ||
      (sourceFps >= limit * 0.75 && actual < sourceFps * 0.6)
    // Ignore static screens and transient dips. Require a longer recovery before scaling back up.
    slow = limited && actual > 0 && actual < limit * 0.75 ? slow + 1 : 0
    stable = !limited && actual >= limit * 0.9 ? stable + 1 : 0
    const scale = encoding.scaleResolutionDownBy ?? 1
    const maxScale = Math.max(1, height / 720)
    if (slow < 3 && stable < 8 && scale <= maxScale) return
    const next = Math.min(maxScale, slow >= 3 ? scale * 1.5 : stable >= 8 ? Math.max(1, scale / 1.5) : scale)
    if (Math.abs(next - scale) < 0.001) return
    slow = stable = 0
    encoding.scaleResolutionDownBy = next
    pending = true
    try {
      await sender.setParameters(params)
    } finally {
      pending = false
    }
  }
}
