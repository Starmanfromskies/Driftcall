export const soundSampleRate = 44100

export type SoundGenre =
  | 'Classic'
  | 'Spooky'
  | 'Violent'
  | 'Rock'
  | 'Heavy Metal'
  | 'Rap'
  | 'Hip Hop'
  | 'Car Engine'
  | 'Aircraft Jet'
  | 'Urban'

export const soundGenres: SoundGenre[] = [
  'Classic',
  'Spooky',
  'Violent',
  'Rock',
  'Heavy Metal',
  'Rap',
  'Hip Hop',
  'Car Engine',
  'Aircraft Jet',
  'Urban',
]

export type BuiltinSound = {
  id: string
  index: number
  name: string
  genre: SoundGenre
  description: string
}

type SynthFn = (sr: number) => Float32Array
type SoundEntry = BuiltinSound & { render: SynthFn }

const TAU = Math.PI * 2
const mtof = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function noiseSample(rand: () => number) {
  return rand() * 2 - 1
}

class Biquad {
  b0 = 1
  b1 = 0
  b2 = 0
  a1 = 0
  a2 = 0
  x1 = 0
  x2 = 0
  y1 = 0
  y2 = 0

  set(type: 'lp' | 'hp' | 'bp' | 'peak', freq: number, q: number, sr: number, gainDb = 0) {
    const f = Math.max(20, Math.min(sr * 0.45, freq))
    const w0 = (TAU * f) / sr
    const cos = Math.cos(w0)
    const sin = Math.sin(w0)
    const alpha = sin / (2 * Math.max(0.1, q))
    let b0 = 1,
      b1 = 0,
      b2 = 0,
      a0 = 1,
      a1 = 0,
      a2 = 0
    if (type === 'lp') {
      b0 = (1 - cos) / 2
      b1 = 1 - cos
      b2 = (1 - cos) / 2
      a0 = 1 + alpha
      a1 = -2 * cos
      a2 = 1 - alpha
    } else if (type === 'hp') {
      b0 = (1 + cos) / 2
      b1 = -(1 + cos)
      b2 = (1 + cos) / 2
      a0 = 1 + alpha
      a1 = -2 * cos
      a2 = 1 - alpha
    } else if (type === 'bp') {
      b0 = alpha
      b1 = 0
      b2 = -alpha
      a0 = 1 + alpha
      a1 = -2 * cos
      a2 = 1 - alpha
    } else {
      const A = Math.pow(10, gainDb / 40)
      b0 = 1 + alpha * A
      b1 = -2 * cos
      b2 = 1 - alpha * A
      a0 = 1 + alpha / A
      a1 = -2 * cos
      a2 = 1 - alpha / A
    }
    this.b0 = b0 / a0
    this.b1 = b1 / a0
    this.b2 = b2 / a0
    this.a1 = a1 / a0
    this.a2 = a2 / a0
  }

  tick(x: number) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2
    this.x2 = this.x1
    this.x1 = x
    this.y2 = this.y1
    this.y1 = y
    return y
  }
}

function mixInto(dst: Float32Array, src: Float32Array, startSec: number, sr: number, gain = 1) {
  const offset = Math.max(0, Math.round(startSec * sr))
  const count = Math.min(src.length, dst.length - offset)
  for (let i = 0; i < count; i++) dst[offset + i] += src[i] * gain
}

function addReverb(buf: Float32Array, sr: number, wet = 0.28, room = 1) {
  const delays = [0.0297, 0.0371, 0.0411, 0.0437, 0.0593].map((d) => Math.max(16, Math.round(d * room * sr)))
  const out = new Float32Array(buf.length)
  for (let d = 0; d < delays.length; d++) {
    const len = delays[d]
    const ring = new Float32Array(len)
    const fb = 0.56 + d * 0.035
    let lp = 0
    let idx = 0
    for (let i = 0; i < buf.length; i++) {
      const delayed = ring[idx]
      lp = lp * 0.38 + delayed * 0.62
      ring[idx] = buf[i] + lp * fb
      out[i] += delayed * (1 / delays.length)
      if (++idx === len) idx = 0
    }
  }
  for (let i = 0; i < buf.length; i++) buf[i] = buf[i] * (1 - wet * 0.35) + out[i] * wet
}

function applyCabOverdrive(buf: Float32Array, sr: number, drive = 7, cabHz = 3600, scoop = false) {
  const hp = new Biquad()
  hp.set('hp', 85, 0.7, sr)
  const mid = new Biquad()
  mid.set('peak', scoop ? 750 : 1400, 1.1, sr, scoop ? -6 : 4)
  const lp = new Biquad()
  lp.set('lp', cabHz, 0.85, sr)
  const lp2 = new Biquad()
  lp2.set('lp', cabHz * 1.15, 0.7, sr)
  for (let i = 0; i < buf.length; i++) {
    const pre = hp.tick(buf[i])
    const x = pre * drive
    // Asymmetric tube clipping adds rich even + odd harmonics
    const clipped = x >= 0 ? Math.tanh(x * 1.15) : Math.tanh(x * 0.88) * 0.94
    buf[i] = lp2.tick(lp.tick(mid.tick(clipped)))
  }
}

function karplusString(
  freq: number,
  dur: number,
  sr: number,
  seed: number,
  decay = 0.9965,
  bright = 0.55,
  palmMute = false,
) {
  const n = Math.round(dur * sr)
  const out = new Float32Array(n)
  const period = Math.max(4, Math.round(sr / Math.max(35, freq)))
  const line = new Float32Array(period)
  const rand = rng(seed)
  let lp = 0
  for (let i = 0; i < period; i++) {
    const raw = noiseSample(rand)
    lp = lp * (1 - bright) + raw * bright
    line[i] = lp
  }
  const d = palmMute ? Math.min(decay, 0.968) : decay
  let idx = 0
  for (let i = 0; i < n; i++) {
    const cur = line[idx]
    const next = line[(idx + 1) % period]
    const filtered = (cur * (0.5 + bright * 0.3) + next * (0.5 - bright * 0.3)) * d
    line[idx] = filtered
    out[i] = cur
    if (++idx === period) idx = 0
  }
  return out
}

function finalize(buf: Float32Array, sr: number, target = 0.84) {
  // Remove DC offset
  let mean = 0
  for (let i = 0; i < buf.length; i++) mean += buf[i]
  mean /= Math.max(1, buf.length)
  let peak = 0
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] - mean
    buf[i] = v
    const a = Math.abs(v)
    if (a > peak) peak = a
  }
  const scale = peak > 1e-4 ? target / peak : 1
  const fadeIn = Math.min(buf.length, Math.round(sr * 0.004))
  const fadeOut = Math.min(buf.length, Math.round(sr * 0.035))
  for (let i = 0; i < buf.length; i++) {
    let v = Math.tanh(buf[i] * scale * 1.15) / Math.tanh(1.15)
    if (i < fadeIn) v *= i / fadeIn
    if (i >= buf.length - fadeOut) v *= (buf.length - i) / fadeOut
    buf[i] = v
  }
  return buf
}

// Reusable drum primitives
function synthKick(sr: number, fStart = 145, fEnd = 42, dur = 0.36, drive = 1.6) {
  const n = Math.round(dur * sr)
  const out = new Float32Array(n)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const f = fEnd + (fStart - fEnd) * Math.exp(-t * 28)
    phase += (TAU * f) / sr
    const click = Math.exp(-t * 260) * Math.sin(TAU * 1800 * t) * 0.45
    const env = Math.exp(-t / (dur * 0.32))
    out[i] = Math.tanh((Math.sin(phase) * env + click) * drive)
  }
  return out
}

function synthSnare(sr: number, dur = 0.22, seed = 41, toneHz = 195) {
  const n = Math.round(dur * sr)
  const out = new Float32Array(n)
  const rand = rng(seed)
  const bp = new Biquad()
  bp.set('bp', 2400, 0.8, sr)
  const hp = new Biquad()
  hp.set('hp', 900, 0.7, sr)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const f = toneHz + 90 * Math.exp(-t * 45)
    phase += (TAU * f) / sr
    const body = Math.sin(phase) * Math.exp(-t * 22) * 0.7
    const wires = (bp.tick(noiseSample(rand)) * 0.7 + hp.tick(noiseSample(rand)) * 0.5) * Math.exp(-t * 15)
    out[i] = Math.tanh((body + wires) * 1.4)
  }
  return out
}

function synthHat(sr: number, dur = 0.08, seed = 77, open = false) {
  const n = Math.round(dur * sr)
  const out = new Float32Array(n)
  const rand = rng(seed)
  const hp = new Biquad()
  hp.set('hp', open ? 5800 : 7600, 0.9, sr)
  const freqs = [296, 412, 543, 681, 823, 1134]
  for (let i = 0; i < n; i++) {
    const t = i / sr
    let metal = 0
    for (let k = 0; k < freqs.length; k++) metal += Math.sin(TAU * freqs[k] * t) >= 0 ? 1 : -1
    const env = Math.exp(-t / (open ? dur * 0.35 : dur * 0.2))
    out[i] = hp.tick(metal * 0.14 + noiseSample(rand) * 0.6) * env
  }
  return out
}

function synthCrash(sr: number, dur = 1.4, seed = 99) {
  const n = Math.round(dur * sr)
  const out = new Float32Array(n)
  const rand = rng(seed)
  const hp = new Biquad()
  hp.set('hp', 3400, 0.7, sr)
  const bp = new Biquad()
  bp.set('bp', 7800, 0.9, sr)
  const partials = [347, 519, 761, 1087, 1523, 2141, 3109]
  for (let i = 0; i < n; i++) {
    const t = i / sr
    let shimmer = 0
    for (let k = 0; k < partials.length; k++) shimmer += Math.sin(TAU * partials[k] * t)
    const raw = noiseSample(rand) * 0.75 + shimmer * 0.09
    const env = (1 - Math.exp(-t * 240)) * Math.exp(-t * 2.6)
    out[i] = (hp.tick(raw) * 0.65 + bp.tick(raw) * 0.55) * env
  }
  return out
}

// Legacy Classic cues (indices 0..7 match original Soundboard cues exactly)
const classicDefs: { name: string; notes: number[]; speed: number; desc: string }[] = [
  { name: 'Level up', notes: [392, 494, 587, 784, 988, 1175], speed: 0.078, desc: 'Rising chime fanfare' },
  { name: 'Knock knock', notes: [130, 130, 0, 180], speed: 0.14, desc: 'Playful wood knock' },
  { name: 'Ta-da', notes: [392, 392, 392, 523], speed: 0.115, desc: 'Classic reveal brass chime' },
  { name: 'Game over', notes: [330, 311, 294, 277, 196], speed: 0.17, desc: 'Retro descending arcade' },
  {
    name: 'Magic',
    notes: [1047, 1319, 1568, 1976, 1568, 1319, 1568, 2093],
    speed: 0.068,
    desc: 'Sparkling harp arpeggio',
  },
  { name: 'Bubbles', notes: [392, 784, 494, 988, 659, 1319], speed: 0.085, desc: 'Bouncy harmonic pops' },
  { name: 'Doorbell', notes: [659, 0, 523], speed: 0.22, desc: 'Warm two-tone chime' },
  {
    name: 'Arcade',
    notes: [196, 392, 294, 588, 440, 880, 588, 1176],
    speed: 0.073,
    desc: 'Retro coin-op jingle',
  },
]

