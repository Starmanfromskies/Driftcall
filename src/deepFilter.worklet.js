// 48 kHz mono. Frame ids keep the clock fixed across 128-sample render
// quanta and 480-sample inference frames, even if a worker reply is late.
const size = 480
const delay = 4
class DeepFilterBridge extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frames = new Map()
    this.frame = new Float32Array(size)
    this.offset = 0
    this.id = 0
    this.pending = 0
    this.silent = 0
    this.ready = false
    this.port.onmessage = ({ data }) => {
      if (!data) {
        this.stopped = true
        this.worker?.close()
        return
      }
      this.worker = data
      this.worker.onmessage = ({ data: { id, samples } }) => {
        this.pending--
        this.ready = true
        if (id >= this.id - delay) this.frames.set(id, samples)
      }
    }
  }

  process(inputs, outputs) {
    if (this.stopped) return false
    const input = inputs[0]?.[0]
    const output = outputs[0]?.[0]
    if (!this.worker || !output) return true
    let pos = 0
    while (pos < output.length) {
      const count = Math.min(size - this.offset, output.length - pos)
      const playback = this.frames.get(this.id - delay)
      for (let i = 0; i < count; i++) {
        const sample = input?.[pos + i] ?? 0
        this.frame[this.offset + i] = sample
        output[pos + i] = playback ? playback[this.offset + i] : this.ready ? sample : 0
      }
      this.offset += count
      pos += count
      if (this.offset === size) {
        this.frames.delete(this.id - delay)
        // Stop inference after the tail of a muted or disconnected track.
        // Only digital zero counts as silence, so quiet speech stays intact.
        this.silent = this.frame.some(nonzero) ? 0 : this.silent + 1
        if (this.silent <= 20 && this.pending < delay + 2) {
          this.worker.postMessage({ id: this.id, frame: this.frame })
          this.pending++
        }
        this.id++
        this.offset = 0
      }
    }
    return true
  }
}
const nonzero = (sample) => sample !== 0
registerProcessor('lucid-deepfilter-3', DeepFilterBridge)
