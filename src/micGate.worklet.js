// Real-time noise gate on the audio rendering thread. Zero per-frame allocations.
// Threshold is passed in normalized 0..100 units matching -60..0 dBFS. 0 = bypassed.
class LucidMicGate extends AudioWorkletProcessor {
  constructor() {
    super()
    this.threshold = 0
    this.openLin = 0
    this.closeLin = 0
    this.isOpen = true
    this.holdSamples = 0
    this.gain = 1
    this.stopped = false
    this.meter = false
    this.meterCountdown = 0
    this.peakRms = 0
    this.attackCoeff = 1 - Math.exp(-1 / (sampleRate * 0.004))
    this.releaseCoeff = 1 - Math.exp(-1 / (sampleRate * 0.11))
    this.holdLength = Math.round(sampleRate * 0.22)
    this.meterInterval = Math.max(1, Math.round(sampleRate / 30))

    this.port.onmessage = ({ data }) => {
      if (!data) {
        this.stopped = true
        return
      }
      if (typeof data.threshold === 'number') {
        this.threshold = Math.max(0, Math.min(100, data.threshold))
        if (this.threshold <= 0) {
          this.openLin = 0
          this.closeLin = 0
          this.isOpen = true
          this.gain = 1
        } else {
          const db = -60 + (this.threshold / 100) * 60
          this.openLin = Math.pow(10, db / 20)
          this.closeLin = Math.pow(10, (db - 4.5) / 20)
        }
      }
      if (typeof data.meter === 'boolean') {
        this.meter = data.meter
        this.meterCountdown = 0
        this.peakRms = 0
      }
    }
  }

  process(inputs, outputs) {
    if (this.stopped) return false
    const input = inputs[0]?.[0]
    const output = outputs[0]?.[0]
    if (!output) return true
    if (!input) {
      output.fill(0)
      return true
    }

    const len = output.length
    const active = this.threshold > 0

    let sumSq = 0
    if (active || this.meter) {
      for (let i = 0; i < len; i++) {
        const s = input[i]
        sumSq += s * s
      }
    }
    const rms = active || this.meter ? Math.sqrt(sumSq / len) : 0

    if (!active) {
      for (let i = 0; i < len; i++) output[i] = input[i]
      this.isOpen = true
      this.gain = 1
    } else {
      if (rms >= this.openLin) {
        this.isOpen = true
        this.holdSamples = this.holdLength
      } else if (this.isOpen) {
        if (rms >= this.closeLin) {
          this.holdSamples = this.holdLength
        } else if (this.holdSamples > 0) {
          this.holdSamples -= len
        } else {
          this.isOpen = false
        }
      }

      const target = this.isOpen ? 1 : 0
      const coeff = this.isOpen ? this.attackCoeff : this.releaseCoeff
      let g = this.gain
      for (let i = 0; i < len; i++) {
        g += (target - g) * coeff
        if (!this.isOpen && g < 0.0001) g = 0
        output[i] = input[i] * g
      }
      this.gain = g
    }

    if (this.meter) {
      if (rms > this.peakRms) this.peakRms = rms
      this.meterCountdown -= len
      if (this.meterCountdown <= 0) {
        this.meterCountdown = this.meterInterval
        this.port.postMessage({ rms: this.peakRms, open: this.isOpen })
        this.peakRms = 0
      }
    }

    return true
  }
}

registerProcessor('lucid-mic-gate', LucidMicGate)