function renderClassic(notes: number[], speed: number): SynthFn {
  return (sr) => {
    const buf = new Float32Array(Math.ceil((notes.length * speed + 0.5) * sr))
    notes.forEach((f, idx) => {
      if (!f) return
      const start = Math.round(idx * speed * sr)
      const len = Math.round(0.45 * sr)
      for (let j = 0; j < len && start + j < buf.length; j++) {
        const t = j / sr
        const phase = TAU * f * t
        const env = Math.min(1, t * 180) * Math.exp(-t * (f <= 180 ? 48 : 13))
        buf[start + j] +=
          0.34 * env * (Math.sin(phase) + 0.24 * Math.sin(2 * phase) + 0.08 * Math.sin(3 * phase))
      }
    })
    return finalize(buf, sr, 0.78)
  }
}

// --- MULTI-CYLINDER COMBUSTION ENGINE SYNTHESIS ---
type EngineOpts = {
  dur: number
  cylinders: number
  rpmCurve: (u: number) => number
  uneven?: boolean // Cross-plane V8 lope
  rasp?: number // Boxer / metallic exhaust grit
  turbo?: boolean
  bovAt?: number[]
  popAt?: number[]
  flyby?: number // 0 = stationary, >0 = passby speed factor
  crankTime?: number // Starter cranking duration at start
  seed?: number
}

function renderEngine(opts: EngineOpts): SynthFn {
  return (sr) => {
    const n = Math.round(opts.dur * sr)
    const buf = new Float32Array(n)
    const rand = rng(opts.seed ?? 1337)
    const exhaustLp = new Biquad()
    const bodyPeak = new Biquad()
    const intakeBp = new Biquad()
    const noiseBp = new Biquad()
    const turboBp = new Biquad()
    const bovHp = new Biquad()

    let crankPhase = 0
    let turboPhase = 0
    const firingOrder = opts.cylinders / 2
    const crankLen = Math.round((opts.crankTime ?? 0) * sr)

    for (let i = 0; i < n; i++) {
      const t = i / sr
      const u = i / n

      // Starter motor cranking phase (for Cold Start)
      if (i < crankLen) {
        const cu = i / crankLen
        const crankFreq = 6.5 + cu * 2.5
        const compress = Math.pow(0.5 + 0.5 * Math.sin(TAU * crankFreq * t), 3)
        const starterWhine = Math.sin(TAU * (380 + compress * 65) * t) * 0.25
        const chug = Math.sin(TAU * 52 * t) * compress * 0.55
        buf[i] = (starterWhine + chug + noiseSample(rand) * 0.08) * (0.65 + 0.35 * cu)
        continue
      }

      const runU = (i - crankLen) / Math.max(1, n - crankLen)
      let rpm = opts.rpmCurve(runU)

      // Doppler shift & distance gain for Flyby
      let doppler = 1
      let distGain = 1
      if (opts.flyby) {
        const x = (runU - 0.44) * opts.flyby * 2.6
        const y = 0.34
        const r = Math.sqrt(x * x + y * y)
        const vRad = (x / r) * 0.24 * opts.flyby
        doppler = 1 / (1 + vRad)
        distGain = Math.min(1.35, 0.45 / (r * r + 0.16))
      }

      const crankHz = (rpm / 60) * doppler
      const fireHz = crankHz * firingOrder
      crankPhase += (TAU * crankHz) / sr

      // Multi-order cylinder harmonics (fundamental firing order + sub-harmonics + exhaust rasp)
      const pFire = crankPhase * firingOrder
      let cyl = 0
      if (opts.uneven) {
        // Cross-plane V8 asymmetric pulse train: deep throaty burble
        const lope = 0.38 * Math.sin(crankPhase * 1.5) + 0.32 * Math.sin(crankPhase * 2.5)
        cyl =
          0.55 * Math.sin(pFire) +
          0.42 * Math.sin(pFire * 2 + 0.4) +
          0.26 * Math.sin(pFire * 3) +
          0.35 * Math.sin(crankPhase * 2) +
          lope
      } else {
        const rasp = opts.rasp ?? 0.35
        cyl =
          0.58 * Math.sin(pFire) +
          0.44 * Math.sin(pFire * 2 + 0.3) +
          (0.32 + rasp * 0.22) * Math.sin(pFire * 3) +
          (0.18 + rasp * 0.2) * Math.sin(pFire * 4) +
          0.14 * Math.sin(pFire * 0.5) +
          rasp * 0.16 * Math.sin(pFire * 5.02)
      }

      // Combustion pulse shaping (harder pressure wave at high RPM)
      const load = Math.max(0.2, Math.min(1, (rpm - 800) / 8000))
      const pulsed = Math.tanh(cyl * (1.8 + load * 2.2))

      // Exhaust broadband roar modulated by firing pulses
      const rawNoise = noiseSample(rand)
      if (i % 32 === 0) {
        exhaustLp.set('lp', Math.min(5400, 420 + fireHz * 3.8), 1.1, sr)
        bodyPeak.set('peak', Math.max(90, fireHz * 1.15), 2.2, sr, 5.5)
        intakeBp.set('bp', Math.min(3400, 260 + fireHz * 2.2), 1.6, sr)
        noiseBp.set('bp', Math.min(4800, 320 + fireHz * 2.6), 0.9, sr)
      }
      const roar =
        noiseBp.tick(rawNoise) * (0.28 + 0.42 * load) * (0.65 + 0.35 * Math.abs(Math.sin(pFire * 0.5)))
      let sig = exhaustLp.tick(bodyPeak.tick(pulsed * 0.72 + intakeBp.tick(pulsed) * 0.38 + roar))

      // Turbo compressor whistle + Blow-off flutter
      if (opts.turbo) {
        const boost = Math.max(0, (rpm - 2400) / 6200)
        const turboHz = (2400 + boost * 6800) * doppler
        turboPhase += (TAU * turboHz) / sr
        if (i % 32 === 0) turboBp.set('bp', turboHz, 4.5, sr)
        sig += (Math.sin(turboPhase) * 0.14 + turboBp.tick(rawNoise) * 0.18) * boost * boost
      }

      if (opts.bovAt) {
        for (const bt of opts.bovAt) {
          const dt = t - bt
          if (dt >= 0 && dt < 0.48) {
            if (i % 32 === 0) bovHp.set('hp', 2200 + dt * 2600, 1.2, sr)
            const flutter = 0.55 + 0.45 * Math.sin(TAU * (24 - dt * 18) * dt)
            const env = Math.exp(-dt * 6.5) * flutter
            sig += bovHp.tick(noiseSample(rand)) * env * 0.78
          }
        }
      }

      // Exhaust overrun pops & crackles
      if (opts.popAt) {
        for (const pt of opts.popAt) {
          const dt = t - pt
          if (dt >= 0 && dt < 0.09) {
            const pop = (Math.sin(TAU * 95 * dt) * 0.7 + noiseSample(rand) * 0.9) * Math.exp(-dt * 52)
            sig += pop * 0.85
          }
        }
      }

      buf[i] = sig * distGain * (0.65 + 0.35 * load)
    }

    addReverb(buf, sr, opts.flyby ? 0.24 : 0.16, opts.flyby ? 1.3 : 0.8)
    return finalize(buf, sr, 0.88)
  }
}

// --- AIRCRAFT JET PASS OVER SYNTHESIS ---
type JetOpts = {
  dur: number
  passTime: number
  speed: number
  turbineStart: number
  turbineEnd: number
  afterburner: number
  sonicBoom?: boolean
  stealth?: boolean
  spoolOnly?: boolean
  seed: number
}

function renderJet(opts: JetOpts): SynthFn {
  return (sr) => {
    const n = Math.round(opts.dur * sr)
    const buf = new Float32Array(n)
    const rand = rng(opts.seed)
    const roarLp = new Biquad()
    const wakeBp = new Biquad()
    const crackleHp = new Biquad()
    const turbineBp = new Biquad()
    let turbP1 = 0
    let turbP2 = 0

    for (let i = 0; i < n; i++) {
      const t = i / sr
      const u = i / n

      if (opts.spoolOnly) {
        const ramp = Math.pow(u, 1.45)
        const f1 = opts.turbineStart + (opts.turbineEnd - opts.turbineStart) * ramp
        turbP1 += (TAU * f1) / sr
        turbP2 += (TAU * f1 * 1.503) / sr
        if (i % 32 === 0) {
          roarLp.set('lp', 220 + ramp * 2400, 0.8, sr)
          wakeBp.set('bp', 350 + ramp * 1800, 1.4, sr)
        }
        const n1 = noiseSample(rand)
        const whine = (Math.sin(turbP1) * 0.32 + Math.sin(turbP2) * 0.16) * (0.25 + 0.75 * ramp)
        const thrust = (roarLp.tick(n1) * 0.65 + wakeBp.tick(n1) * 0.45) * (0.12 + 0.88 * ramp * ramp)
        buf[i] = (whine + thrust) * (0.3 + 0.7 * Math.min(1, u * 4))
        continue
      }

      const rel = (t - opts.passTime) * opts.speed
      const dist = Math.sqrt(rel * rel + 0.28 * 0.28)
      const approach = 1 / (1 + Math.exp(rel * 2.2)) // 1 approaching, 0 receding
      const recede = 1 - approach
      const proximity = Math.min(1.5, 0.34 / (dist * dist + 0.1))
      const doppler = 1 / (1 + (rel / dist) * 0.42)

      // Approaching turbine compressor whine (sweeps down smoothly through overhead pass)
      const turbFreq = (opts.turbineEnd + (opts.turbineStart - opts.turbineEnd) * approach) * doppler
      turbP1 += (TAU * turbFreq) / sr
      turbP2 += (TAU * turbFreq * 1.26) / sr
      const raw = noiseSample(rand)
      if (i % 32 === 0) {
        roarLp.set('lp', Math.min(7200, (opts.stealth ? 900 : 1600) * doppler + recede * 1800), 0.75, sr)
        wakeBp.set('bp', Math.max(140, (opts.stealth ? 520 : 880) * doppler), opts.stealth ? 2.6 : 1.1, sr)
        crackleHp.set('hp', 1400, 0.8, sr)
        turbineBp.set('bp', Math.min(9000, turbFreq), 5.0, sr)
      }

      // Low-frequency jet exhaust rumble + afterburner shock-cell crackle after passover
      const rumble = roarLp.tick(raw) * (0.45 + 0.85 * recede) * proximity
      const whoosh = wakeBp.tick(raw) * proximity * (opts.stealth ? 1.1 : 0.72)
      const crackleMod = 0.5 + 0.5 * Math.sin(TAU * (27 + 14 * recede) * t + Math.sin(TAU * 7 * t))
      const ab =
        opts.afterburner *
        recede *
        proximity *
        Math.tanh(crackleHp.tick(raw) * 2.6) *
        (0.35 + 0.65 * crackleMod) *
        0.55
      const whine =
        (Math.sin(turbP1) * 0.28 + Math.sin(turbP2) * 0.14 + turbineBp.tick(raw) * 0.22) *
        (0.15 + 0.85 * approach) *
        proximity *
        (opts.stealth ? 0.55 : 0.85)

      let sig = rumble + whoosh + ab + whine

      // Supersonic double N-wave sonic boom!
      if (opts.sonicBoom) {
        const dt = t - opts.passTime
        if (dt >= 0 && dt < 0.055) {
          const nWave = 1 - (dt / 0.055) * 2
          sig += nWave * 1.45
        }
        if (dt >= 0.095 && dt < 0.155) {
          const nWave2 = 1 - ((dt - 0.095) / 0.06) * 2
          sig += nWave2 * 1.1
        }
      }

      buf[i] = sig
    }

    addReverb(buf, sr, 0.28, 1.6)
    return finalize(buf, sr, 0.88)
  }
}

