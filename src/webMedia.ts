// Pure platform, background continuity, PiP, fullscreen, MediaSession and wake-lock helpers.
// Keep this module free of React or extensionless runtime imports so Node tests can import it directly.

export type WebPlatformEnv = {
  platform?: string
  userAgent?: string
  maxTouchPoints?: number
  viewportWidth?: number
  hasGetDisplayMedia?: boolean
}

export type MinimalRoomOptions = {
  adaptiveStream: false
  dynacast: false
  disconnectOnPageLeave?: false
  webAudioMix: { audioContext: AudioContext } | false
}

export type WebKitVideoElement = HTMLVideoElement & {
  autoPictureInPicture?: boolean
  webkitPresentationMode?: string
  webkitSupportsPresentationMode?: (mode: string) => boolean
  webkitSetPresentationMode?: (mode: string) => void
  webkitEnterFullscreen?: () => void
  webkitRequestFullscreen?: () => Promise<void> | void
}

export type WebKitContainerElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void
}

export function currentWebEnv(): WebPlatformEnv {
  const platform =
    typeof window !== 'undefined' ? (window as { drift?: { platform?: string } }).drift?.platform : undefined
  const nav = typeof navigator !== 'undefined' ? navigator : undefined
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : undefined
  const hasGetDisplayMedia =
    typeof nav?.mediaDevices?.getDisplayMedia === 'function' ? true : nav ? false : undefined
  return {
    platform,
    userAgent: nav?.userAgent ?? '',
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    viewportWidth,
    hasGetDisplayMedia,
  }
}

export function isIosEnv(env: WebPlatformEnv): boolean {
  const ua = env.userAgent || ''
  const maxTouchPoints = Number(env.maxTouchPoints ?? 0)
  return /iPhone|iPod|iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)
}

export function isMobileWebEnv(env: WebPlatformEnv): boolean {
  if (env.platform !== 'web') return false
  if (isIosEnv(env)) return true
  if (/Android|Mobile/i.test(env.userAgent || '')) return true
  return typeof env.viewportWidth === 'number' && env.viewportWidth <= 760
}

export function roomOptionsForPlatform(env: WebPlatformEnv, audioContext?: AudioContext): MinimalRoomOptions {
  if (env.platform !== 'web') {
    return {
      adaptiveStream: false,
      dynacast: false,
      webAudioMix: audioContext ? { audioContext } : false,
    }
  }
  if (isMobileWebEnv(env) || isIosEnv(env)) {
    // WebKit suspends AudioContext in background / lock screen, silencing remote audio.
    // Using webAudioMix: false routes tracks through direct native <audio playsInline autoPlay>.
    return {
      adaptiveStream: false,
      dynacast: false,
      disconnectOnPageLeave: false,
      webAudioMix: false,
    }
  }
  return {
    adaptiveStream: false,
    dynacast: false,
    disconnectOnPageLeave: false,
    webAudioMix: audioContext ? { audioContext } : false,
  }
}

export function defaultNoiseModeForPlatform(env: WebPlatformEnv): 'system' | 'rnnoise' {
  if (env.platform === 'web' && (isMobileWebEnv(env) || isIosEnv(env))) return 'system'
  return 'rnnoise'
}

export function supportsScreenShare(env: WebPlatformEnv): boolean {
  if (env.platform !== 'web') return true
  // iOS shows its own broadcast sheet for the capture. Keep the button there even when
  // detection fails; a refused capture reports its error after the tap.
  if (isIosEnv(env)) return true
  if (typeof env.hasGetDisplayMedia === 'boolean') return env.hasGetDisplayMedia
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function'
}

export function shouldAutoReconnectOnForeground({
  platform,
  disconnected,
  rejoining,
  userLeft,
}: {
  platform?: string
  disconnected: boolean
  rejoining: boolean
  userLeft: boolean
}): boolean {
  return platform === 'web' && disconnected && !rejoining && !userLeft
}

export function canUseVideoPiP(video: WebKitVideoElement | null | undefined): boolean {
  if (!video) return false
  const standard =
    typeof document !== 'undefined' &&
    Boolean(document.pictureInPictureEnabled) &&
    typeof video.requestPictureInPicture === 'function' &&
    !video.disablePictureInPicture
  if (standard) return true
  try {
    return (
      typeof video.webkitSupportsPresentationMode === 'function' &&
      video.webkitSupportsPresentationMode('picture-in-picture')
    )
  } catch {
    return false
  }
}

export function isVideoInPiP(video: WebKitVideoElement | null | undefined): boolean {
  if (!video) return false
  if (typeof document !== 'undefined' && document.pictureInPictureElement === video) return true
  try {
    return video.webkitPresentationMode === 'picture-in-picture'
  } catch {
    return false
  }
}

