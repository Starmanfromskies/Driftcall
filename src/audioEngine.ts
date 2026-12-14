import { enhance } from './enhance'
import { RnnoiseWorkletNode, GtcrnWorkletNode } from '@sapphi-red/web-noise-suppressor'
import rnURL from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url&no-inline'
import gtURL from '@sapphi-red/web-noise-suppressor/gtcrnWorklet.js?url&no-inline'
import rnData from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url&inline'
import gtData from '@sapphi-red/web-noise-suppressor/gtcrn.wasm?url&inline'

const modules = new WeakMap<AudioContext, Map<string, Promise<void>>>()
export type Processing = { noiseMode: string; enhancement: string }
export async function voiceChain(ctx: AudioContext, source: AudioNode, settings: Processing) {
  const nodes: AudioNode[] = []
  let model: RnnoiseWorkletNode | GtcrnWorkletNode | undefined
  const gt = settings.noiseMode === 'gtcrn'
  if (gt || settings.noiseMode === 'rnnoise') {
    const url = gt ? gtURL : rnURL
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
    const data = gt ? gtData : rnData
    const wasmBinary = data.startsWith('data:')
      ? Uint8Array.from(atob(data.split(',')[1]), (c) => c.charCodeAt(0)).buffer
      : await (await fetch(data)).arrayBuffer()
    const Model = gt ? GtcrnWorkletNode : RnnoiseWorkletNode
    model = new Model(ctx, { maxChannels: 1, wasmBinary })
    model.channelCountMode = 'explicit'
    model.channelCount = 1
    nodes.push(model)
  }
  nodes.push(...enhance(ctx, settings.enhancement))
  const output = nodes.reduce((from, to) => from.connect(to), source)
  return {
    output,
    close() {
      source.disconnect()
      for (const n of nodes) n.disconnect()
      model?.destroy()
    },
  }
}