// Build complete curated catalog (71 handcrafted sounds!)
const entries: SoundEntry[] = []
function add(genre: SoundGenre, id: string, name: string, description: string, render: SynthFn) {
  entries.push({ id, index: entries.length, name, genre, description, render })
}

// 1. CLASSIC (indices 0..7)
classicDefs.forEach((c, i) => add('Classic', 'cue-' + i, c.name, c.desc, renderClassic(c.notes, c.speed)))

// 2. SPOOKY (7 sounds)
add('Spooky', 'spooky-ghost-wail', 'Ghost Wail', 'Haunted cavern theremin moan', (sr) => {
  const n = Math.round(2.6 * sr)
  const buf = new Float32Array(n)
  const rand = rng(101)
  const bp = new Biquad()
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    const vib = Math.sin(TAU * (5.2 + u * 2.1) * t) * 18
    const f = 560 * Math.exp(-u * 0.68) + 120 * Math.sin(Math.PI * u) + vib
    ph += (TAU * f) / sr
    if (i % 32 === 0) bp.set('bp', f * 1.4, 3.2, sr)
    const env = Math.sin(Math.PI * Math.pow(u, 0.72)) * (0.75 + 0.25 * Math.sin(TAU * 3.1 * t))
    const vocal = Math.sin(ph) * 0.65 + Math.sin(ph * 2) * 0.22 + bp.tick(noiseSample(rand)) * 0.35
    buf[i] = vocal * env
  }
  addReverb(buf, sr, 0.58, 2.2)
  return finalize(buf, sr)
})

add('Spooky', 'spooky-crypt-organ', 'Crypt Organ', 'Gothic D-minor cathedral chord', (sr) => {
  const n = Math.round(2.7 * sr)
  const buf = new Float32Array(n)
  const lp = new Biquad()
  lp.set('lp', 2800, 0.8, sr)
  const notes = [38, 50, 57, 62, 65, 68] // D2, D3, A3, D4, F4, Ab4 (dark diminished flavor)
  const freqs = notes.map(mtof)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    const swell = (1 - Math.exp(-t * 14)) * Math.exp(-Math.max(0, t - 1.2) * 1.9)
    let sum = 0
    for (let k = 0; k < freqs.length; k++) {
      const f = freqs[k] * (1 + 0.002 * Math.sin(TAU * (0.4 + k * 0.13) * t))
      sum +=
        (Math.sin(TAU * f * t) * 0.55 +
          Math.sin(TAU * f * 2 * t) * 0.3 +
          Math.sin(TAU * f * 3 * t) * 0.18 +
          Math.sin(TAU * f * 4 * t) * 0.1) *
        (k < 2 ? 0.9 : 0.65)
    }
    buf[i] = lp.tick(sum) * swell * (1 - 0.12 * u)
  }
  addReverb(buf, sr, 0.52, 2.4)
  return finalize(buf, sr)
})

add('Spooky', 'spooky-creaky-door', 'Creaky Door', 'Slow wooden crypt hinge creak', (sr) => {
  const n = Math.round(2.1 * sr)
  const buf = new Float32Array(n)
  const rand = rng(103)
  const r1 = new Biquad()
  const r2 = new Biquad()
  r1.set('bp', 620, 6.5, sr)
  r2.set('bp', 1480, 5.5, sr)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    const rate = 24 + 52 * Math.sin(Math.PI * Math.pow(u, 0.85)) + 14 * Math.sin(TAU * 4.5 * t)
    ph += rate / sr
    const frac = ph - Math.floor(ph)
    const impulse = frac < 0.06 ? Math.sin((frac / 0.06) * Math.PI) : 0
    const raw = (impulse * 1.4 - 0.1 + noiseSample(rand) * 0.06) * Math.sin(Math.PI * u)
    buf[i] = r1.tick(raw) * 0.7 + r2.tick(raw) * 0.5
  }
  addReverb(buf, sr, 0.38, 1.5)
  return finalize(buf, sr)
})

add('Spooky', 'spooky-music-box', 'Cursed Music Box', 'Eerie detuned horror lullaby', (sr) => {
  const n = Math.round(2.8 * sr)
  const buf = new Float32Array(n)
  const melody = [
    [0.0, 76],
    [0.34, 79],
    [0.68, 75],
    [1.04, 72],
    [1.42, 71],
    [1.82, 74],
  ]
  for (const [start, midi] of melody) {
    const f0 = mtof(midi)
    const off = Math.round(start * sr)
    const len = Math.round(1.1 * sr)
    for (let j = 0; j < len && off + j < n; j++) {
      const t = j / sr
      const warble = 1 + 0.008 * Math.sin(TAU * 3.8 * t) - 0.012 * t
      const f = f0 * warble
      const env = (1 - Math.exp(-t * 420)) * Math.exp(-t * 3.6)
      buf[off + j] +=
        (Math.sin(TAU * f * t) * 0.65 +
          Math.sin(TAU * f * 2.756 * t) * 0.22 * Math.exp(-t * 8) +
          Math.sin(TAU * f * 5.404 * t) * 0.1 * Math.exp(-t * 14)) *
        env
    }
  }
  addReverb(buf, sr, 0.48, 1.9)
  return finalize(buf, sr)
})

add('Spooky', 'spooky-whisper-wind', 'Phantom Howl', 'Spectral midnight wind sweep', (sr) => {
  const n = Math.round(2.6 * sr)
  const buf = new Float32Array(n)
  const rand = rng(105)
  const b1 = new Biquad()
  const b2 = new Biquad()
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    const raw = noiseSample(rand)
    if (i % 32 === 0) {
      b1.set('bp', 340 + 480 * Math.sin(Math.PI * u), 7.5, sr)
      b2.set('bp', 1100 + 700 * Math.sin(TAU * 0.7 * u), 6.0, sr)
    }
    const env = Math.sin(Math.PI * u)
    buf[i] = (b1.tick(raw) * 0.75 + b2.tick(raw) * 0.45) * env
  }
  addReverb(buf, sr, 0.5, 2.0)
  return finalize(buf, sr)
})

add('Spooky', 'spooky-midnight-bell', 'Midnight Bell', 'Deep bronze cathedral bell toll', (sr) => {
  const n = Math.round(3.1 * sr)
  const buf = new Float32Array(n)
  const f0 = 146.83 // D3
  const partials = [
    [0.5, 0.55, 0.85],
    [1.0, 0.85, 1.05],
    [1.183, 0.6, 1.3],
    [1.506, 0.35, 1.7],
    [2.0, 0.5, 2.1],
    [2.514, 0.25, 2.8],
    [3.011, 0.2, 3.6],
  ]
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const atk = 1 - Math.exp(-t * 320)
    let sum = 0
    for (const [ratio, amp, dec] of partials) {
      sum += Math.sin(TAU * f0 * ratio * t) * amp * Math.exp(-t * dec)
    }
    buf[i] = sum * atk
  }
  addReverb(buf, sr, 0.45, 2.2)
  return finalize(buf, sr)
})

add('Spooky', 'spooky-jumpscare', 'Jumpscare Sting', 'Dissonant horror violin slam', (sr) => {
  const n = Math.round(1.6 * sr)
  const buf = new Float32Array(n)
  const rand = rng(107)
  const screech = [1108.7, 1174.7, 1244.5, 1568, 2217.5]
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const slam = Math.sin(TAU * (82 * Math.exp(-t * 4) + 32) * t) * Math.exp(-t * 3.5)
    let strings = 0
    for (let k = 0; k < screech.length; k++) {
      const vib = 1 + 0.015 * Math.sin(TAU * (12 + k * 2) * t)
      strings += Math.tanh(Math.sin(TAU * screech[k] * vib * t) * 2.4) * 0.22
    }
    const burst = noiseSample(rand) * Math.exp(-t * 18) * 0.55
    buf[i] = (slam * 0.9 + strings * Math.exp(-t * 2.6) + burst) * (1 - Math.exp(-t * 500))
  }
  addReverb(buf, sr, 0.36, 1.5)
  return finalize(buf, sr)
})

// 3. VIOLENT (7 sounds)
add('Violent', 'violent-thunder-impact', 'Titan Impact', 'Cinematic sub-bass anvil slam', (sr) => {
  const n = Math.round(2.1 * sr)
  const buf = new Float32Array(n)
  const rand = rng(201)
  const lp = new Biquad()
  lp.set('lp', 280, 1.1, sr)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const f = 30 + 130 * Math.exp(-t * 14)
    ph += (TAU * f) / sr
    const sub = Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-t * 1.8)
    const clang =
      (Math.sin(TAU * 687 * t) + Math.sin(TAU * 1143 * t) + Math.sin(TAU * 2311 * t)) *
      0.24 *
      Math.exp(-t * 14)
    const debris = lp.tick(noiseSample(rand)) * Math.exp(-t * 3.2) * 0.75
    buf[i] = sub * 0.9 + clang + debris
  }
  addReverb(buf, sr, 0.32, 1.7)
  return finalize(buf, sr)
})

