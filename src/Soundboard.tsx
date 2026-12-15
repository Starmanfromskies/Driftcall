import { useEffect, useRef, useState } from 'react'
import { AudioLines, Headphones, Music2, Trash2, Upload, X } from 'lucide-react'
import type { Room } from 'livekit-client'
import { FeatureGuard, useFeature } from './FeatureGate'

// Each built-in cue sends a single index. User clips are mono PCM samples
// so the receiving client never needs to open a shared file or URL.
const topic = 'driftcall.sounds.v1'
const sampleRate = 16000
const clipSeconds = 5
const cues = [
  { name: 'Level up', notes: [392, 494, 587, 784, 988, 1175], speed: 0.078 },
  { name: 'Knock knock', notes: [130, 130, 0, 180], speed: 0.14 },
  { name: 'Ta-da', notes: [392, 392, 392, 523], speed: 0.115 },
  { name: 'Game over', notes: [330, 311, 294, 277, 196], speed: 0.17 },
  { name: 'Magic', notes: [1047, 1319, 1568, 1976, 1568, 1319, 1568, 2093], speed: 0.068 },
  { name: 'Bubbles', notes: [392, 784, 494, 988, 659, 1319], speed: 0.085 },
  { name: 'Doorbell', notes: [659, 0, 523], speed: 0.22 },
  { name: 'Arcade', notes: [196, 392, 294, 588, 440, 880, 588, 1176], speed: 0.073 },
]
type Clip = { id: string; name: string; bytes: Uint8Array; added?: number }
const factory: Clip[] = cues.map(({ name }, i) => ({ id: 'cue-' + i, name, bytes: new Uint8Array([i]) }))
type Output = { deafened: boolean; output: string; outputVolume: number; volumes: Record<string, number> }

function audioBuffer(ctx: AudioContext, bytes: Uint8Array) {
  if (bytes.length === 1) {
    const cue = cues[bytes[0]]
    if (!cue) throw Error('Unknown sound.')
    const { notes, speed } = cue
    const buffer = ctx.createBuffer(1, (notes.length * speed + 0.45) * sampleRate, sampleRate)
    const data = buffer.getChannelData(0)
    notes.forEach((f, i) => {
      for (let j = 0; j < 0.45 * sampleRate; j++) {
        const t = j / sampleRate
        const phase = 2 * Math.PI * f * t
        const env = Math.min(1, t * 160) * Math.exp(-t * (f <= 180 ? 50 : 14))
        data[Math.round(i * speed * sampleRate) + j] +=
          0.28 * env * (Math.sin(phase) + 0.25 * Math.sin(2 * phase))
      }
    })
    return buffer
  }
  const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2)
  const buffer = ctx.createBuffer(1, samples.length, sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = samples[i] / 32768
  return buffer
}

async function importClip(file: File): Promise<Clip> {
  const ctx = new OfflineAudioContext(1, 1, sampleRate)
  const decoded = await ctx.decodeAudioData(await file.arrayBuffer())
  const mono = new Int16Array(Math.min(decoded.length, clipSeconds * sampleRate))
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i))
  for (let i = 0; i < mono.length; i++) {
    const sample = channels.reduce((total, x) => total + x[i], 0) / channels.length
    const fade = Math.min(1, (mono.length - i) / 300)
    mono[i] = 32767 * Math.max(-1, Math.min(1, sample)) * fade
  }
  return {
    id: crypto.randomUUID(),
    name: file.name.replace(/\.[^.]+$/, '') || 'My sound',
    added: Date.now(),
    bytes: new Uint8Array(mono.buffer),
  }
}

async function library(user: string, change?: Clip | string): Promise<Clip[]> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('driftcall.sounds.' + user, 1)
    req.onerror = () => reject(req.error)
    req.onupgradeneeded = () => req.result.createObjectStore('clips', { keyPath: 'id' })
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction('clips', change ? 'readwrite' : 'readonly')
      const store = tx.objectStore('clips')
      if (typeof change === 'string') store.delete(change)
      else if (change) store.put(change)
      const items = store.getAll()
      // Keep newly imported clips in view when the board is scrollable.
      tx.oncomplete = () => resolve([...items.result.sort((a, b) => b.added - a.added), ...factory])
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  })
}

