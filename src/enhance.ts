let studioCurve: Float32Array<ArrayBuffer> | undefined

function getStudioCurve() {
  if (!studioCurve) {
    studioCurve = new Float32Array(4097)
    for (let i = 0; i < 4097; i++) studioCurve[i] = Math.tanh(1.45 * (i / 2048 - 1)) / 1.32
  }
  return studioCurve
}

export function enhance(ctx: AudioContext, mode: string): AudioNode[] {
  if (mode !== 'clarity' && mode !== 'studio') return []
  const filter = (type: BiquadFilterType, hz: number, db = 0) => {
    const n = ctx.createBiquadFilter()
    n.type = type
    n.frequency.value = hz
    n.gain.value = db
    n.Q.value = 0.75
    return n
  }
  const chain: AudioNode[] = [
    filter('highpass', 76),
    filter('peaking', 300, -1.7),
    filter('peaking', 3100, 2.4),
  ]
  if (mode === 'studio') {
    const warmth = ctx.createWaveShaper()
    warmth.oversample = '4x'
    warmth.curve = getStudioCurve()
    const control = ctx.createDynamicsCompressor()
    control.threshold.value = -17
    control.knee.value = 12
    control.ratio.value = 2.6
    control.attack.value = 0.005
    control.release.value = 0.15
    chain.push(warmth, filter('highshelf', 6000, 2), control)
  }
  return chain
}