add('Violent', 'violent-sword-clash', 'Steel Blade Clash', 'Razor metallic sword parry', (sr) => {
  const n = Math.round(1.5 * sr)
  const buf = new Float32Array(n)
  const rand = rng(202)
  const hp = new Biquad()
  hp.set('hp', 1800, 0.9, sr)
  const modes = [1280, 1940, 2710, 3655, 4890, 6420, 8150]
  for (let i = 0; i < n; i++) {
    const t = i / sr
    let ring = 0
    for (let k = 0; k < modes.length; k++) {
      ring += Math.sin(TAU * modes[k] * t + k) * Math.exp(-t * (2.6 + k * 0.9)) * (0.38 / (1 + k * 0.25))
    }
    const scrape = hp.tick(noiseSample(rand)) * Math.exp(-t * 28) * 0.9
    buf[i] = ring + scrape
  }
  addReverb(buf, sr, 0.25, 1.2)
  return finalize(buf, sr)
})

add('Violent', 'violent-shotgun-rack', 'Pump & Blast', 'Tactical rack followed by blast', (sr) => {
  const n = Math.round(1.8 * sr)
  const buf = new Float32Array(n)
  const rand = rng(203)
  const bp1 = new Biquad()
  bp1.set('bp', 3100, 2.2, sr)
  const blastLp = new Biquad()
  blastLp.set('lp', 1800, 0.7, sr)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    let s = 0
    // Double mechanical rack clicks at 0.04s and 0.22s
    for (const ct of [0.04, 0.21]) {
      const dt = t - ct
      if (dt >= 0 && dt < 0.08) {
        const click =
          (bp1.tick(noiseSample(rand)) * 1.1 + Math.sin(TAU * (ct < 0.1 ? 1400 : 1850) * dt) * 0.4) *
          Math.exp(-dt * 55)
        s += click * 0.85
      }
    }
    // Heavy compressed blast at 0.44s
    const bt = t - 0.44
    if (bt >= 0) {
      const crack = noiseSample(rand) * Math.exp(-bt * 45) * 1.4
      const boom =
        (blastLp.tick(noiseSample(rand)) * 1.2 + Math.sin(TAU * (95 * Math.exp(-bt * 12) + 38) * bt) * 0.9) *
        Math.exp(-bt * 4.2)
      s += Math.tanh((crack + boom) * 1.5)
    }
    buf[i] = s
  }
  addReverb(buf, sr, 0.34, 1.8)
  return finalize(buf, sr)
})

add('Violent', 'violent-explosion', 'Shockwave Blast', 'Massive low-end detonation', (sr) => {
  const n = Math.round(2.4 * sr)
  const buf = new Float32Array(n)
  const rand = rng(204)
  const lp = new Biquad()
  const subLp = new Biquad()
  subLp.set('lp', 140, 0.8, sr)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    if (i % 32 === 0) lp.set('lp', 3400 * Math.exp(-t * 2.1) + 180, 0.75, sr)
    const raw = noiseSample(rand)
    const snap = raw * Math.exp(-t * 60) * 1.2
    const fireball = lp.tick(raw) * Math.exp(-t * 1.95) * 1.35
    const shock =
      subLp.tick(raw) * 2.2 * Math.exp(-t * 1.5) +
      Math.sin(TAU * (64 * Math.exp(-t * 6) + 26) * t) * Math.exp(-t * 2.4)
    buf[i] = Math.tanh((snap + fireball + shock) * 1.35)
  }
  addReverb(buf, sr, 0.32, 2.0)
  return finalize(buf, sr)
})

add('Violent', 'violent-war-horn', 'Brass War Horn', 'Colossal battle braaam horn', (sr) => {
  const n = Math.round(2.5 * sr)
  const buf = new Float32Array(n)
  const lp = new Biquad()
  const freqs = [58.27, 58.65, 116.54, 117.1, 174.61] // Bb1 stack
  const ph = new Float64Array(freqs.length)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const env = (1 - Math.exp(-t * 12)) * Math.exp(-Math.max(0, t - 1.35) * 2.5)
    if (i % 32 === 0) lp.set('lp', 420 + 1450 * env, 1.3, sr)
    let sum = 0
    for (let k = 0; k < freqs.length; k++) {
      ph[k] += (TAU * freqs[k]) / sr
      const saw = ((ph[k] / TAU) % 1) * 2 - 1
      sum += saw * (k < 2 ? 0.42 : 0.25)
    }
    buf[i] = Math.tanh(lp.tick(sum) * 2.2) * env
  }
  addReverb(buf, sr, 0.44, 2.1)
  return finalize(buf, sr)
})

add('Violent', 'violent-chainsaw', 'Chainsaw Rev', 'Two-stroke aggressive rev & bark', (sr) => {
  const n = Math.round(2.2 * sr)
  const buf = new Float32Array(n)
  const rand = rng(206)
  const bp = new Biquad()
  let ph = 0
  for (let i = 0; i < n; i++) {
    const u = i / n
    const rev =
      u < 0.22
        ? 0.2
        : u < 0.55
          ? 0.2 + ((u - 0.22) / 0.33) * 0.8
          : u < 0.72
            ? 1.0 - (u - 0.55) * 1.2
            : 0.78 + 0.22 * Math.sin(((u - 0.72) / 0.28) * Math.PI)
    const f = 44 + rev * 145
    ph += (TAU * f) / sr
    const saw = ((ph / TAU) % 1) * 2 - 1
    if (i % 32 === 0) bp.set('bp', 350 + rev * 1800, 1.3, sr)
    const raw = saw * 0.7 + Math.sin(ph * 2) * 0.3 + noiseSample(rand) * (0.28 + rev * 0.35)
    buf[i] = Math.tanh(bp.tick(raw) * 2.6 + saw * 0.45) * (0.6 + 0.4 * rev)
  }
  return finalize(buf, sr)
})

add('Violent', 'violent-glass-shatter', 'Glass Shatter', 'Explosive crashing window shards', (sr) => {
  const n = Math.round(1.6 * sr)
  const buf = new Float32Array(n)
  const rand = rng(207)
  const hp = new Biquad()
  hp.set('hp', 2400, 0.8, sr)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    buf[i] = hp.tick(noiseSample(rand)) * Math.exp(-t * 16) * 0.9
  }
  // 42 randomized crystalline glass shard pings
  for (let s = 0; s < 42; s++) {
    const start = Math.pow(rand(), 1.7) * 0.72
    const f = 2200 + rand() * 7200
    const len = Math.round((0.05 + rand() * 0.22) * sr)
    const off = Math.round(start * sr)
    const amp = 0.14 + rand() * 0.22
    for (let j = 0; j < len && off + j < n; j++) {
      const t = j / sr
      buf[off + j] += Math.sin(TAU * f * t) * Math.exp(-t * (18 + rand() * 8)) * amp
    }
  }
  addReverb(buf, sr, 0.22, 1.1)
  return finalize(buf, sr)
})

// 4. ROCK (7 sounds)
add('Rock', 'rock-power-chord', 'Arena Power Chord', 'Tube-driven E5 stadium guitar chord', (sr) => {
  const n = Math.round(2.3 * sr)
  const buf = new Float32Array(n)
  const notes = [40, 47, 52, 59] // E2, B2, E3, B3
  notes.forEach((midi, idx) => {
    mixInto(buf, karplusString(mtof(midi), 2.2, sr, 300 + idx, 0.997, 0.65), idx * 0.014, sr, 0.48)
  })
  applyCabOverdrive(buf, sr, 7.5, 3800)
  addReverb(buf, sr, 0.28, 1.4)
  return finalize(buf, sr)
})

add('Rock', 'rock-stadium-riff', 'Classic Rock Riff', 'Crunchy pentatonic overdrive riff', (sr) => {
  const n = Math.round(2.4 * sr)
  const buf = new Float32Array(n)
  const hits: [number, number[], number, boolean][] = [
    [0.0, [40, 47, 52], 0.32, false],
    [0.32, [40, 47], 0.16, true],
    [0.48, [43, 50, 55], 0.28, false],
    [0.78, [45, 52, 57], 0.34, false],
    [1.14, [43, 50], 0.18, true],
    [1.34, [40, 47, 52, 59], 0.95, false],
  ]
  hits.forEach(([st, chord, dur, pm], hi) => {
    chord.forEach((m, ci) => {
      mixInto(
        buf,
        karplusString(mtof(m), dur, sr, 310 + hi * 7 + ci, 0.996, 0.7, pm),
        st + ci * 0.008,
        sr,
        0.45,
      )
    })
  })
  applyCabOverdrive(buf, sr, 8.2, 3600)
  mixInto(buf, synthKick(sr, 130, 48, 0.24), 0.0, sr, 0.55)
  mixInto(buf, synthSnare(sr, 0.2, 319), 0.48, sr, 0.5)
  mixInto(buf, synthKick(sr, 130, 48, 0.24), 0.78, sr, 0.55)
  mixInto(buf, synthCrash(sr, 1.0, 320), 1.34, sr, 0.35)
  addReverb(buf, sr, 0.22, 1.2)
  return finalize(buf, sr)
})

add('Rock', 'rock-drum-fill', 'Stadium Drum Fill', 'Tom cascade into snare & crash', (sr) => {
  const n = Math.round(2.0 * sr)
  const buf = new Float32Array(n)
  const toms: [number, number, number][] = [
    [0.0, 210, 125],
    [0.14, 195, 115],
    [0.28, 160, 92],
    [0.42, 150, 86],
    [0.56, 122, 66],
    [0.7, 112, 60],
  ]
  for (const [st, f1, f2] of toms) mixInto(buf, synthKick(sr, f1, f2, 0.26, 1.3), st, sr, 0.85)
  mixInto(buf, synthSnare(sr, 0.24, 330), 0.86, sr, 0.95)
  mixInto(buf, synthKick(sr, 140, 44, 0.34, 1.6), 1.04, sr, 1.0)
  mixInto(buf, synthCrash(sr, 0.95, 331), 1.04, sr, 0.8)
  addReverb(buf, sr, 0.26, 1.5)
  return finalize(buf, sr)
})

add('Rock', 'rock-whammy-dive', 'Whammy Divebomb', 'Overdriven harmonic divebomb squeal', (sr) => {
  const n = Math.round(2.1 * sr)
  const buf = new Float32Array(n)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    const f = 1320 * Math.pow(0.14, Math.pow(u, 1.25)) * (1 + 0.015 * Math.sin(TAU * 7 * t))
    ph += (TAU * f) / sr
    const env = (1 - Math.exp(-t * 140)) * Math.exp(-Math.max(0, u - 0.5) * 3.5)
    buf[i] = (Math.sin(ph) * 0.65 + Math.sin(ph * 2) * 0.35 + Math.sin(ph * 3) * 0.2) * env
  }
  applyCabOverdrive(buf, sr, 11, 4200)
  addReverb(buf, sr, 0.3, 1.4)
  return finalize(buf, sr)
})