export default function Soundboard({
  room,
  output,
  close,
  open,
  onError,
}: {
  room: Room
  output: Output
  close: () => void
  open: boolean
  onError: (err: string) => void
}) {
  const me = room.localParticipant.identity
  const soundboardState = useFeature('audio.soundboard')
  const customSoundsState = useFeature('audio.customSounds')
  const allowEntrance = soundboardState === 'enabled' && customSoundsState === 'enabled'
  const key = 'driftcall.entrance.' + me
  const [entrance, select] = useState(() => localStorage.getItem(key) || '')
  const [sounds, setSounds] = useState(factory)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [notice, announce] = useState<{ label: string }>()
  const picker = useRef<HTMLInputElement>(null)
  const playing = useRef(new Map<string, { ctx: AudioContext; gain: GainNode }>())
  const mix = useRef(output)
  mix.current = output
  const volume = (id: string) =>
    mix.current.deafened
      ? 0
      : Math.min(2, (mix.current.outputVolume * (mix.current.volumes[id] ?? 100)) / 10000)
  useEffect(() => {
    playing.current.forEach(({ gain }, id) => (gain.gain.value = volume(id)))
  }, [output.outputVolume, output.volumes, output.deafened])
  useEffect(() => {
    const active = playing.current
    return () => {
      active.forEach(({ ctx }) => void ctx.close())
      active.clear()
    }
  }, [room, output.output])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => announce(undefined), 2400)
    return () => clearTimeout(timer)
  }, [notice])

  async function play(id: string, bytes: Uint8Array) {
    if (!volume(id)) return
    const ctx = new AudioContext()
    const gain = ctx.createGain()
    const active = playing.current
    const previous = active.get(id)
    active.set(id, { ctx, gain })
    if (previous) void previous.ctx.close()
    function finish() {
      if (active.get(id)?.ctx === ctx) {
        active.delete(id)
        void ctx.close()
      }
    }
    try {
      if (mix.current.output)
        await (ctx as AudioContext & { setSinkId: (id: string) => Promise<void> }).setSinkId(
          mix.current.output,
        )
      if (active.get(id)?.ctx !== ctx) return
      const source = ctx.createBufferSource()
      source.buffer = audioBuffer(ctx, bytes)
      gain.gain.value = volume(id)
      source.connect(gain).connect(ctx.destination)
      source.onended = finish
      source.start()
    } catch {
      finish()
      onError('Could not play a sound. Check your selected speakers.')
    }
  }
  async function share(clip: Clip) {
    const send = room.localParticipant.sendBytes(clip.bytes, { topic, name: clip.name })
    void play(me, clip.bytes)
    await send
    announce({ label: 'You played ' + clip.name })
  }
  useEffect(() => {
    let active = true
    room.registerByteStreamHandler(topic, async (reader, { identity }) => {
      try {
        const chunks: Uint8Array[] = []
        let length = 0
        for await (const part of reader) {
          length += part.length
          if (!active || length > sampleRate * clipSeconds * 2) return
          chunks.push(part)
        }
        if (!active || !length || (length !== 1 && length % 2 !== 0)) return
        const sender = room.remoteParticipants.get(identity)
        if (!sender || !volume(identity)) return
        const bytes = new Uint8Array(length)
        let offset = 0
        for (const part of chunks) {
          bytes.set(part, offset)
          offset += part.length
        }
        announce({ label: (sender.name || identity) + ' played ' + reader.info.name })
        await play(identity, bytes)
      } catch {
        if (active) onError('Sound interrupted during transfer.')
      }
    })
    library(me)
      .then((items) => {
        if (!active) return
        setSounds(items)
        const sound = allowEntrance ? items.find((c) => c.id === localStorage.getItem(key)) : undefined
        if (sound) void share(sound).catch(() => onError('Could not send your entrance sound.'))
      })
      .catch(() => {
        if (active) setError('Could not load custom sounds on this PC.')
      })
    return () => {
      active = false
      room.unregisterByteStreamHandler(topic)
    }
  }, [room, me, key])

  function choose(id: string) {
    localStorage.setItem(key, id)
    select(id)
  }
  async function change(input: File | string) {
    setPending(true)
    setError('')
    try {
      const updated = await library(me, typeof input === 'string' ? input : await importClip(input))
      setSounds(updated)
      if (input === entrance) choose('')
    } catch {
      setError('Could not update your soundboard. Try another audio file.')
    } finally {
      setPending(false)
    }
  }
  return (
    <>
      {notice && (
        <span className="vc-sound-notice" role="status">
          <AudioLines size={17} />
          {notice.label}
        </span>
      )}
      {open && (
        <div
          className="vc-shade"
          onClick={(e) => {
            if (e.target === e.currentTarget) close()
          }}
        >
          <div role="dialog" aria-modal="true" aria-label="Soundboard" className="vc-panel vc-soundboard">
            <div className="vc-line">
              <h2>Soundboard</h2>
              <button title="Close" onClick={close}>
                <X />
              </button>
            </div>
            <p className="vc-help">
              Play for everyone in this call, or use the headphones to preview privately.
            </p>
            <div className="vc-clips">
              {sounds.map((clip) => (
                <div key={clip.id}>
                  <button
                    title={'Play ' + clip.name + ' for everyone'}
                    onClick={() => {
                      setError('')
                      void share(clip).catch(() => setError('Could not send this sound.'))
                    }}
                  >
                    {clip.added ? <Music2 /> : <AudioLines />}
                    <span>{clip.name}</span>
                  </button>
                  <button title={'Preview ' + clip.name} onClick={() => void play(me, clip.bytes)}>
                    <Headphones />
                  </button>
                  {clip.added && (
                    <button title={'Remove ' + clip.name} disabled={pending} onClick={() => change(clip.id)}>
                      <Trash2 />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <input
              hidden
              type="file"
              ref={picker}
              accept="audio/*"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void change(file)
                e.target.value = ''
              }}
            />
            <FeatureGuard state={customSoundsState} label="Custom soundboard and entrance sounds">
              <div className="vc-line">
                <button className="vc-add-sound" disabled={pending} onClick={() => picker.current?.click()}>
                  <Upload />
                  {pending ? 'Saving…' : 'Add sound'}
                </button>
                <span className="vc-help">Uses the first {clipSeconds} seconds of your audio file.</span>
              </div>
              <label>
                Entrance sound
                <select aria-label="Entrance sound" value={entrance} onChange={(e) => choose(e.target.value)}>
                  <option value="">None</option>
                  {sounds.map((clip) => (
                    <option key={clip.id} value={clip.id}>
                      {clip.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="vc-help">
                Everyone hears this when you join a call from this PC, even when your mic is muted.
              </p>
            </FeatureGuard>
            {error && (
              <p role="alert" className="vc-error">
                {error}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
