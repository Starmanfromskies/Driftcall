import FilterWorker from './deepFilter.worker.ts?worker'
import wasm from '@lofcz/deepfilternet-web/df_bg.wasm?url&no-inline'

export async function deepFilter(ctx: AudioContext) {
  const worker = new FilterWorker()
  const { port1, port2 } = new MessageChannel()
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('DeepFilterNet 3 timed out.')), 15000)
      worker.onmessage = ({ data }) => {
        clearTimeout(timeout)
        if (data === 'ready') resolve()
        else reject(new Error('DeepFilterNet 3 could not start. ' + data))
      }
      worker.onerror = (event) => {
        clearTimeout(timeout)
        reject(new Error('DeepFilterNet 3 failed. ' + event.message))
      }
      worker.postMessage({ url: new URL(wasm, location.href).href, port: port2 }, [port2])
    })
    if (ctx.state === 'closed') throw new Error('Audio closed')
    const node = new AudioWorkletNode(ctx, 'lucid-deepfilter-3', {
      channelCount: 1,
      channelCountMode: 'explicit',
      outputChannelCount: [1],
    })
    node.port.postMessage(port1, [port1])
    return {
      node,
      destroy() {
        node.port.postMessage(null)
        worker.terminate()
      },
    }
  } catch (error) {
    port1.close()
    worker.terminate()
    throw error
  }
}