add('Rock', 'rock-blues-lick', 'Electric Blues Lick', 'Warm tube-amp bent pentatonic lick', (sr) => {
  const n = Math.round(2.2 * sr)
  const buf = new Float32Array(n)
  const notes: [number, number, number, number][] = [
    [0.0, 57, 0.24, 0],
    [0.24, 60, 0.22, 0.5],
    [0.46, 62, 0.42, 2.0],
    [0.92, 60, 0.2, 0],
    [1.12, 57, 0.95, 0],
  ]
  for (const [st, midi, dur, bend] of notes) {
    const off = Math.round(st * sr)
    const len = Math.round(dur * sr)
    let ph = 0
    for (let j = 0; j < len && off + j < n; j++) {
      const t = j / sr
      const u = j / len
      const semi = midi + bend * Math.min(1, u * 2.5) + (u > 0.35 ? 0.16 * Math.sin(TAU * 5.8 * t) : 0)
      ph += (TAU * mtof(semi)) / sr
      const env = (1 - Math.exp(-t * 180)) * Math.exp(-t * 2.2)
      buf[off + j] += (Math.sin(ph) * 0.7 + Math.sin(ph * 2) * 0.35 + Math.sin(ph * 3) * 0.18) * env
    }
  }
  applyCabOverdrive(buf, sr, 5.2, 3400)
  addReverb(buf, sr, 0.32, 1.3)
  return finalize(buf, sr)
})

add('Rock', 'rock-amp-feedback', 'Tube Amp Feedback', 'Guitar chord blooming into feedback', (sr) => {
  const n = Math.round(2.4 * sr)
  const buf = new Float32Array(n)
  ;[45, 52, 57].forEach((m, i) => {
    mixInto(buf, karplusString(mtof(m), 1.6, sr, 350 + i, 0.996, 0.6), i * 0.015, sr, 0.5)
  })
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    const swell = Math.pow(Math.max(0, u - 0.15) / 0.85, 1.6) * Math.exp(-Math.max(0, u - 0.78) * 9)
    buf[i] += Math.sin(TAU * (880 + 4 * Math.sin(TAU * 4.5 * t)) * t) * swell * 0.85
  }
  applyCabOverdrive(buf, sr, 8.5, 4000)
  addReverb(buf, sr, 0.32, 1.5)
  return finalize(buf, sr)
})

add('Rock', 'rock-anthem-hit', 'Rock Anthem Hit', 'Full-band chord, kick & crash entrance', (sr) => {
  const n = Math.round(2.2 * sr)
  const buf = new Float32Array(n)
  ;[40, 47, 52, 56, 59].forEach((m, i) => {
    mixInto(buf, karplusString(mtof(m), 2.1, sr, 360 + i, 0.997, 0.72), i * 0.008, sr, 0.42)
  })
  applyCabOverdrive(buf, sr, 7.2, 3900)
  mixInto(buf, synthKick(sr, 150, 45, 0.36, 1.6), 0, sr, 0.9)
  mixInto(buf, synthSnare(sr, 0.25, 365), 0.01, sr, 0.7)
  mixInto(buf, synthCrash(sr, 1.8, 366), 0.0, sr, 0.65)
  addReverb(buf, sr, 0.28, 1.5)
  return finalize(buf, sr)
})

// 5. HEAVY METAL (7 sounds)
add('Heavy Metal', 'metal-djent-chug', 'Drop-A Djent Chug', 'Tight syncopated high-gain palm mutes', (sr) => {
  const n = Math.round(2.1 * sr)
  const buf = new Float32Array(n)
  const pattern = [0.0, 0.13, 0.26, 0.48, 0.61, 0.84, 0.97, 1.1]
  pattern.forEach((st, idx) => {
    const open = idx === pattern.length - 1
    const dur = open ? 0.9 : 0.13
    ;[33, 40, 45].forEach((m, ci) => {
      mixInto(buf, karplusString(mtof(m), dur, sr, 400 + idx * 5 + ci, 0.995, 0.82, !open), st, sr, 0.5)
    })
  })
  applyCabOverdrive(buf, sr, 14, 3400, true)
  pattern.forEach((st) => mixInto(buf, synthKick(sr, 175, 48, 0.14, 2.0), st, sr, 0.65))
  mixInto(buf, synthCrash(sr, 0.95, 409), 1.1, sr, 0.45)
  return finalize(buf, sr)
})

add('Heavy Metal', 'metal-thrash-riff', 'Thrash Gallop', 'Blistering galloping metal power riff', (sr) => {
  const n = Math.round(2.2 * sr)
  const buf = new Float32Array(n)
  const seq: [number, number, boolean][] = [
    [0.0, 40, true],
    [0.14, 40, true],
    [0.21, 40, true],
    [0.28, 41, false],
    [0.52, 40, true],
    [0.66, 40, true],
    [0.73, 40, true],
    [0.8, 43, false],
    [1.06, 46, false],
    [1.26, 45, false],
    [1.46, 40, false],
  ]
  seq.forEach(([st, root, pm], idx) => {
    ;[root, root + 7].forEach((m, ci) => {
      mixInto(
        buf,
        karplusString(mtof(m), pm ? 0.12 : 0.42, sr, 420 + idx * 3 + ci, 0.996, 0.8, pm),
        st,
        sr,
        0.5,
      )
    })
  })
  applyCabOverdrive(buf, sr, 13.5, 3600, true)
  for (let t = 0; t < 1.5; t += 0.14) mixInto(buf, synthKick(sr, 165, 50, 0.12, 1.9), t, sr, 0.48)
  mixInto(buf, synthSnare(sr, 0.2, 429), 0.52, sr, 0.6)
  mixInto(buf, synthSnare(sr, 0.2, 430), 1.06, sr, 0.6)
  mixInto(buf, synthCrash(sr, 0.8, 431), 1.46, sr, 0.45)
  return finalize(buf, sr)
})

add('Heavy Metal', 'metal-pinch-harmonic', 'Pinch Harmonic', 'Screaming metal squeal with vibrato', (sr) => {
  const n = Math.round(1.9 * sr)
  const buf = new Float32Array(n)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const vib = 1 + 0.042 * Math.sin(TAU * 6.4 * t) * Math.min(1, t * 3)
    const f = 1480 * vib * (1 - 0.04 * t)
    ph += (TAU * f) / sr
    const pick = Math.sin(TAU * 370 * t) * Math.exp(-t * 35) * 0.5
    const env = (1 - Math.exp(-t * 260)) * Math.exp(-Math.max(0, t - 0.7) * 2.4)
    buf[i] = (Math.sin(ph) * 0.7 + Math.sin(ph * 2) * 0.3 + pick) * env
  }
  applyCabOverdrive(buf, sr, 15, 4500, true)
  addReverb(buf, sr, 0.24, 1.2)
  return finalize(buf, sr)
})

add('Heavy Metal', 'metal-breakdown', 'Breakdown Drop', 'Crushing sub drop & tritone slam', (sr) => {
  const n = Math.round(2.4 * sr)
  const buf = new Float32Array(n)
  // Sub drop
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    ph += (TAU * (78 * Math.exp(-t * 1.9) + 27)) / sr
    buf[i] += Math.sin(ph) * Math.exp(-t * 1.5) * 0.9
  }
  // Dissonant metal guitar tritone hits
  const gtr = new Float32Array(n)
  for (const st of [0.0, 0.58, 0.86, 1.28]) {
    ;[34, 40, 41].forEach((m, ci) => {
      mixInto(gtr, karplusString(mtof(m), 0.45, sr, 440 + ci, 0.995, 0.85), st, sr, 0.45)
    })
  }
  applyCabOverdrive(gtr, sr, 16, 3300, true)
  mixInto(buf, gtr, 0, sr, 0.8)
  mixInto(buf, synthCrash(sr, 1.3, 449), 0.0, sr, 0.65)
  mixInto(buf, synthSnare(sr, 0.24, 450), 0.58, sr, 0.75)
  mixInto(buf, synthSnare(sr, 0.24, 451), 1.28, sr, 0.8)
  return finalize(buf, sr)
})

add('Heavy Metal', 'metal-double-kick', 'Double-Kick Blast', 'Rapid-fire metal bass drum barrage', (sr) => {
  const n = Math.round(1.9 * sr)
  const buf = new Float32Array(n)
  for (let i = 0; i < 14; i++) {
    mixInto(buf, synthKick(sr, 210, 46, 0.12, 2.2), i * 0.072, sr, 0.9)
    if (i % 4 === 2) mixInto(buf, synthSnare(sr, 0.16, 460 + i, 230), i * 0.072, sr, 0.8)
  }
  mixInto(buf, synthKick(sr, 190, 42, 0.32, 2.2), 1.04, sr, 1.0)
  mixInto(buf, synthCrash(sr, 0.85, 468), 1.04, sr, 0.75)
  return finalize(buf, sr)
})

add('Heavy Metal', 'metal-doom-chord', 'Doom Metal Fuzz', 'Massive sludgy low-C fuzz wall', (sr) => {
  const n = Math.round(2.7 * sr)
  const buf = new Float32Array(n)
  ;[36, 43, 48, 51].forEach((m, i) => {
    mixInto(buf, karplusString(mtof(m), 2.6, sr, 470 + i, 0.998, 0.55), i * 0.018, sr, 0.5)
  })
  applyCabOverdrive(buf, sr, 18, 2200, true)
  addReverb(buf, sr, 0.36, 1.8)
  return finalize(buf, sr)
})

add('Heavy Metal', 'metal-shred-arpeggio', 'Neoclassical Shred', 'Blistering harmonic-minor sweep', (sr) => {
  const n = Math.round(2.0 * sr)
  const buf = new Float32Array(n)
  const sweep = [52, 55, 59, 64, 67, 71, 76, 75, 71, 67, 64, 76]
  sweep.forEach((m, idx) => {
    const last = idx === sweep.length - 1
    mixInto(buf, karplusString(mtof(m), last ? 0.9 : 0.16, sr, 480 + idx, 0.996, 0.85), idx * 0.09, sr, 0.55)
  })
  applyCabOverdrive(buf, sr, 12.5, 4200, true)
  addReverb(buf, sr, 0.25, 1.3)
  return finalize(buf, sr)
})