export async function toggleVideoPiP(video: WebKitVideoElement | null | undefined): Promise<boolean> {
  if (!video) return false
  try {
    if (typeof document !== 'undefined' && document.pictureInPictureElement === video) {
      await document.exitPictureInPicture?.()
      return false
    }
    if (
      typeof document !== 'undefined' &&
      document.pictureInPictureEnabled &&
      typeof video.requestPictureInPicture === 'function' &&
      !video.disablePictureInPicture
    ) {
      await video.requestPictureInPicture()
      return true
    }
  } catch {}
  try {
    if (
      typeof video.webkitSupportsPresentationMode === 'function' &&
      video.webkitSupportsPresentationMode('picture-in-picture') &&
      typeof video.webkitSetPresentationMode === 'function'
    ) {
      const next = video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture'
      video.webkitSetPresentationMode(next)
      return next === 'picture-in-picture'
    }
  } catch {}
  return false
}

export async function enterVideoFullscreen(
  container: WebKitContainerElement | null | undefined,
  video?: WebKitVideoElement | null | undefined,
): Promise<boolean> {
  if (typeof document !== 'undefined' && document.fullscreenElement) {
    try {
      await document.exitFullscreen()
      return false
    } catch {}
  }
  if (container) {
    if (typeof container.requestFullscreen === 'function') {
      try {
        await container.requestFullscreen()
        return true
      } catch {}
    }
    if (typeof container.webkitRequestFullscreen === 'function') {
      try {
        await container.webkitRequestFullscreen()
        return true
      } catch {}
    }
  }
  if (video && typeof video.webkitEnterFullscreen === 'function') {
    try {
      video.webkitEnterFullscreen()
      return true
    } catch {}
  }
  return false
}

export type CallMediaSessionOptions = {
  channelName: string
  sharing?: boolean
  muted?: boolean
  onPlay?: () => void
  onPause?: () => void
  onHangup?: () => void
}

export function syncCallMediaSession({
  channelName,
  sharing = false,
  muted = false,
  onPlay,
  onPause,
  onHangup,
}: CallMediaSessionOptions): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
  const session = navigator.mediaSession as MediaSession & {
    setActionHandler(action: string, handler: (() => void) | null): void
  }
  try {
    if (typeof MediaMetadata !== 'undefined') {
      session.metadata = new MediaMetadata({
        title: channelName || 'Lucid voice',
        artist: sharing ? 'Live stream · Lucid' : muted ? 'Muted · Lucid' : 'Active call · Lucid',
        album: 'Lucid',
      })
    }
    session.playbackState = 'playing'
  } catch {}
  const setHandler = (action: string, handler?: () => void) => {
    try {
      session.setActionHandler(action, handler ?? null)
    } catch {}
  }
  setHandler('play', onPlay)
  setHandler('pause', onPause)
  setHandler('hangup', onHangup)
}

export function clearCallMediaSession(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
  const session = navigator.mediaSession as MediaSession & {
    setActionHandler(action: string, handler: (() => void) | null): void
  }
  try {
    session.metadata = null
    session.playbackState = 'none'
  } catch {}
  for (const action of ['play', 'pause', 'hangup']) {
    try {
      session.setActionHandler(action, null)
    } catch {}
  }
}

type AudioSessionLike = { type?: string }

// WebKit's Audio Session API. "play-and-record" marks the page as a call, so iOS keeps the
// microphone and remote voices running while the installed web app is in the background.
export function setCallAudioSession(active: boolean): void {
  if (typeof navigator === 'undefined') return
  const session = (navigator as Navigator & { audioSession?: AudioSessionLike }).audioSession
  if (!session || typeof session.type !== 'string') return
  try {
    session.type = active ? 'play-and-record' : 'auto'
  } catch {}
}

// Watched streams survive a rejoin with a fresh token, which remounts the voice view.
const WATCH_MEMORY_MS = 15 * 60 * 1000
let watchMemory: { key: string; ids: string[]; at: number } | null = null

export function rememberWatchedStreams(key: string, ids: string[], now = Date.now()): void {
  if (ids.length) watchMemory = { key, ids: [...ids], at: now }
  else if (watchMemory?.key === key) watchMemory = null
}

export function restoreWatchedStreams(key: string, now = Date.now()): string[] {
  if (!watchMemory || watchMemory.key !== key || now - watchMemory.at > WATCH_MEMORY_MS) return []
  return [...watchMemory.ids]
}

export function forgetWatchedStreams(): void {
  watchMemory = null
}

type WakeLockSentinelLike = {
  released?: boolean
  release(): Promise<void>
  addEventListener?(event: string, listener: () => void): void
  removeEventListener?(event: string, listener: () => void): void
}

export function acquireScreenWakeLock(): () => void {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return () => {}
  const wakeLock = (
    navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } }
  ).wakeLock
  if (!wakeLock || typeof wakeLock.request !== 'function') return () => {}

  let disposed = false
  let sentinel: WakeLockSentinelLike | null = null

  const requestLock = () => {
    if (disposed || document.visibilityState !== 'visible') return
    if (sentinel && !sentinel.released) return
    void wakeLock
      .request('screen')
      .then((next) => {
        if (disposed) {
          void next.release().catch(() => {})
          return
        }
        sentinel = next
      })
      .catch(() => {})
  }

  const onVisible = () => {
    if (document.visibilityState === 'visible') requestLock()
  }

  requestLock()
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    disposed = true
    document.removeEventListener('visibilitychange', onVisible)
    const active = sentinel
    sentinel = null
    if (active) void active.release().catch(() => {})
  }
}
