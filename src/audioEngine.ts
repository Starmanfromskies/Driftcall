import { deepFilter } from './deepFilter'
import deepURL from './deepFilter.worklet.js?url&no-inline'
import { createMicGate, type MicGateHandle } from './micGate'
import { RnnoiseWorkletNode, GtcrnWorkletNode } from '@sapphi-red/web-noise-suppressor'
import rnURL from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url&no-inline'
import gtURL from '@sapphi-red/web-noise-suppressor/gtcrnWorklet.js?url&no-inline'
import rnData from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url&inline'
import gtData from '@sapphi-red/web-noise-suppressor/gtcrn.wasm?url&inline'

const modules = new WeakMap<AudioContext, Map<string, Promise<void>>>()
const wasmCache = new Map<string, Promise<ArrayBuffer>>()
function loadWasm(data: string): Promise<ArrayBuffer> {
  let cached = wasmCache.get(data)
  if (!cached) {
    cached = data.startsWith('data:')
      ? Promise.resolve(Uint8Array.from(atob(data.split(',')[1]), (c) => c.charCodeAt(0)).buffer)
      : fetch(data).then((r) => r.arrayBuffer())
    wasmCache.set(
      data,
      cached.catch((err) => {
        wasmCache.delete(data)
        throw err
      }),
    )
  }
  return cached.then((buf) => buf.slice(0))
}
export type Processing = { noiseMode: string; micThreshold?: number }
// This graph feeds the published microphone. Playback EQ must stay downstream
// of remote microphones or in the separate local listening preview.
export async function voiceChain(ctx: AudioContext, source: AudioNode, settings: Processing) {
  const nodes: AudioNode[] = []
  let model: RnnoiseWorkletNode | GtcrnWorkletNode | undefined
  let deep: Awaited<ReturnType<typeof deepFilter>> | undefined
  let gate: MicGateHandle | undefined
  const df = settings.noiseMode === 'dfn3'
  const gt = settings.noiseMode === 'gtcrn'
  if (df || gt || settings.noiseMode === 'rnnoise') {
    if (ctx.sampleRate !== 48000) throw new Error('Voice processing needs a 48 kHz audio context.')
    const url = df ? deepURL : gt ? gtURL : rnURL
    const loaded = modules.get(ctx) ?? new Map<string, Promise<void>>()
    modules.set(ctx, loaded)
    if (!loaded.has(url))
      loaded.set(
        url,
        ctx.audioWorklet.addModule(url).catch((err) => {
          loaded.delete(url)
          throw err
        }),
      )
    await loaded.get(url)
    if (ctx.state === 'closed') throw new Error('Audio closed')
    if (df) {
      deep = await deepFilter(ctx)
      nodes.push(deep.node)
    } else {
      const wasmBinary = await loadWasm(gt ? gtData : rnData)
      const Model = gt ? GtcrnWorkletNode : RnnoiseWorkletNode
      model = new Model(ctx, { maxChannels: 1, wasmBinary })
      model.channelCountMode = 'explicit'
      model.channelCount = 1
      nodes.push(model)
    }
  }
  const threshold = Math.max(0, Math.min(100, settings.micThreshold ?? 0))
  if (threshold > 0) {
    gate = await createMicGate(ctx, threshold)
    nodes.push(gate.node)
  }
  const output = nodes.reduce((from, to) => from.connect(to), source)
  return {
    output,
    hasGate: !!gate,
    setThreshold(next: number) {
      gate?.setThreshold(next)
    },
    close() {
      source.disconnect()
      for (const n of nodes) n.disconnect()
      gate?.close()
      model?.destroy()
      deep?.destroy()
    },
  }
}