// 6. RAP (7 sounds)
add('Rap', 'rap-808-drop', '808 Bass Drop', 'Booming saturated TR-808 sub drop', (sr) => {
  const n = Math.round(2.1 * sr)
  const buf = new Float32Array(n)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const f = 36 + 115 * Math.exp(-t * 32) - 4 * Math.min(1, t)
    ph += (TAU * Math.max(28, f)) / sr
    const env = (1 - Math.exp(-t * 300)) * Math.exp(-t * 1.35)
    buf[i] = Math.tanh(Math.sin(ph) * 2.4) * env
  }
  mixInto(buf, synthSnare(sr, 0.16, 501, 280), 0.42, sr, 0.55)
  return finalize(buf, sr)
})

add('Rap', 'rap-trap-horn', 'Trap Airhorn', 'Classic triple-blast hype airhorn', (sr) => {
  const n = Math.round(2.2 * sr)
  const buf = new Float32Array(n)
  const bp = new Biquad()
  bp.set('peak', 1150, 1.4, sr, 6)
  const bursts: [number, number][] = [
    [0.0, 0.24],
    [0.29, 0.24],
    [0.58, 1.35],
  ]
  const detunes = [392, 396.5, 493.8, 499.2, 587.3, 594.0]
  for (const [st, dur] of bursts) {
    const off = Math.round(st * sr)
    const len = Math.round(dur * sr)
    for (let j = 0; j < len && off + j < n; j++) {
      const t = j / sr
      const droop = dur > 0.5 ? 1 - 0.06 * Math.pow(t / dur, 2) : 1
      let sum = 0
      for (let k = 0; k < detunes.length; k++) {
        const f = detunes[k] * droop
        const saw = ((f * t) % 1) * 2 - 1
        sum += saw * 0.22
      }
      const env = (1 - Math.exp(-t * 160)) * Math.min(1, (dur - t) / 0.04)
      buf[off + j] += Math.tanh(bp.tick(sum) * 2.4) * env
    }
  }
  addReverb(buf, sr, 0.3, 1.4)
  return finalize(buf, sr)
})

add('Rap', 'rap-hihat-roll', 'Trap Hi-Hat Roll', 'Triplet 32nd hi-hat roll into 808', (sr) => {
  const n = Math.round(1.9 * sr)
  const buf = new Float32Array(n)
  const times = [0, 0.14, 0.28, 0.35, 0.42, 0.466, 0.513, 0.56, 0.606, 0.653, 0.7, 0.84, 0.98]
  times.forEach((st, i) => {
    mixInto(
      buf,
      synthHat(sr, i === times.length - 1 ? 0.24 : 0.055, 520 + i, i === times.length - 1),
      st,
      sr,
      0.5 + (i / times.length) * 0.4,
    )
  })
  mixInto(buf, synthKick(sr, 155, 40, 0.75, 2.2), 0.7, sr, 1.0)
  mixInto(buf, synthSnare(sr, 0.18, 535, 260), 0.42, sr, 0.6)
  mixInto(buf, synthSnare(sr, 0.18, 536, 260), 1.12, sr, 0.75)
  return finalize(buf, sr)
})

add('Rap', 'rap-vinyl-scratch', 'DJ Vinyl Scratch', 'Turntable chirp & baby scratch', (sr) => {
  const n = Math.round(1.6 * sr)
  const buf = new Float32Array(n)
  const bp = new Biquad()
  bp.set('bp', 1350, 1.3, sr)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    // Forward-back turntable platter velocity curve
    const vel =
      t < 0.26
        ? Math.sin((t / 0.26) * Math.PI) * 2.3
        : t < 0.5
          ? -Math.sin(((t - 0.26) / 0.24) * Math.PI) * 2.1
          : t < 0.72
            ? Math.sin(((t - 0.5) / 0.22) * Math.PI) * 2.6
            : t < 1.15
              ? -Math.sin(((t - 0.72) / 0.43) * Math.PI) * 1.9
              : Math.sin(((t - 1.15) / 0.4) * Math.PI) * 1.7
    const speed = Math.abs(vel)
    ph += (TAU * (240 + 480 * speed)) / sr
    const tone = Math.sin(ph) * 0.55 + Math.sin(ph * 2.3) * 0.35 + Math.sin(ph * 4.1) * 0.22
    const gate = speed > 0.18 ? Math.min(1, (speed - 0.18) * 3) : 0
    buf[i] = Math.tanh(bp.tick(tone) * 2.1) * gate
  }
  return finalize(buf, sr)
})

add('Rap', 'rap-drill-slide', 'Drill 808 Glide', 'Sliding octave drill bass & rim', (sr) => {
  const n = Math.round(2.2 * sr)
  const buf = new Float32Array(n)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const f =
      t < 0.45
        ? 44
        : t < 0.72
          ? 44 + ((t - 0.45) / 0.27) * 54
          : t < 1.05
            ? 98 - ((t - 0.72) / 0.33) * 46
            : t < 1.4
              ? 52 + ((t - 1.05) / 0.35) * 62
              : 41
    ph += (TAU * f) / sr
    const env = (1 - Math.exp(-t * 200)) * Math.exp(-Math.max(0, t - 1.5) * 3.5)
    buf[i] = Math.tanh(Math.sin(ph) * 2.5 + Math.sin(ph * 2) * 0.55) * env
  }
  mixInto(buf, synthSnare(sr, 0.14, 550, 420), 0.48, sr, 0.7)
  mixInto(buf, synthHat(sr, 0.05, 551), 0.24, sr, 0.45)
  mixInto(buf, synthHat(sr, 0.05, 552), 0.72, sr, 0.45)
  mixInto(buf, synthSnare(sr, 0.16, 553, 420), 1.38, sr, 0.75)
  return finalize(buf, sr)
})

add('Rap', 'rap-brass-stab', 'Orchestra Hit', 'Punchy stacked hip-hop brass hit', (sr) => {
  const n = Math.round(1.6 * sr)
  const buf = new Float32Array(n)
  const chord = [48, 55, 60, 63, 67, 72] // C minor power orchestra hit
  const lp = new Biquad()
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const env = (1 - Math.exp(-t * 220)) * Math.exp(-t * 3.4)
    if (i % 32 === 0) lp.set('lp', 650 + 3800 * env, 1.0, sr)
    let sum = 0
    for (let k = 0; k < chord.length; k++) {
      const f = mtof(chord[k])
      sum += (((f * t) % 1) * 2 - 1) * 0.22 + Math.sin(TAU * f * 1.003 * t) * 0.14
    }
    buf[i] = lp.tick(sum) * env
  }
  mixInto(buf, synthKick(sr, 130, 42, 0.5, 1.9), 0, sr, 0.9)
  addReverb(buf, sr, 0.34, 1.5)
  return finalize(buf, sr)
})

add('Rap', 'rap-cash-register', 'Cash Out Cha-Ching', 'Drawer snap & shimmering twin bells', (sr) => {
  const n = Math.round(1.9 * sr)
  const buf = new Float32Array(n)
  const rand = rng(570)
  const hp = new Biquad()
  hp.set('hp', 2200, 0.9, sr)
  for (let i = 0; i < Math.round(0.22 * sr); i++) {
    const t = i / sr
    buf[i] += hp.tick(noiseSample(rand)) * Math.exp(-t * 34) * 0.75
  }
  // Twin brass register bell pings
  for (const [st, f] of [
    [0.18, 2093],
    [0.24, 2637],
  ] as [number, number][]) {
    const off = Math.round(st * sr)
    for (let j = 0; off + j < n; j++) {
      const t = j / sr
      const env = (1 - Math.exp(-t * 480)) * Math.exp(-t * 3.2)
      buf[off + j] +=
        (Math.sin(TAU * f * t) * 0.65 +
          Math.sin(TAU * f * 2.01 * t) * 0.25 +
          Math.sin(TAU * f * 3.12 * t) * 0.14 * Math.exp(-t * 9)) *
        env
    }
  }
  addReverb(buf, sr, 0.2, 1.0)
  return finalize(buf, sr)
})

// 7. HIP HOP (7 sounds)
add('Hip Hop', 'hiphop-boom-bap', 'Boom Bap Groove', 'Dusty 90s kick-snare entrance bar', (sr) => {
  const n = Math.round(2.1 * sr)
  const buf = new Float32Array(n)
  const rand = rng(601)
  // Subtle vinyl warmth
  for (let i = 0; i < n; i++) {
    if (rand() < 0.0012) buf[i] += (rand() - 0.5) * 0.28
  }
  mixInto(buf, synthKick(sr, 128, 46, 0.28, 1.7), 0.0, sr, 0.95)
  mixInto(buf, synthHat(sr, 0.06, 602), 0.25, sr, 0.45)
  mixInto(buf, synthSnare(sr, 0.22, 603, 205), 0.5, sr, 0.92)
  mixInto(buf, synthHat(sr, 0.06, 604), 0.75, sr, 0.45)
  mixInto(buf, synthKick(sr, 128, 46, 0.26, 1.7), 0.88, sr, 0.8)
  mixInto(buf, synthKick(sr, 128, 46, 0.28, 1.7), 1.06, sr, 0.95)
  mixInto(buf, synthHat(sr, 0.06, 605), 1.25, sr, 0.45)
  mixInto(buf, synthSnare(sr, 0.24, 606, 205), 1.5, sr, 0.95)
  addReverb(buf, sr, 0.14, 0.9)
  return finalize(buf, sr)
})

add('Hip Hop', 'hiphop-rhodes-chord', 'Lo-Fi Rhodes', 'Warm jazzy Maj9 electric piano', (sr) => {
  const n = Math.round(2.4 * sr)
  const buf = new Float32Array(n)
  const rand = rng(610)
  const chord = [53, 57, 60, 64, 67] // Fmaj9
  chord.forEach((m, idx) => {
    const f = mtof(m)
    const off = Math.round(idx * 0.028 * sr)
    for (let j = 0; off + j < n; j++) {
      const t = j / sr
      const trem = 0.82 + 0.18 * Math.sin(TAU * 4.2 * t)
      const tine = Math.sin(TAU * f * 7 * t) * Math.exp(-t * 26) * 0.16
      const body = Math.sin(TAU * f * t) + 0.22 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 3.5)
      buf[off + j] += (body + tine) * Math.exp(-t * 1.45) * trem * 0.26
    }
  })
  for (let i = 0; i < n; i++) {
    if (rand() < 0.0009) buf[i] += (rand() - 0.5) * 0.18
  }
  addReverb(buf, sr, 0.3, 1.4)
  return finalize(buf, sr)
})

