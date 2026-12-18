import { getPreferences, subscribePreferences } from './preferences'
import { renderCue, sampleRate, type Cue } from './cues'

const key = 'lucid.sounds'
const mixKey = 'lucid.soundMix'

export type SoundCategory = 'entrance' | 'soundboard' | 'call' | 'notifications'
export type SoundMix = Record<SoundCategory, number>
export const defaultSoundMix: SoundMix = {
  entrance: 100,
  soundboard: 100,
  call: 100,
  notifications: 100,
}

const soundListeners = new Set<() => void>()
function notifySoundListeners() {
  for (const listener of soundListeners) listener()
}
export function subscribeSoundSettings(listener: () => void) {
  soundListeners.add(listener)
  return () => {
    soundListeners.delete(listener)
  }
}

function clampPercent(value: unknown, fallback: number) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : fallback
}

export function soundVolume() {
  const raw = localStorage.getItem(key)
  return raw === null ? 65 : clampPercent(raw, 65)
}
export function setSoundVolume(volume: number) {
  const clamped = clampPercent(volume, 65)
  localStorage.setItem(key, String(clamped))
  if (!clamped) stopSounds()
  else if (mix) mix.gain.setTargetAtTime(level(), mix.context.currentTime, 0.02)
  notifySoundListeners()
}

export function soundMix(): SoundMix {
  try {
    const saved = JSON.parse(localStorage.getItem(mixKey) || '{}')
    return {
      entrance: clampPercent(saved.entrance ?? defaultSoundMix.entrance, defaultSoundMix.entrance),
      soundboard: clampPercent(saved.soundboard ?? defaultSoundMix.soundboard, defaultSoundMix.soundboard),
      call: clampPercent(saved.call ?? defaultSoundMix.call, defaultSoundMix.call),
      notifications: clampPercent(
        saved.notifications ?? defaultSoundMix.notifications,
        defaultSoundMix.notifications,
      ),
    }
  } catch {
    return { ...defaultSoundMix }
  }
}

export function soundCategoryVolume(category: SoundCategory) {
  return soundMix()[category]
}

export function setSoundCategoryVolume(category: SoundCategory, volume: number) {
  const next = { ...soundMix(), [category]: clampPercent(volume, 100) }
  localStorage.setItem(mixKey, JSON.stringify(next))
  notifySoundListeners()
}

export function cueCategory(cue: Cue): SoundCategory {
  return cue === 'message' || cue === 'mention' || cue === 'invite' || cue === 'member' || cue === 'friend'
    ? 'notifications'
    : 'call'
}

export function entranceSoundGain(userVolume = 100) {
  return (soundVolume() / 100) * (soundCategoryVolume('entrance') / 100) * (userVolume / 100)
}

export function soundboardSoundScale() {
  return soundCategoryVolume('soundboard') / 100
}

function level() {
  return (soundVolume() * getPreferences().outputVolume) / 10000
}

let mix: GainNode | undefined
let ready: Promise<void>
let idleTimer: number
const playing = new Set<() => void>()
const recent = new Map<Cue, number>()

function closeOutput() {
  window.clearTimeout(idleTimer)
  if (mix) void (mix.context as AudioContext).close().catch(() => {})
  mix = undefined
}

export function stopSounds() {
  for (const stop of playing) stop()
  recent.clear()
}

function output() {
  window.clearTimeout(idleTimer)
  if (!mix) {
    const ctx = new AudioContext()
    mix = ctx.createGain()
    mix.gain.value = level()
    mix.connect(ctx.destination)
    const sink = getPreferences().output
    ready = (async () => {
      if (sink) await (ctx as AudioContext & { setSinkId(id: string): Promise<void> }).setSinkId(sink)
      await ctx.resume()
    })()
  }
  return mix
}

subscribePreferences((next, old) => {
  if (old.output !== next.output) {
    stopSounds()
    closeOutput()
  } else if (mix) mix.gain.setTargetAtTime(level(), mix.context.currentTime, 0.02)
})

// Local playback only. Nothing here is published to the room or the soundboard.
export function playCue(cue: Cue, mode: 'once' | 'ring' | 'preview' = 'once') {
  const now = performance.now()
  const categoryGain = soundCategoryVolume(cueCategory(cue)) / 100
  if (
    !level() ||
    !categoryGain ||
    (mode === 'once' && now - (recent.get(cue) ?? -Infinity) < (cue === 'message' ? 1400 : 160))
  )
    return
  if (mode === 'once') recent.set(cue, now)
  let cancel: (() => void) | undefined
  function stop() {
    if (!playing.delete(stop)) return
    cancel?.()
    if (!playing.size) idleTimer = window.setTimeout(closeOutput, 10000)
  }
  playing.add(stop)
  async function start() {
    const bus = output()
    await ready
    if (!playing.has(stop) || bus !== mix) return
    const ctx = bus.context
    const samples = renderCue(cue)
    const loop = mode === 'ring'
    const length = loop ? (cue === 'incoming' ? 3.2 : 4) * sampleRate : samples.length
    const buffer = ctx.createBuffer(1, length, sampleRate)
    buffer.copyToChannel(samples, 0)
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = loop
    const gain = ctx.createGain()
    gain.gain.value = categoryGain
    source.connect(gain).connect(bus)
    source.onended = () => {
      cancel = undefined
      stop()
    }
    source.start()
    if (loop) source.stop(ctx.currentTime + 30)
    cancel = () => {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.005)
      source.stop(ctx.currentTime + 0.025)
    }
  }
  // An unplugged output must never interfere with a call or its controls.
  void start().catch(() => {
    stop()
    if (!playing.size) closeOutput()
  })
  return stop
}
