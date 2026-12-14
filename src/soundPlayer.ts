import { getPreferences, subscribePreferences } from './preferences'
import { findBuiltinSound, renderBuiltinSamples, soundSampleRate } from './soundLibrary'

const bufferCache = new WeakMap<AudioContext, Map<string, AudioBuffer>>()

export function getBuiltinAudioBuffer(ctx: AudioContext, idOrIndex: string | number): AudioBuffer {
  const entry = findBuiltinSound(idOrIndex)
  if (!entry) throw Error('Unknown sound.')
  let map = bufferCache.get(ctx)
  if (!map) {
    map = new Map()
    bufferCache.set(ctx, map)
  }
  const existing = map.get(entry.id)
  if (existing) return existing
  const samples = renderBuiltinSamples(entry.id)
  const buffer = ctx.createBuffer(1, samples.length, soundSampleRate)
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
  map.set(entry.id, buffer)
  return buffer
}

// Shared, idle-closing playback engine for Profile previews & Server entrance sounds.
let sharedCtx: AudioContext | undefined
let sharedReady: Promise<void> = Promise.resolve()
let sharedIdleTimer = 0
let activeSource: AudioBufferSourceNode | undefined

function closeShared() {
  window.clearTimeout(sharedIdleTimer)
  activeSource = undefined
  if (sharedCtx) void sharedCtx.close().catch(() => {})
  sharedCtx = undefined
}

subscribePreferences((next, old) => {
  if (old.output !== next.output) closeShared()
})

export function stopPreviewSound() {
  if (activeSource) {
    try {
      activeSource.stop()
    } catch {}
    activeSource = undefined
  }
}

const recentEntrances = new Map<string, number>()

export function shouldPlayEntrance(userKey: string | number, windowMs = 4500): boolean {
  const key = String(userKey)
  const now = performance.now()
  const prev = recentEntrances.get(key)
  if (prev !== undefined && now - prev < windowMs) return false
  recentEntrances.set(key, now)
  if (recentEntrances.size > 200) {
    for (const [k, ts] of recentEntrances) if (now - ts >= windowMs) recentEntrances.delete(k)
  }
  return true
}

export async function playBuiltinSound(id: string, volumeMultiplier = 1): Promise<void> {
  if (!findBuiltinSound(id)) return
  const prefs = getPreferences()
  const gainLevel = Math.min(1.5, Math.max(0, (prefs.outputVolume / 100) * volumeMultiplier))
  if (gainLevel <= 0) return

  window.clearTimeout(sharedIdleTimer)
  if (!sharedCtx || sharedCtx.state === 'closed') {
    const ctx = new AudioContext()
    sharedCtx = ctx
    const sink = prefs.output
    sharedReady = (async () => {
      if (sink && 'setSinkId' in ctx)
        await (ctx as AudioContext & { setSinkId(id: string): Promise<void> }).setSinkId(sink)
      await ctx.resume()
    })()
  }
  const ctx = sharedCtx
  await sharedReady
  if (ctx !== sharedCtx || ctx.state === 'closed') return

  stopPreviewSound()
  const source = ctx.createBufferSource()
  source.buffer = getBuiltinAudioBuffer(ctx, id)
  const gain = ctx.createGain()
  gain.gain.value = gainLevel
  source.connect(gain).connect(ctx.destination)
  activeSource = source
  source.onended = () => {
    if (activeSource === source) activeSource = undefined
    window.clearTimeout(sharedIdleTimer)
    sharedIdleTimer = window.setTimeout(closeShared, 12000)
  }
  source.start()
}