add(
  'Hip Hop',
  'hiphop-westcoast-whine',
  'West Coast G-Funk',
  'Classic portamento G-Funk synth lead',
  (sr) => {
    const n = Math.round(2.3 * sr)
    const buf = new Float32Array(n)
    const notes: [number, number][] = [
      [0.0, 81],
      [0.35, 84],
      [0.75, 86],
      [1.15, 84],
      [1.48, 81],
    ]
    let curF = mtof(79)
    let ph = 0
    let bassPh = 0
    for (let i = 0; i < n; i++) {
      const t = i / sr
      let target = notes[0][1]
      for (const [st, m] of notes) if (t >= st) target = m
      const tf = mtof(target)
      curF += (tf - curF) * (1 - Math.exp(-1 / (sr * 0.045)))
      const vib = 1 + 0.008 * Math.sin(TAU * 6 * t)
      ph += (TAU * curF * vib) / sr
      bassPh += (TAU * mtof(t < 1.15 ? 45 : 43)) / sr
      const env = (1 - Math.exp(-t * 40)) * Math.exp(-Math.max(0, t - 1.7) * 3.5)
      buf[i] =
        (Math.sin(ph) * 0.52 + Math.sin(ph * 2) * 0.08 + Math.tanh(Math.sin(bassPh) * 1.8) * 0.42) * env
    }
    addReverb(buf, sr, 0.22, 1.1)
    return finalize(buf, sr)
  },
)

add('Hip Hop', 'hiphop-funk-bass', 'Slap Funk Bass', 'Percussive funk bassline riff', (sr) => {
  const n = Math.round(2.0 * sr)
  const buf = new Float32Array(n)
  const lp = new Biquad()
  const riff: [number, number, number][] = [
    [0.0, 40, 0.24],
    [0.28, 43, 0.2],
    [0.5, 45, 0.22],
    [0.74, 47, 0.24],
    [1.02, 52, 0.28],
    [1.36, 40, 0.52],
  ]
  for (const [st, m, dur] of riff) {
    const f = mtof(m)
    const off = Math.round(st * sr)
    const len = Math.round(dur * sr)
    for (let j = 0; j < len && off + j < n; j++) {
      const t = j / sr
      if (j % 32 === 0) lp.set('lp', 280 + 2800 * Math.exp(-t * 16), 2.4, sr)
      const saw = ((f * t) % 1) * 2 - 1
      const env = (1 - Math.exp(-t * 320)) * Math.exp(-t * 5.2)
      buf[off + j] += lp.tick(saw * 0.6 + Math.sin(TAU * f * t) * 0.65) * env
    }
  }
  return finalize(buf, sr)
})

add('Hip Hop', 'hiphop-tape-stop', 'Tape Stop', 'Warm hip-hop chord deck brake stop', (sr) => {
  const n = Math.round(1.9 * sr)
  const buf = new Float32Array(n)
  const chord = [55, 62, 65, 69, 72]
  const ph = new Float64Array(chord.length)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const speed = t < 0.62 ? 1 : Math.max(0, 1 - Math.pow((t - 0.62) / 1.12, 1.35))
    let sum = 0
    for (let k = 0; k < chord.length; k++) {
      ph[k] += (TAU * mtof(chord[k]) * speed) / sr
      sum += (Math.sin(ph[k]) * 0.65 + Math.sin(ph[k] * 2) * 0.22) * 0.26
    }
    buf[i] = sum * Math.min(1, speed * 5)
  }
  addReverb(buf, sr, 0.2, 1.0)
  return finalize(buf, sr)
})

add('Hip Hop', 'hiphop-beatbox', 'Beatbox Drop', 'Vocal percussive b-t-pf-t groove', (sr) => {
  const n = Math.round(1.8 * sr)
  const buf = new Float32Array(n)
  mixInto(buf, synthKick(sr, 165, 58, 0.16, 1.4), 0.0, sr, 0.95)
  mixInto(buf, synthHat(sr, 0.05, 650), 0.22, sr, 0.55)
  mixInto(buf, synthSnare(sr, 0.15, 651, 310), 0.44, sr, 0.85)
  mixInto(buf, synthHat(sr, 0.05, 652), 0.66, sr, 0.55)
  mixInto(buf, synthKick(sr, 165, 58, 0.15, 1.4), 0.8, sr, 0.85)
  mixInto(buf, synthKick(sr, 165, 58, 0.16, 1.4), 0.96, sr, 0.95)
  mixInto(buf, synthSnare(sr, 0.18, 653, 300), 1.24, sr, 0.92)
  return finalize(buf, sr)
})

add('Hip Hop', 'hiphop-horn-fanfare', 'Golden Era Horn', 'Jazzy brass stabs over boom-bap', (sr) => {
  const n = Math.round(2.0 * sr)
  const buf = new Float32Array(n)
  const lp = new Biquad()
  const stabs: [number, number[], number][] = [
    [0.0, [62, 65, 69], 0.24],
    [0.32, [64, 67, 71], 0.22],
    [0.62, [67, 71, 74, 77], 0.82],
  ]
  for (const [st, ch, dur] of stabs) {
    const off = Math.round(st * sr)
    const len = Math.round(dur * sr)
    for (let j = 0; j < len && off + j < n; j++) {
      const t = j / sr
      const env = (1 - Math.exp(-t * 140)) * Math.exp(-t * (dur > 0.5 ? 2.2 : 6))
      if (j % 32 === 0) lp.set('lp', 700 + 2600 * env, 1.5, sr)
      let sum = 0
      for (const m of ch) sum += (((mtof(m) * t) % 1) * 2 - 1) * 0.28
      buf[off + j] += lp.tick(sum) * env
    }
  }
  mixInto(buf, synthKick(sr, 130, 48, 0.24, 1.5), 0.0, sr, 0.75)
  mixInto(buf, synthSnare(sr, 0.2, 665, 210), 0.62, sr, 0.7)
  addReverb(buf, sr, 0.25, 1.2)
  return finalize(buf, sr)
})

// 8. CAR ENGINE (8 sounds: V12, V8, V10, Turbo, Flyby, Flat-6, Drift, Cold Start)
add(
  'Car Engine',
  'car-v12-scream',
  'V12 Supercar Rev',
  'Screaming 9,000 RPM V12 & upshift',
  renderEngine({
    dur: 2.7,
    cylinders: 12,
    rasp: 0.45,
    popAt: [1.92, 2.04, 2.18],
    rpmCurve: (u) => {
      if (u < 0.08) return 2200 + (u / 0.08) * 1600
      if (u < 0.48) return 3800 + ((u - 0.08) / 0.4) * 5100
      if (u < 0.54) return 6100 // crisp F1 paddle upshift drop
      if (u < 0.72) return 6100 + ((u - 0.54) / 0.18) * 2900
      return 9000 - ((u - 0.72) / 0.28) * 5600
    },
    seed: 701,
  }),
)

add(
  'Car Engine',
  'car-v8-muscle',
  'American V8 Muscle',
  'Deep cross-plane V8 lope & throttle roar',
  renderEngine({
    dur: 2.8,
    cylinders: 8,
    uneven: true,
    popAt: [2.05, 2.22],
    rpmCurve: (u) => {
      if (u < 0.24) return 950 + 60 * Math.sin(u * 42)
      if (u < 0.44) return 950 + Math.sin(((u - 0.24) / 0.2) * Math.PI) * 3200
      if (u < 0.56) return 1100
      if (u < 0.82) return 1100 + Math.sin(((u - 0.56) / 0.26) * Math.PI) * 4600
      return 1050 + 50 * Math.sin(u * 38)
    },
    seed: 702,
  }),
)

add(
  'Car Engine',
  'car-v10-f1',
  'V10 Formula Screamer',
  'High-pitched 14,000 RPM F1 V10 howl',
  renderEngine({
    dur: 2.6,
    cylinders: 10,
    rasp: 0.62,
    rpmCurve: (u) => {
      if (u < 0.34) return 6200 + (u / 0.34) * 7800
      if (u < 0.39) return 9800
      if (u < 0.68) return 9800 + ((u - 0.39) / 0.29) * 4400
      return 14200 - ((u - 0.68) / 0.32) * 7600
    },
    seed: 703,
  }),
)

add(
  'Car Engine',
  'car-turbo-bov',
  'Turbo Spool & BOV',
  'High-boost turbo whine & flutter blow-off',
  renderEngine({
    dur: 2.6,
    cylinders: 6,
    turbo: true,
    bovAt: [1.32, 2.02],
    rasp: 0.35,
    rpmCurve: (u) => {
      if (u < 0.48) return 2200 + (u / 0.48) * 5600
      if (u < 0.58) return 4200
      if (u < 0.76) return 4200 + ((u - 0.58) / 0.18) * 3800
      return 8000 - ((u - 0.76) / 0.24) * 4800
    },
    seed: 704,
  }),
)

add(
  'Car Engine',
  'car-v12-flyby',
  'V12 High-Speed Flyby',
  'Full-throttle V12 Doppler pass-by',
  renderEngine({
    dur: 2.7,
    cylinders: 12,
    flyby: 1.35,
    rasp: 0.48,
    rpmCurve: (u) => 6800 + u * 2100,
    seed: 705,
  }),
)

add(
  'Car Engine',
  'car-flat6-rev',
  'Flat-6 Boxer Bark',
  'Raspy metallic flat-six rev & crackles',
  renderEngine({
    dur: 2.5,
    cylinders: 6,
    rasp: 0.78,
    popAt: [1.62, 1.74, 1.85, 1.97],
    rpmCurve: (u) => {
      if (u < 0.16) return 1500
      if (u < 0.58) return 1500 + ((u - 0.16) / 0.42) * 6900
      return 8400 - ((u - 0.58) / 0.42) * 6500
    },
    seed: 706,
  }),
)

add(
  'Car Engine',
  'car-inline4-drift',
  'Turbo Drift Limiter',
  'Bouncing rev-limiter & turbo flutter',
  renderEngine({
    dur: 2.5,
    cylinders: 4,
    turbo: true,
    bovAt: [1.85],
    rasp: 0.55,
    rpmCurve: (u) => {
      if (u < 0.35) return 2600 + (u / 0.35) * 5200
      if (u < 0.74) return 7500 + (Math.sin(u * 130) > 0 ? 450 : -550) // crisp rev-limiter bounce!
      return 7400 - ((u - 0.74) / 0.26) * 4600
    },
    seed: 707,
  }),
)

add(
  'Car Engine',
  'car-v8-coldstart',
  'V8 Cold Start',
  'Starter crank into thunderous V8 bark',
  renderEngine({
    dur: 2.8,
    cylinders: 8,
    uneven: true,
    crankTime: 0.62,
    rpmCurve: (u) => {
      if (u < 0.12) return 1200 + (u / 0.12) * 2900
      if (u < 0.45) return 4100 - ((u - 0.12) / 0.33) * 2800
      return 1250 + 55 * Math.sin(u * 36)
    },
    seed: 708,
  }),
)

// 9. AIRCRAFT JET PASS OVER (6 sounds)
add(
  'Aircraft Jet',
  'jet-fighter-passover',
  'Fighter Jet Pass Over',
  'Low-altitude military jet Doppler roar',
  renderJet({
    dur: 3.1,
    passTime: 1.25,
    speed: 1.85,
    turbineStart: 3600,
    turbineEnd: 1200,
    afterburner: 1.0,
    seed: 801,
  }),
)

