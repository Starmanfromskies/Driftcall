import { getPreferences, subscribePreferences } from './preferences'
import { renderCue, sampleRate, type Cue } from './cues'

const key = 'lucid.sounds'
export function soundVolume() {
  const saved = Number(localStorage.getItem(key) ?? 65)
  return Number.isFinite(saved) ? Math.min(100, Math.max(0, saved)) : 65
}
export function setSoundVolume(volume: number) {
  localStorage.setItem(key, String(volume))
  if (!volume) stopSounds()
  else if (mix) mix.gain.setTargetAtTime(level(), mix.context.currentTime, 0.02)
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
  if (
    !level() ||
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
