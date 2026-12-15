// 48 kHz mono. Frame ids keep the clock fixed across 128-sample render
// quanta and 480-sample inference frames, even if a worker reply is late.
// Buffers are pooled and transferred to avoid GC and structured-clone overhead on the audio thread.
const size = 480
const delay = 4
class DeepFilterBridge extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frames = new Map()
    this.pool = []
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
      this.worker.onmessage = ({ data: { id, samples, recycle } }) => {
        this.pending--
        this.ready = true
        if (recycle && this.pool.length < 8) this.pool.push(recycle)
        if (id >= this.id - delay) this.frames.set(id, samples)
        else if (samples && this.pool.length < 8) this.pool.push(samples)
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
      if (input) {
        for (let i = 0; i < count; i++) this.frame[this.offset + i] = input[pos + i]
      } else {
        this.frame.fill(0, this.offset, this.offset + count)
      }
      if (playback) {
        for (let i = 0; i < count; i++) output[pos + i] = playback[this.offset + i]
      } else if (this.ready && input) {
        for (let i = 0; i < count; i++) output[pos + i] = input[pos + i]
      } else {
        output.fill(0, pos, pos + count)
      }
      this.offset += count
      pos += count
      if (this.offset === size) {
        if (playback) {
          this.frames.delete(this.id - delay)
          if (this.pool.length < 8) this.pool.push(playback)
        }
        // Stop inference after the tail of a muted or disconnected track.
        // Only digital zero counts as silence, so quiet speech stays intact.
        let hasSignal = false
        for (let i = 0; i < size; i++) {
          if (this.frame[i] !== 0) {
            hasSignal = true
            break
          }
        }
        this.silent = hasSignal ? 0 : this.silent + 1
        if (this.silent <= 20 && this.pending < delay + 2) {
          const send = this.frame
          this.frame = this.pool.pop() ?? new Float32Array(size)
          this.worker.postMessage({ id: this.id, frame: send }, [send.buffer])
          this.pending++
        }
        this.id++
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('lucid-deepfilter-3', DeepFilterBridge)