add(
  'Aircraft Jet',
  'jet-afterburner-flyby',
  'Afterburner Flyby',
  'Full-thrust overhead jet tear & crackle',
  renderJet({
    dur: 3.0,
    passTime: 1.12,
    speed: 2.35,
    turbineStart: 4200,
    turbineEnd: 1350,
    afterburner: 1.45,
    seed: 802,
  }),
)

add(
  'Aircraft Jet',
  'jet-sonic-boom',
  'Supersonic Boom',
  'Double N-wave shockwave & jet tail',
  renderJet({
    dur: 2.9,
    passTime: 0.65,
    speed: 2.6,
    turbineStart: 4600,
    turbineEnd: 1100,
    afterburner: 1.2,
    sonicBoom: true,
    seed: 803,
  }),
)

add(
  'Aircraft Jet',
  'jet-airliner-overhead',
  'Airliner Pass Over',
  'Deep twin-turbofan overhead jet whoosh',
  renderJet({
    dur: 3.2,
    passTime: 1.55,
    speed: 1.15,
    turbineStart: 1950,
    turbineEnd: 780,
    afterburner: 0.3,
    seed: 804,
  }),
)

add(
  'Aircraft Jet',
  'jet-turbine-spool',
  'Jet Turbine Spool',
  'Compressor whine accelerating to takeoff',
  renderJet({
    dur: 2.8,
    passTime: 1.4,
    speed: 1,
    turbineStart: 620,
    turbineEnd: 3850,
    afterburner: 0.4,
    spoolOnly: true,
    seed: 805,
  }),
)

add(
  'Aircraft Jet',
  'jet-stealth-flyby',
  'Stealth Jet Flyby',
  'Hollow low-observable airframe whoosh',
  renderJet({
    dur: 2.9,
    passTime: 1.25,
    speed: 2.0,
    turbineStart: 2700,
    turbineEnd: 920,
    afterburner: 0.75,
    stealth: true,
    seed: 806,
  }),
)

// 10. URBAN SOUNDS (7 sounds)
add('Urban', 'urban-police-siren', 'City Police Siren', 'Wail & yelp siren with street echo', (sr) => {
  const n = Math.round(2.5 * sr)
  const buf = new Float32Array(n)
  const bp = new Biquad()
  bp.set('bp', 1100, 1.1, sr)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const f =
      t < 1.25
        ? 640 + 720 * (0.5 - 0.5 * Math.cos((t / 1.25) * TAU))
        : 680 + 780 * (0.5 - 0.5 * Math.cos(((t - 1.25) / 0.31) * TAU))
    ph += (TAU * f) / sr
    const tone = Math.tanh(Math.sin(ph) * 2.1 + Math.sin(ph * 3) * 0.45)
    buf[i] = bp.tick(tone) * (1 - Math.exp(-t * 30)) * Math.min(1, (2.5 - t) / 0.15)
  }
  addReverb(buf, sr, 0.36, 1.8)
  return finalize(buf, sr)
})

add('Urban', 'urban-subway-arrive', 'Subway Arrival', 'Tunnel rumble, brake squeal & chime', (sr) => {
  const n = Math.round(2.8 * sr)
  const buf = new Float32Array(n)
  const rand = rng(902)
  const rumbleLp = new Biquad()
  rumbleLp.set('lp', 240, 0.9, sr)
  const squealBp = new Biquad()
  squealBp.set('bp', 3450, 14, sr)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    const raw = noiseSample(rand)
    const rail = rumbleLp.tick(raw) * Math.sin(Math.PI * Math.min(1, u * 1.15)) * 1.2
    const clack = Math.sin(TAU * (12 - 9 * u) * t) > 0.92 ? 0.35 * (1 - u) : 0
    const squealEnv = u > 0.35 && u < 0.78 ? Math.sin(((u - 0.35) / 0.43) * Math.PI) : 0
    const squeal = (Math.sin(TAU * (3480 - 240 * u) * t) * 0.25 + squealBp.tick(raw) * 0.55) * squealEnv
    buf[i] = rail + clack * raw * 0.4 + squeal
  }
  // Iconic metro door chime at the end
  for (const [st, f] of [
    [2.02, 784],
    [2.24, 587.33],
  ] as [number, number][]) {
    const off = Math.round(st * sr)
    for (let j = 0; off + j < n; j++) {
      const t = j / sr
      buf[off + j] += Math.sin(TAU * f * t) * Math.exp(-t * 5) * 0.48
    }
  }
  addReverb(buf, sr, 0.34, 1.7)
  return finalize(buf, sr)
})

add('Urban', 'urban-truck-horn', 'Semi-Truck Air Horn', 'Deep dual-trumpet highway blast', (sr) => {
  const n = Math.round(2.1 * sr)
  const buf = new Float32Array(n)
  const lp = new Biquad()
  lp.set('lp', 1900, 0.9, sr)
  const tones = [185, 224.5, 277.2] // Classic gritty truck interval
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const env = (1 - Math.exp(-t * 65)) * Math.exp(-Math.max(0, t - 1.2) * 3.8)
    let sum = 0
    for (const f of tones) {
      const saw = ((f * t) % 1) * 2 - 1
      sum += saw * 0.32 + Math.sin(TAU * f * t) * 0.2
    }
    buf[i] = Math.tanh(lp.tick(sum) * 2.1) * env
  }
  addReverb(buf, sr, 0.36, 1.9)
  return finalize(buf, sr)
})

add('Urban', 'urban-crosswalk', 'Metro Crosswalk', 'Crisp city pedestrian walk chirps', (sr) => {
  const n = Math.round(2.0 * sr)
  const buf = new Float32Array(n)
  const rand = rng(904)
  const cityLp = new Biquad()
  cityLp.set('lp', 420, 0.7, sr)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    buf[i] = cityLp.tick(noiseSample(rand)) * 0.16 * Math.sin(Math.PI * (i / n))
    // 4 crisp descending pedestrian chirps
    for (let k = 0; k < 4; k++) {
      const dt = t - (0.12 + k * 0.44)
      if (dt >= 0 && dt < 0.14) {
        const f = 2650 - 950 * (dt / 0.14)
        buf[i] += Math.sin(TAU * f * dt) * Math.sin((dt / 0.14) * Math.PI) * 0.52
      }
    }
  }
  addReverb(buf, sr, 0.24, 1.3)
  return finalize(buf, sr)
})

add('Urban', 'urban-helicopter', 'News Chopper Pass', 'Thumping rotor blade slap overhead', (sr) => {
  const n = Math.round(2.7 * sr)
  const buf = new Float32Array(n)
  const rand = rng(905)
  const slapLp = new Biquad()
  slapLp.set('lp', 340, 1.1, sr)
  const tailBp = new Biquad()
  tailBp.set('bp', 1200, 1.8, sr)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    const prox = Math.sin(Math.PI * u)
    const bladeHz = 11.5 - 2.2 * u
    const chop = Math.pow(0.5 + 0.5 * Math.sin(TAU * bladeHz * t), 5)
    const raw = noiseSample(rand)
    const slap = (slapLp.tick(raw) * 1.4 + Math.sin(TAU * 58 * t) * 0.65) * chop
    const turbine = (Math.sin(TAU * (880 - 140 * u) * t) * 0.12 + tailBp.tick(raw) * 0.24) * 0.7
    buf[i] = (slap + turbine) * (0.25 + 0.75 * prox)
  }
  addReverb(buf, sr, 0.26, 1.5)
  return finalize(buf, sr)
})

add('Urban', 'urban-city-traffic', 'Downtown Honk', 'Double city horn & wet street pass', (sr) => {
  const n = Math.round(2.1 * sr)
  const buf = new Float32Array(n)
  const rand = rng(906)
  const bp = new Biquad()
  const hornLp = new Biquad()
  hornLp.set('lp', 2400, 0.8, sr)
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    if (i % 32 === 0) bp.set('bp', 400 + 900 * Math.sin(Math.PI * u), 0.9, sr)
    let s = bp.tick(noiseSample(rand)) * Math.sin(Math.PI * u) * 0.55
    for (const [st, dur] of [
      [0.24, 0.2],
      [0.54, 0.42],
    ] as [number, number][]) {
      const dt = t - st
      if (dt >= 0 && dt < dur) {
        const env = (1 - Math.exp(-dt * 120)) * Math.min(1, (dur - dt) / 0.03)
        const h = (((415 * dt) % 1) * 2 - 1) * 0.45 + (((512 * dt) % 1) * 2 - 1) * 0.42
        s += hornLp.tick(h) * env * 0.75
      }
    }
    buf[i] = s
  }
  addReverb(buf, sr, 0.3, 1.5)
  return finalize(buf, sr)
})

add('Urban', 'urban-train-horn', 'Freight Train Horn', '3-chime Nathan locomotive chord', (sr) => {
  const n = Math.round(2.8 * sr)
  const buf = new Float32Array(n)
  const lp = new Biquad()
  lp.set('lp', 1800, 0.9, sr)
  const chimes = [277.18, 329.63, 440.0, 278.4] // C#4, E4, A4 classic train chord
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const u = i / n
    const doppler = 1 - 0.055 * u
    const env = (1 - Math.exp(-t * 28)) * Math.exp(-Math.max(0, t - 1.55) * 2.2)
    let sum = 0
    for (const f of chimes) {
      const freq = f * doppler
      const saw = ((freq * t) % 1) * 2 - 1
      sum += saw * 0.22 + Math.sin(TAU * freq * t) * 0.16
    }
    buf[i] = Math.tanh(lp.tick(sum) * 1.9) * env
  }
  addReverb(buf, sr, 0.45, 2.2)
  return finalize(buf, sr)
})

export const builtinSounds: readonly BuiltinSound[] = entries.map(
  ({ id, index, name, genre, description }) => ({
    id,
    index,
    name,
    genre,
    description,
  }),
)

const byId = new Map<string, SoundEntry>(entries.map((e) => [e.id, e]))
const byIndex = new Map<number, SoundEntry>(entries.map((e) => [e.index, e]))

export function findBuiltinSound(idOrIndex: string | number): BuiltinSound | undefined {
  if (typeof idOrIndex === 'number') return byIndex.get(idOrIndex)
  return byId.get(idOrIndex)
}

export function renderBuiltinSamples(idOrIndex: string | number): Float32Array {
  const entry = typeof idOrIndex === 'number' ? byIndex.get(idOrIndex) : byId.get(idOrIndex)
  if (!entry) throw Error('Unknown sound.')
  return entry.render(soundSampleRate)
}
