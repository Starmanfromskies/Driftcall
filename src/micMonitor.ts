import { enhance } from './enhance'

// The monitor output is a delayed copy of the input. Feeding it back to the
// echo canceller can suppress the user's own speech even with headphones.
// Chromium may accept applyConstraints without changing system suppression.
// Reacquire only when crossing that capture boundary or changing devices.
export async function openMonitorInput(input: string, system: boolean) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: input ? { exact: input } : undefined,
      echoCancellation: { exact: false },
      autoGainControl: { exact: false },
      noiseSuppression: { exact: system },
      channelCount: 1,
      sampleRate: 48000,
    },
  })
  const track = stream.getAudioTracks()[0]
  const actual = track?.getSettings()
  if (
    !track ||
    actual?.echoCancellation ||
    actual?.autoGainControl ||
    (actual?.noiseSuppression ?? false) !== system
  ) {
    stream.getTracks().forEach((t) => t.stop())
    throw new Error(
      'This microphone could not apply the requested test settings. Try another input or noise mode.',
    )
  }
  return stream
}

export function createMonitor(
  ctx: AudioContext,
  stream: MediaStream,
  fail: (error: unknown) => void,
  loading: (pending: boolean) => void,
) {
  // A raw device can still deliver stereo at its native rate. Compare the
  // same mono signal on both paths in the 48 kHz processing context.
  const source = ctx.createMediaStreamSource(stream)
  const mono = ctx.createGain()
  mono.channelCountMode = 'explicit'
  mono.channelCount = 1
  source.connect(mono)
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 1024
  const inputAnalyser = ctx.createAnalyser()
  inputAnalyser.fftSize = 512
  inputAnalyser.smoothingTimeConstant = 0.65
  mono.connect(inputAnalyser)
  const volume = ctx.createGain()
  volume.gain.value = 0
  analyser.connect(volume).connect(ctx.destination)
  const dry = ctx.createGain()
  dry.gain.value = 0
  mono.connect(dry).connect(analyser)

  let before = false
  let revision = 0
  let current: { gain: GainNode; hasGate: boolean; setThreshold(n: number): void; close(): void } | undefined
  let lastSettings: { noiseMode: string; enhancement: string; micThreshold?: number } | undefined
  const routes = new Set<{ gain: GainNode; close(): void }>()
  function fade(node: GainNode, level: number) {
    node.gain.setTargetAtTime(level, ctx.currentTime, 0.006)
  }
  function select(original: boolean) {
    before = original
    fade(dry, before ? 1 : 0)
    if (current) fade(current.gain, before ? 0 : 1)
  }

  async function configure(settings: { noiseMode: string; enhancement: string; micThreshold?: number }) {
    const threshold = Math.max(0, Math.min(100, settings.micThreshold ?? 0))
    if (
      current &&
      lastSettings &&
      lastSettings.noiseMode === settings.noiseMode &&
      lastSettings.enhancement === settings.enhancement &&
      (current.hasGate || threshold === 0)
    ) {
      lastSettings = { ...settings, micThreshold: threshold }
      current.setThreshold(threshold)
      return
    }
    lastSettings = { ...settings, micThreshold: threshold }
    const id = ++revision
    loading(true)
    try {
      const { voiceChain } = await import('./audioEngine')
      if (id !== revision) return
      // Give each graph its own input. Closing an old chain disconnects
      // its input and must never disconnect the new chain or dry path.
      const inlet = ctx.createGain()
      const chain = await voiceChain(ctx, inlet, { noiseMode: settings.noiseMode, micThreshold: threshold })
      if (id !== revision) {
        chain.close()
        return
      }
      const gain = ctx.createGain()
      gain.gain.value = 0
      mono.connect(inlet)
      const effects = enhance(ctx, settings.enhancement)
      effects
        .reduce((node, effect) => node.connect(effect), chain.output)
        .connect(gain)
        .connect(analyser)
      const route = {
        gain,
        hasGate: chain.hasGate,
        setThreshold: chain.setThreshold,
        close() {
          if (!routes.delete(route)) return
          mono.disconnect(inlet)
          chain.close()
          effects.forEach((effect) => effect.disconnect())
          gain.disconnect()
        },
      }
      routes.add(route)
      // Let the worklet initialize and fill its frame buffer before fading
      // out the previous filter. Fast edits may supersede this request.
      if (['rnnoise', 'gtcrn', 'dfn3'].includes(settings.noiseMode))
        await new Promise((resolve) => setTimeout(resolve, 80))
      if (id !== revision) return route.close()
      const previous = current
      current = route
      select(before)
      if (previous) {
        fade(previous.gain, 0)
        setTimeout(previous.close, 60)
      }
    } catch (error) {
      if (id === revision) fail(error)
    } finally {
      if (id === revision) loading(false)
    }
  }

  return {
    analyser,
    inputAnalyser,
    configure,
    select,
    setVolume(input: number, output: number) {
      fade(volume, (input * output) / 10000)
    },
    close() {
      revision++
      routes.forEach((route) => route.close())
      source.disconnect()
      mono.disconnect()
      inputAnalyser.disconnect()
      analyser.disconnect()
      volume.disconnect()
    },
  }
}
