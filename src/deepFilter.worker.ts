import { DeepFilter } from '@lofcz/deepfilternet-web'

// Keep model loading and every inference off both the UI and real-time audio
// threads. The only other endpoint of this port is the microphone worklet.
self.onmessage = async ({ data: { port, url } }: MessageEvent<{ port: MessagePort; url: string }>) => {
  try {
    const filter = await DeepFilter.create({ wasmUrl: url, attenuationLimit: 25 })
    if (filter.frameLength !== 480 || filter.sampleRate !== 48000)
      throw Error('Unexpected DeepFilterNet format')
    filter.process(new Float32Array(480))
    port.onmessage = ({ data: { id, frame } }) => {
      try {
        const samples = filter.process(frame)
        const transfers: Transferable[] = [samples.buffer]
        if (frame?.buffer && frame.buffer !== samples.buffer) transfers.push(frame.buffer)
        port.postMessage({ id, samples, recycle: frame }, transfers)
      } catch {
        const copy = new Float32Array(frame)
        port.postMessage({ id, samples: copy }, [copy.buffer])
      }
    }
    self.postMessage('ready')
  } catch (error) {
    self.postMessage(error instanceof Error ? error.message : 'Failed to load DeepFilterNet 3')
  }
}
