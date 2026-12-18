// A short mallet attack and a softer, slightly detuned overtone. Times are in seconds.
type Note = [start: number, frequency: number, length: number, level?: number, bend?: number]
export const cueNames = {
  join: 'Join voice',
  leave: 'Leave voice',
  arrive: 'Member joined voice',
  depart: 'Member left voice',
  mute: 'Microphone off',
  unmute: 'Microphone on',
  deafen: 'Sound off',
  undeafen: 'Sound on',
  stream: 'Stream started',
  stopStream: 'Stream ended',
  camera: 'Camera on',
  stopCamera: 'Camera off',
  incoming: 'Incoming call',
  outgoing: 'Outgoing call',
  lost: 'Connection lost',
  message: 'New message',
  mention: 'Mention or reply',
  invite: 'Voice invitation',
  member: 'New server member',
  friend: 'Friend request',
}
export type Cue = keyof typeof cueNames
export const sampleRate = 32000
const scores: Record<Cue, Note[]> = {
  join: [
    [0, 392, 0.29],
    [0.1, 587.33, 0.38, 0.84],
  ],
  leave: [
    [0, 493.88, 0.25, 0.86],
    [0.1, 329.63, 0.34],
  ],
  arrive: [
    [0, 523.25, 0.19, 0.68],
    [0.075, 659.25, 0.27, 0.61],
  ],
  depart: [
    [0, 523.25, 0.19, 0.61],
    [0.075, 392, 0.27, 0.68],
  ],
  mute: [
    [0, 329.63, 0.16, 0.95, 0.22],
    [0.053, 261.63, 0.17, 0.65],
  ],
  unmute: [
    [0, 392, 0.16, 0.8, -0.19],
    [0.053, 523.25, 0.2, 0.75],
  ],
  deafen: [
    [0, 392, 0.21],
    [0.08, 293.66, 0.22],
    [0.16, 196, 0.32],
  ],
  undeafen: [
    [0, 293.66, 0.21],
    [0.08, 392, 0.22],
    [0.16, 587.33, 0.32, 0.78],
  ],
  stream: [
    [0, 329.63, 0.36],
    [0.08, 493.88, 0.38, 0.82],
    [0.16, 739.99, 0.46, 0.65],
  ],
  stopStream: [
    [0, 659.25, 0.27, 0.62],
    [0.08, 493.88, 0.29, 0.78],
    [0.16, 329.63, 0.34],
  ],
  camera: [
    [0, 587.33, 0.17, 0.7, -0.24],
    [0.06, 783.99, 0.2, 0.5],
  ],
  stopCamera: [
    [0, 587.33, 0.16, 0.6],
    [0.06, 440, 0.19, 0.72, 0.12],
  ],
  incoming: [
    [0, 523.25, 0.5],
    [0.14, 659.25, 0.54, 0.9],
    [0.31, 783.99, 0.57, 0.79],
    [0.65, 659.25, 0.68, 0.84],
  ],
  outgoing: [
    [0, 329.63, 0.58, 0.78],
    [0, 493.88, 0.56, 0.42],
    [0.43, 392, 0.64, 0.75],
    [0.43, 587.33, 0.57, 0.36],
  ],
  lost: [
    [0, 440, 0.24, 0.82],
    [0.16, 329.63, 0.24, 0.78],
    [0.36, 293.66, 0.36, 0.75],
  ],
  message: [
    [0, 739.99, 0.26, 0.6, -0.15],
    [0.06, 987.77, 0.23, 0.36],
  ],
  mention: [
    [0, 659.25, 0.22, 0.72],
    [0.075, 880, 0.24, 0.68],
    [0.155, 1174.66, 0.32, 0.56],
  ],
  invite: [
    [0, 440, 0.28, 0.7],
    [0.085, 554.37, 0.3, 0.66],
    [0.17, 659.25, 0.38, 0.62],
  ],
  member: [
    [0, 392, 0.35, 0.72],
    [0.1, 523.25, 0.37, 0.65],
    [0.19, 659.25, 0.34, 0.55],
  ],
  friend: [
    [0, 493.88, 0.31, 0.75],
    [0.11, 739.99, 0.41, 0.61],
  ],
}

const renderedCues = new Map<Cue, Float32Array<ArrayBuffer>>()

export function renderCue(cue: Cue) {
  const cached = renderedCues.get(cue)
  if (cached) return cached
  const notes = scores[cue]
  const duration = Math.max(...notes.map(([start, , length]) => start + length))
  const samples = new Float32Array(Math.ceil((duration + 0.085) * sampleRate))
  for (const [start, frequency, length, level = 1, bend = 0] of notes) {
    const offset = Math.round(start * sampleRate)
    for (let i = 0; i < length * sampleRate; i++) {
      const t = i / sampleRate
      const phase = 2 * Math.PI * frequency * (t + bend * 0.028 * (1 - Math.exp(-t / 0.028)))
      const body = Math.sin(phase) + 0.17 * Math.exp(-19 * t) * Math.sin(phase * 2.003)
      const envelope =
        (1 - Math.exp(-t / 0.006)) * Math.exp((-5.3 * t) / length) * Math.min(1, (length - t) / 0.025)
      const value = 0.32 * level * body * envelope
      samples[offset + i] += value
      samples[offset + i + 2560] += 0.075 * value
    }
  }
  renderedCues.set(cue, samples)
  return samples
}

export type CallSnapshot = {
  muted: boolean
  deafened: boolean
  sharing: boolean
  camera: boolean
  members: string[]
  streams: string[]
}

// Compare LiveKit snapshots, not individual tracks. A screen with audio is one stream.
export function callCue(old: CallSnapshot, next: CallSnapshot): Cue | undefined {
  if (old.deafened !== next.deafened) return next.deafened ? 'deafen' : 'undeafen'
  if (next.deafened) return
  if (old.muted !== next.muted) return next.muted ? 'mute' : 'unmute'
  if (old.sharing !== next.sharing) return next.sharing ? 'stream' : 'stopStream'
  if (old.camera !== next.camera) return next.camera ? 'camera' : 'stopCamera'
  if (next.members.some((id) => !old.members.includes(id))) return 'arrive'
  if (old.members.some((id) => !next.members.includes(id))) return 'depart'
  if (next.streams.some((id) => !old.streams.includes(id))) return 'stream'
  if (old.streams.some((id) => !next.streams.includes(id))) return 'stopStream'
}
