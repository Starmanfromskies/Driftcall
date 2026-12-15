import gateURL from './micGate.worklet.js?url&no-inline'

const loaded = new WeakMap<AudioContext, Promise<void>>()

export function rmsToDb(rms: number): number {
  return rms > 1e-5 ? 20 * Math.log10(rms) : -100
}

export function rmsToPercent(rms: number): number {
  const db = rmsToDb(rms)
  return Math.max(0, Math.min(100, ((db + 60) / 60) * 100))
}

export function thresholdToDb(threshold: number): number {
  const clamped = Math.max(0, Math.min(100, threshold))
  return Math.round(-60 + (clamped / 100) * 60)
}

export type LiveMicReading = { percent: number; open: boolean; bands?: Uint8Array }

type MeterListener = (reading: LiveMicReading) => void
const meterListeners = new Set<MeterListener>()
const meterHooks = new Set<(enabled: boolean) => void>()

export function publishLiveMic(reading: LiveMicReading) {
  for (const listener of meterListeners) listener(reading)
}

export function subscribeLiveMic(listener: MeterListener) {
  const wasEmpty = meterListeners.size === 0
  meterListeners.add(listener)
  if (wasEmpty) for (const hook of meterHooks) hook(true)
  return () => {
    meterListeners.delete(listener)
    if (meterListeners.size === 0) for (const hook of meterHooks) hook(false)
  }
}

export function registerLiveMicSource(toggle: (enabled: boolean) => void) {
  meterHooks.add(toggle)
  if (meterListeners.size > 0) toggle(true)
  return () => {
    meterHooks.delete(toggle)
  }
}

export type MicGateHandle = {
  node: AudioWorkletNode
  setThreshold(threshold: number): void
  setMeter(enabled: boolean): void
  close(): void
}

export async function createMicGate(
  ctx: AudioContext,
  threshold: number,
  onMeter?: (reading: LiveMicReading) => void,
): Promise<MicGateHandle> {
  if (!loaded.has(ctx)) {
    loaded.set(
      ctx,
      ctx.audioWorklet.addModule(gateURL).catch((err) => {
        loaded.delete(ctx)
        throw err
      }),
    )
  }
  await loaded.get(ctx)
  if (ctx.state === 'closed') throw new Error('Audio closed')

  const node = new AudioWorkletNode(ctx, 'lucid-mic-gate', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
  })
  node.port.postMessage({ threshold })
  if (onMeter) {
    node.port.onmessage = ({ data }: MessageEvent<{ rms: number; open: boolean }>) => {
      if (data && typeof data.rms === 'number') {
        onMeter({ percent: rmsToPercent(data.rms), open: !!data.open })
      }
    }
  }

  return {
    node,
    setThreshold(next: number) {
      node.port.postMessage({ threshold: next })
    },
    setMeter(enabled: boolean) {
      node.port.postMessage({ meter: enabled })
    },
    close() {
      node.port.onmessage = null
      node.port.postMessage(null)
      node.disconnect()
    },
  }
}
