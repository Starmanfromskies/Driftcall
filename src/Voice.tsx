import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteAudioTrack,
  type LocalAudioTrack,
  type LocalVideoTrack,
  type RemoteVideoTrack,
} from 'livekit-client'
import {
  AudioLines,
  Camera,
  CameraOff,
  Check,
  CircleAlert,
  Headphones,
  HeadphoneOff,
  LayoutGrid,
  Maximize,
  Mic,
  MicOff,
  Monitor,
  MonitorUp,
  Music2,
  PanelTop,
  PhoneOff,
  Pin,
  ScreenShareOff,
  Settings2,
  Signal,
  Volume2,
  X,
} from 'lucide-react'
import { voicePing } from './voicePing'
import { setInputVolume, setMicBitrate } from './microphone'
import { DeviceTests } from './DeviceTests'
import Soundboard from './Soundboard'
import { pictureBackground, setCameraBackground } from './cameraBackground'
import { Avatar, DisplayName } from './Avatar'
import type { User, StreamQuality } from './model'
import { StreamQualityFields } from './StreamQualityFields'
import {
  motionController,
  personalQuality,
  sameStream,
  screenEncoding,
  sharpHD,
  streamPresets,
  streamValues,
} from './streamQuality'
import './voice.css'

type VoiceStatus = { muted: boolean; deafened: boolean; sharing: boolean; connected: boolean }
type Props = {
  users: User[]
  volumes: Record<string, number>
  onVolume: (identity: string, volume: number) => void
  url: string
  token: string
  channelName: string
  topic?: string
  audioBitrate?: number
  serverStream?: StreamQuality | null
  onSpeakers: (ids: string[]) => void
  onLeave: () => void
  onStatus: (status: VoiceStatus) => void
  onPing: (ms: number | null) => void
  hidden: boolean
}
type Source = Awaited<ReturnType<typeof window.drift.sources>>[number]
type VideoTrack = LocalVideoTrack | RemoteVideoTrack

const defaults = {
  input: '',
  output: '',
  inputVolume: 100,
  outputVolume: 100,
  camera: '',
  background: '',
  denoise: true,
  pushToTalk: false,
  ...streamValues(sharpHD),
  streamVersion: 1,
  systemAudio: false,
}
type Preferences = typeof defaults
const settingsKey = 'driftcall.av'
function getPreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) || '{}')
    return { ...defaults, ...saved, ...personalQuality(saved), streamVersion: defaults.streamVersion }
  } catch {
    return defaults
  }
}
export function localStreamQuality() {
  return streamValues(getPreferences())
}
function message(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}
function micOptions(prefs: Preferences) {
  return {
    deviceId: prefs.input || 'default',
    noiseSuppression: prefs.denoise,
    echoCancellation: true,
    autoGainControl: true,
  }
}

function Sound({
  track,
  volume,
  output,
  muted,
  blocked,
}: {
  track: RemoteAudioTrack
  volume: number
  output: string
  muted: boolean
  blocked: (reason: string) => void
}) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const audio = ref.current!
    track.attach(audio)
    return () => {
      track.detach(audio)
    }
  }, [track])
  useEffect(() => {
    const el = ref.current!
    track.setVolume(muted ? 0 : volume / 100)
    el.muted = muted
    if (!muted) {
      el.play().catch((e) => {
        if (e.name === 'NotAllowedError') blocked('Click to enable voice playback.')
      })
    }
  }, [track, volume, muted, blocked])
  useEffect(() => {
    let active = true
    const audio = ref.current!
    if (audio.setSinkId)
      audio.setSinkId(output).catch(() => {
        if (!active) return
        blocked('Selected speakers unavailable. Check your audio settings.')
      })
    return () => {
      active = false
    }
  }, [track, output, blocked])
  return <audio ref={ref} autoPlay muted={muted} />
}

function Video({ track, screen, local }: { track: VideoTrack; screen: boolean; local: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [stats, showStats] = useState('')
  useEffect(() => {
    const el = ref.current!
    track.attach(el)
    let active = true
    let previous: { bytes: number; time: number } | undefined
    const adapt = motionController()
    async function read() {
      if (!active || !screen) return
      const report = await track.getRTCStatsReport().catch(() => undefined)
      if (!active || !report) return
      report.forEach((r) => {
        if (r.type !== (local ? 'outbound-rtp' : 'inbound-rtp') || r.kind !== 'video') return
        if (local && 'sender' in track && track.sender) {
          // A renegotiation can invalidate these parameters. Retry with fresh stats.
          void adapt(track.sender, r, report.get(r.mediaSourceId)?.framesPerSecond).catch(() => {})
        }
        const bytes = local ? r.bytesSent : r.bytesReceived
        const rate =
          previous && r.timestamp > previous.time
            ? ((bytes - previous.bytes) * 8) / (r.timestamp - previous.time) / 1000
            : undefined
        previous = { bytes, time: r.timestamp }
        const width = r.frameWidth
        const height = r.frameHeight
        showStats(
          [
            local ? 'Sending' : 'Receiving',
            width && height && width + ' × ' + height,
            r.framesPerSecond != null && Math.round(r.framesPerSecond) + ' FPS',
            rate != null && rate >= 0 && rate.toFixed(1) + ' Mbps',
            r.qualityLimitationReason === 'bandwidth' && 'Network limited',
            r.qualityLimitationReason === 'cpu' && 'CPU limited',
          ]
            .filter(Boolean)
            .join(' · '),
        )
      })
    }
    const timer = screen ? window.setInterval(read, 1400) : undefined
    return () => {
      active = false
      clearInterval(timer)
      track.detach(el)
    }
  }, [track, screen, local])
  return (
    <>
      <video
        ref={ref}
        autoPlay
        playsInline
        muted
        className={screen ? 'vc-display' : local ? 'vc-mirror' : ''}
      />
      {screen && stats && <span className="vc-stats">{stats}</span>}
    </>
  )
}

function Tile({
  person,
  user,
  compact,
  screen,
  local,
  focused,
  onPin,
  volume,
  onVolume,
}: {
  person: Participant
  user?: User
  compact: boolean
  screen: boolean
  local: boolean
  focused: boolean
  onPin?: () => void
  volume: number
  onVolume: (value: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [mix, setMix] = useState(false)
  const media = person.getTrackPublication(screen ? Track.Source.ScreenShare : Track.Source.Camera)
  const video = media?.videoTrack
  const name = user?.displayName || person.name || person.identity
  const profile = () => {
    if (user) {
      if (document.fullscreenElement) void document.exitFullscreen()
      window.dispatchEvent(new CustomEvent('drift-profile', { detail: user.id }))
    }
  }
  const hue = Array.from(person.identity).reduce((a, b) => (a * 31 + b.charCodeAt(0)) % 360, 20)
  const full = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void ref.current?.requestFullscreen()
  }
  return (
    <div
      ref={ref}
      className={'vc-tile' + (person.isSpeaking && !screen ? ' speaking' : '')}
      data-member-id={user?.id}
      onDoubleClick={full}
      onMouseLeave={() => setMix(false)}
    >
      {video && !media?.isMuted ? (
        <Video track={video} local={local} screen={screen} />
      ) : screen ? (
        <span className="vc-help">Waiting for stream…</span>
      ) : user ? (
        <button
          className="vc-profile"
          title={'View profile · ' + name}
          onClick={profile}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <Avatar
            user={user}
            size={compact ? 42 : 100}
            speaking={person.isSpeaking && person.isMicrophoneEnabled}
          />
        </button>
      ) : (
        <div
          className="vc-avatar"
          style={{ background: 'hsl(' + hue + ' 38% 30%)', color: 'hsl(' + hue + ' 96% 87%)' }}
        >
          {Array.from(name)[0]?.toUpperCase()}
        </div>
      )}
      <div className="vc-tag">
        {screen ? (
          <span className="vc-live">LIVE</span>
        ) : !person.isMicrophoneEnabled ? (
          <MicOff size={13} />
        ) : (
          person.isSpeaking && <AudioLines color="#b5f369" size={15} />
        )}
        <span>
          {user ? (
            <button
              className="vc-profile-name"
              title={'View profile · ' + name}
              onClick={profile}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <DisplayName user={user} />
            </button>
          ) : (
            name
          )}
          {local ? ' (you)' : ''}
          {screen ? ' · Screen' : ''}
        </span>
      </div>
      <div className="vc-tile-tools" onDoubleClick={(e) => e.stopPropagation()}>
        {!local && (
          <button title="Adjust participant volume" onClick={() => setMix(!mix)}>
            <Volume2 />
          </button>
        )}
        {onPin && (
          <button title={focused ? 'Back to grid' : 'Focus'} onClick={onPin}>
            {focused ? <LayoutGrid /> : <Pin />}
          </button>
        )}
        <button title="Toggle full screen" onClick={full}>
          <Maximize />
        </button>
      </div>
      {mix && (
        <label className="vc-mix">
          <Volume2 size={15} />
          <input
            type="range"
            min="0"
            max="100"
            value={volume}
            onChange={(e) => onVolume(Number(e.currentTarget.value))}
            aria-label="Participant volume"
          />
          {volume}%
        </label>
      )}
    </div>
  )
}

function Picker({
  values,
  serverStream: initialStream,
  close,
  share,
}: {
  values: Preferences
  serverStream?: StreamQuality | null
  close: () => void
  share: (source: Source, prefs: Preferences, temporary: boolean) => Promise<void>
}) {
  // Snapshot the initial defaults so a server edit never replaces an open selection.
  const [serverStream] = useState(initialStream)
  const [prefs, setPrefs] = useState(() => ({ ...values, ...serverStream }))
  const matchesServer = !!serverStream && sameStream(serverStream, prefs)
  const [sources, setSources] = useState<Source[] | null>(null)
  const [selection, select] = useState<Source>()
  const [windows, showWindows] = useState(true)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [seq, reload] = useState(0)
  useEffect(() => {
    let disposed = false
    setSources(null)
    setError('')
    select(undefined)
    window.drift
      .sources()
      .then((result) => {
        if (!disposed) {
          setSources(result)
          if (!result.find((s) => s.id.startsWith('window:'))) showWindows(false)
        }
      })
      .catch((e) => {
        if (!disposed) setError(message(e))
      })
    return () => {
      disposed = true
    }
  }, [seq])
  async function start() {
    if (!selection || pending) return
    setPending(true)
    setError('')
    try {
      await share(selection, prefs, !!serverStream)
    } catch (e) {
      setError(message(e))
      setPending(false)
    }
  }
  const visible = sources?.filter((s) => s.id.startsWith(windows ? 'window:' : 'screen:'))
  return (
    <div
      className="vc-shade"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) close()
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Share your screen" className="vc-panel">
        <div className="vc-line">
          <h2>Share your screen</h2>
          <button disabled={pending} title="Close" onClick={close}>
            <X />
          </button>
        </div>
        <div className="vc-line">
          <div className="vc-segment">
            <button
              disabled={pending}
              className={windows ? 'active' : ''}
              onClick={() => {
                showWindows(true)
                select(undefined)
              }}
            >
              <PanelTop /> Windows
            </button>
            <button
              disabled={pending}
              className={!windows ? 'active' : ''}
              onClick={() => {
                showWindows(false)
                select(undefined)
              }}
            >
              <Monitor /> Displays
            </button>
          </div>
          <button disabled={pending} onClick={() => reload(seq + 1)}>
            Refresh
          </button>
        </div>
        <div className="vc-sources">
          {!visible?.length && (
            <span className="vc-help">
              {sources
                ? 'No matching sources. Restore minimized windows and refresh.'
                : error || 'Finding screens…'}
            </span>
          )}
          {visible?.map((s) => (
            <button
              key={s.id}
              disabled={pending}
              title={s.name}
              className={selection?.id === s.id ? 'chosen' : ''}
              onClick={() => select(s)}
            >
              <div className="vc-thumb">{s.thumbnail && <img alt="" src={s.thumbnail} />}</div>
              <span>{s.name}</span>
              {selection?.id === s.id && <Check size={18} />}
            </button>
          ))}
        </div>
        {serverStream && (
          <div className="vc-stream-default">
            <span>
              {matchesServer ? 'Server defaults' : 'Custom quality'} · Changes apply to this share only.
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => setPrefs({ ...prefs, ...streamValues(matchesServer ? values : serverStream) })}
            >
              {matchesServer ? 'Use my settings' : 'Use server defaults'}
            </button>
          </div>
        )}
        <div className="vc-segment vc-presets" role="group" aria-label="Stream presets">
          {Object.entries(streamPresets).map(([name, value]) => (
            <button
              key={name}
              type="button"
              disabled={pending}
              aria-pressed={sameStream(value, prefs)}
              className={sameStream(value, prefs) ? 'active' : ''}
              onClick={() => setPrefs({ ...prefs, ...value })}
            >
              {name}
              <small>{value.height}p · {value.fps} FPS</small>
            </button>
          ))}
        </div>
        <StreamQualityFields
          disabled={pending}
          value={prefs}
          change={(next) => setPrefs({ ...prefs, ...next })}
        />
        <label className="vc-check">
          <input
            type="checkbox"
            disabled={pending}
            checked={prefs.systemAudio}
            onChange={(e) => setPrefs({ ...prefs, systemAudio: e.target.checked })}
          />{' '}
          Share system audio from all apps
        </label>
        <p className="vc-help">
          {prefs.systemAudio
            ? 'System audio can include this call. Turn it off if listeners hear an echo.'
            : prefs.priority === 'motion'
              ? 'Motion can reduce HD streams to 720p to keep movement smooth.'
              : 'Detail keeps text sharp by lowering the frame rate when bandwidth drops.'}
        </p>
        {error && sources && <p className="vc-error">{error}</p>}
        <button className="vc-primary" disabled={pending || !selection} onClick={start}>
          <MonitorUp />
          {pending ? 'Starting…' : 'Start streaming'}
        </button>
      </div>
    </div>
  )
}

function Settings({
  values,
  close,
  apply,
}: {
  values: Preferences
  close: () => void
  apply: (prefs: Preferences) => Promise<void>
}) {
  const [prefs, setPrefs] = useState(values)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [custom, setCustom] = useState(values.background.startsWith('data:') ? values.background : '')
  const imagePicker = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const revision = useRef(0)
  const load = useCallback(async () => {
    const request = ++revision.current
    try {
      const available = await navigator.mediaDevices.enumerateDevices()
      if (request === revision.current) setDevices(available)
    } catch (e) {
      if (request === revision.current) setError(message(e))
    }
  }, [])
  useEffect(() => {
    void load()
    navigator.mediaDevices.addEventListener('devicechange', load)
    return () => {
      revision.current++
      navigator.mediaDevices.removeEventListener('devicechange', load)
    }
  }, [load])
  const menu = (key: 'input' | 'output' | 'camera', kind: MediaDeviceKind, name: string) => (
    <label>
      {name}
      <select
        aria-label={name}
        value={prefs[key]}
        onChange={(e) => setPrefs({ ...prefs, [key]: e.target.value })}
      >
        <option value="">System default</option>
        {prefs[key] && !devices.some((d) => d.deviceId === prefs[key] && d.kind === kind) && (
          <option value={prefs[key]} disabled>
            Saved device unavailable
          </option>
        )}
        {devices
          .filter((d) => d.deviceId && d.kind === kind && d.deviceId !== 'default')
          .map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || name + ' ' + (i + 1)}
            </option>
          ))}
      </select>
    </label>
  )
  const level = (key: 'inputVolume' | 'outputVolume', label: string) => (
    <label className="vc-level">
      {label}
      <span>{prefs[key]}%</span>
      <input
        type="range"
        min="0"
        max={key === 'inputVolume' ? 150 : 100}
        value={prefs[key]}
        aria-label={label}
        onChange={(e) => setPrefs({ ...prefs, [key]: Number(e.currentTarget.value) })}
      />
    </label>
  )
  return (
    <div
      className="vc-shade"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) close()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Voice and video settings"
        className="vc-panel vc-settings"
      >
        <div className="vc-line">
          <h2>Voice &amp; video</h2>
          <button disabled={pending} title="Close" onClick={close}>
            <X />
          </button>
        </div>
        <div className="vc-device-grid">
          {menu('input', 'audioinput', 'Microphone')}
          {menu('output', 'audiooutput', 'Speakers')}
          {level('inputVolume', 'Input volume')}
          {level('outputVolume', 'Output volume')}
        </div>
        <DeviceTests
          input={prefs.input}
          output={prefs.output}
          denoise={prefs.denoise}
          inputVolume={prefs.inputVolume}
          outputVolume={prefs.outputVolume}
          refresh={load}
        />
        <div className="vc-device-grid">
          {menu('camera', 'videoinput', 'Camera')}
          <label>
            Camera background
            <div className="vc-camera-options">
              <select
                aria-label="Camera background"
                value={prefs.background ? (prefs.background === 'blur' ? 'blur' : 'picture') : ''}
                onChange={(e) => {
                  if (e.target.value === 'picture' && !custom) imagePicker.current?.click()
                  else
                    setPrefs({ ...prefs, background: e.target.value === 'picture' ? custom : e.target.value })
                }}
              >
                <option value="">None</option>
                <option value="blur">Blur</option>
                <option value="picture">{custom ? 'My image' : 'Choose image…'}</option>
              </select>
              <button
                title="Choose background image"
                type="button"
                disabled={pending}
                onClick={() => imagePicker.current?.click()}
              >
                {custom ? <img alt="Custom background" src={custom} /> : <MonitorUp />}
              </button>
            </div>
          </label>
        </div>
        <input
          hidden
          ref={imagePicker}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            e.target.value = ''
            setPending(true)
            setError('')
            try {
              const image = await pictureBackground(file)
              setCustom(image)
              setPrefs((old) => ({ ...old, background: image }))
            } catch {
              setError('Could not read the selected background image.')
            } finally {
              setPending(false)
            }
          }}
        />
        <label className="vc-check">
          <input
            type="checkbox"
            checked={prefs.denoise}
            onChange={(e) => setPrefs({ ...prefs, denoise: e.target.checked })}
          />
          Noise suppression
        </label>
        <label className="vc-check">
          <input
            type="checkbox"
            checked={prefs.pushToTalk}
            onChange={(e) => setPrefs({ ...prefs, pushToTalk: e.target.checked })}
          />
          Push to talk
        </label>
        <p className="vc-help">Hold right Ctrl to speak while Driftcall has focus.</p>
        {error && <p className="vc-error">{error}</p>}
        <button
          className="vc-primary"
          disabled={pending}
          onClick={async () => {
            setPending(true)
            try {
              if (prefs.output && prefs.output !== values.output) await new Audio().setSinkId(prefs.output)
              await apply(prefs)
            } catch (e) {
              setError(message(e))
              setPending(false)
            }
          }}
        >
          {pending ? 'Applying…' : 'Apply changes'}
        </button>
      </div>
    </div>
  )
}

export function StandaloneSettings({ onClose }: { onClose: () => void }) {
  const [values] = useState(getPreferences)
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [onClose])
  return (
    <section className="vc-call vc-standalone">
      <Settings
        values={values}
        close={onClose}
        apply={async (prefs) => {
          localStorage.setItem(settingsKey, JSON.stringify(prefs))
          onClose()
        }}
      />
    </section>
  )
}

export default function Voice({
  users,
  volumes,
  onVolume,
  url,
  token,
  channelName,
  topic,
  audioBitrate = 64,
  serverStream,
  onSpeakers,
  onLeave,
  onStatus,
  onPing,
  hidden,
}: Props) {
  const [room, setRoom] = useState<Room>()
  const [connection, setConnection] = useState(ConnectionState.Connecting)
  const [attempt, retry] = useState(0)
  const [, refresh] = useState(0)
  const [prefs, setPrefs] = useState(getPreferences)
  const [muted, setMuted] = useState(false)
  const [deafened, setDeafened] = useState(false)
  const [pressed, setPressed] = useState(false)
  const [cameraBusy, setCameraBusy] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [panel, setPanel] = useState<'picker' | 'settings' | 'soundboard' | null>(null)
  const [selectedTile, setFocus] = useState<string>()
  const [problem, setProblem] = useState('')
  const [playBlocked, setPlayBlocked] = useState(false)
  const status = useRef(onStatus)
  status.current = onStatus
  const speakerUpdate = useRef(onSpeakers)
  speakerUpdate.current = onSpeakers
  const bitRate = useRef(audioBitrate)
  bitRate.current = audioBitrate
  const local = room?.localParticipant
  const connected = connection === ConnectionState.Connected
  const sharing = !!local?.isScreenShareEnabled
  const camera = !!local?.isCameraEnabled
  const enabled = !muted && !deafened && (!prefs.pushToTalk || pressed)
  const micActive = !!local?.isMicrophoneEnabled
  const micSender = local?.getTrackPublication(Track.Source.Microphone)?.audioTrack?.sender
  const speakers =
    connected && room
      ? room.activeSpeakers
          .filter((p) => p.isMicrophoneEnabled && (p !== local || enabled))
          .map((p) => p.identity)
          .sort()
          .join(',')
      : ''
  useEffect(() => {
    speakerUpdate.current(speakers ? speakers.split(',') : [])
  }, [speakers])
  useEffect(() => () => speakerUpdate.current([]), [])

  useEffect(() => {
    if (!connected || !micSender) return
    let active = true
    void setMicBitrate(micSender, audioBitrate).catch((e) => {
      if (active) setProblem('Could not update microphone bitrate. ' + message(e))
    })
    return () => {
      active = false
    }
  }, [micSender, connected, audioBitrate])

  useEffect(() => {
    let disposed = false
    const client = new Room({ adaptiveStream: false, dynacast: true })
    const update = () => {
      if (!disposed) refresh((count) => count + 1)
    }
    const playback = () => {
      if (!disposed) setPlayBlocked(!client.canPlaybackAudio)
    }
    client
      .on(RoomEvent.ConnectionStateChanged, (state) => {
        if (disposed) return
        setConnection(state)
        if (state === ConnectionState.Disconnected) setPanel(null)
      })
      .on(RoomEvent.ParticipantConnected, update)
      .on(RoomEvent.ParticipantDisconnected, update)
      .on(RoomEvent.ParticipantNameChanged, update)
      .on(RoomEvent.TrackSubscribed, update)
      .on(RoomEvent.TrackUnsubscribed, update)
      .on(RoomEvent.TrackPublished, update)
      .on(RoomEvent.TrackUnpublished, update)
      .on(RoomEvent.LocalTrackPublished, update)
      .on(RoomEvent.LocalTrackUnpublished, update)
      .on(RoomEvent.TrackMuted, update)
      .on(RoomEvent.TrackUnmuted, update)
      .on(RoomEvent.ActiveSpeakersChanged, update)
      .on(RoomEvent.AudioPlaybackStatusChanged, playback)
    setConnection(ConnectionState.Connecting)
    setProblem('')
    setPlayBlocked(false)
    setRoom(client)
    // Defer the network operation through React's development mount/unmount pass.
    const start = window.setTimeout(async () => {
      try {
        await client.connect(url, token)
        if (!disposed) {
          update()
          playback()
        }
      } catch (e) {
        if (!disposed) {
          setConnection(ConnectionState.Disconnected)
          setProblem('Could not join voice. ' + message(e))
        }
      }
    }, 0)
    return () => {
      disposed = true
      clearTimeout(start)
      void client.dispose()
    }
  }, [url, token, attempt])

  useEffect(() => {
    status.current({ muted: !micActive || !enabled, deafened, sharing, connected })
  }, [micActive, enabled, deafened, sharing, connected])

  useEffect(() => {
    onPing(null)
    if (!room || !connected) return
    let active = true
    let timer: number
    async function sample(client: Room) {
      const ms = await voicePing(client).catch(() => null)
      if (!active) return
      onPing(ms)
      timer = window.setTimeout(() => sample(client), 2000)
    }
    void sample(room)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [room, connected, onPing])

  useEffect(() => {
    if (!prefs.pushToTalk) return
    const down = (e: KeyboardEvent) => {
      if (e.code === 'ControlRight') setPressed(true)
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'ControlRight') setPressed(false)
    }
    const blur = () => setPressed(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      setPressed(false)
    }
  }, [prefs.pushToTalk])

  // An outstanding device prompt must never publish a microphone after mute or leave.
  const pendingMic = useRef<LocalAudioTrack | null>(null)
  const micJob = useRef(Promise.resolve())
  useEffect(() => {
    if (!local || !room) return
    let cancelled = false
    if (!enabled) void pendingMic.current?.mute()
    micJob.current = micJob.current
      .then(async () => {
        if (cancelled) return
        const existing = local.getTrackPublication(Track.Source.Microphone)?.audioTrack
        if (!enabled) {
          await existing?.mute()
          return
        }
        if (!connected) return
        if (existing) {
          await setInputVolume(existing, prefs.inputVolume)
          if (cancelled) return
          await existing.unmute()
          return
        }
        const [track] = await local.createTracks({ audio: micOptions(prefs), video: false })
        if (!track) throw new Error('No microphone found.')
        if (cancelled || room.state !== ConnectionState.Connected) {
          track.stop()
          return
        }
        pendingMic.current = track as LocalAudioTrack
        try {
          await setInputVolume(track as LocalAudioTrack, prefs.inputVolume)
          if (cancelled || room.state !== ConnectionState.Connected) {
            track.stop()
            return
          }
          await local.publishTrack(track, { audioPreset: { maxBitrate: bitRate.current * 1000 } })
        } catch (e) {
          track.stop()
          throw e
        } finally {
          pendingMic.current = null
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setMuted(true)
          setProblem('Microphone unavailable. ' + message(e))
        }
      })
    return () => {
      cancelled = true
    }
  }, [local, room, enabled, connected, prefs.input, prefs.denoise, prefs.inputVolume])

  function save(next: Preferences) {
    setPrefs(next)
    try {
      localStorage.setItem(settingsKey, JSON.stringify(next))
    } catch {
      setProblem('Settings applied for this call only. Windows could not save your preferences.')
    }
  }
  async function configure(next: Preferences) {
    const mic = local?.getTrackPublication(Track.Source.Microphone)?.audioTrack
    const webcam = local?.getTrackPublication(Track.Source.Camera)?.videoTrack
    if (next.output !== prefs.output) await room?.switchActiveDevice('audiooutput', next.output)
    if (mic && next.input !== prefs.input)
      await room?.switchActiveDevice('audioinput', next.input || 'default', !!next.input)
    if (mic && next.inputVolume !== prefs.inputVolume) await setInputVolume(mic, next.inputVolume)
    if (mic && next.denoise !== prefs.denoise)
      await mic.applyConstraints({
        noiseSuppression: next.denoise,
        echoCancellation: true,
        autoGainControl: true,
      })
    if (webcam && prefs.camera !== next.camera) await webcam.setDeviceId(next.camera || 'default')
    if (webcam && next.background !== prefs.background) await setCameraBackground(webcam, next.background)
    save(next)
    setPanel(null)
  }
  async function toggleCamera() {
    if (!local || !room || cameraBusy) return
    setCameraBusy(true)
    try {
      const current = local.getTrackPublication(Track.Source.Camera)?.videoTrack
      if (current) {
        await local.unpublishTrack(current, true)
        if (camera) return
      }
      const [track] = await local.createTracks({
        audio: false,
        video: { deviceId: prefs.camera || undefined },
      })
      if (!track) throw Error('No camera found.')
      try {
        // Start segmentation before publishing so the first frame uses the selected effect.
        await setCameraBackground(track as LocalVideoTrack, prefs.background)
        if (room.state !== ConnectionState.Connected) {
          track.stop()
          return
        }
        await local.publishTrack(track)
      } catch (e) {
        track.stop()
        throw e
      }
    } catch (e) {
      setProblem('Camera unavailable. ' + message(e))
    } finally {
      setCameraBusy(false)
    }
  }
  async function share(source: Source, options: Preferences, temporary: boolean) {
    if (!room || !local || !connected) throw new Error('Connect to voice before streaming.')
    const { height, fps, systemAudio } = options
    const width = Math.round((height * 16) / 9)
    setShareBusy(true)
    try {
      await window.drift.select(source.id, systemAudio)
      if (room.state !== ConnectionState.Connected) throw new Error('Voice connection lost.')
      const h264 = RTCRtpSender.getCapabilities('video')?.codecs.some(
        (c) => c.mimeType.toLowerCase() === 'video/h264',
      )
      const pub = await local.setScreenShareEnabled(
        true,
        {
          resolution: { width, height, frameRate: fps },
          audio: systemAudio,
          systemAudio: systemAudio ? 'include' : 'exclude',
          contentHint: options.priority === 'motion' ? 'motion' : 'detail',
        },
        screenEncoding(options, !!h264),
      )
      if (!pub?.videoTrack) throw new Error('No video received. Refresh the picker and try again.')
      const screen = pub.videoTrack.mediaStreamTrack
      const loopback = local.getTrackPublication(Track.Source.ScreenShareAudio)?.audioTrack
      // Closing a shared window ends its video. Windows loopback may keep running independently.
      if (loopback) {
        const stopAudio = () => {
          if (local.getTrackPublication(Track.Source.ScreenShareAudio)?.audioTrack !== loopback) return
          loopback.stop()
          void local.unpublishTrack(loopback).catch((e) => setProblem(message(e)))
        }
        screen.addEventListener('ended', stopAudio, { once: true })
        if (screen.readyState === 'ended') stopAudio()
      } else if (systemAudio) {
        setProblem('Sharing video only. Windows did not supply system audio.')
      }
      save(temporary ? { ...prefs, systemAudio } : options)
      setPanel(null)
    } finally {
      setShareBusy(false)
    }
  }
  const toggleShare = useCallback(async () => {
    if (!local || shareBusy) return
    if (!sharing) {
      if (connected) setPanel('picker')
      return
    }
    setShareBusy(true)
    try {
      await local.setScreenShareEnabled(false)
    } catch (e) {
      setProblem('Could not stop streaming. ' + message(e))
    } finally {
      setShareBusy(false)
    }
  }, [local, shareBusy, sharing, connected])

  const toggleMute = useCallback(() => {
    if (deafened) {
      setDeafened(false)
      setMuted(false)
    } else setMuted((v) => !v)
  }, [deafened])
  const toggleDeafen = useCallback(() => setDeafened((v) => !v), [])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (!hidden && e.key === 'Escape' && !document.fullscreenElement && !shareBusy) {
        if (panel) setPanel(null)
        else setFocus('')
      }
    }
    window.addEventListener('voice-mute', toggleMute)
    window.addEventListener('voice-deafen', toggleDeafen)
    window.addEventListener('voice-share', toggleShare)
    const settings = () => {
      if (!shareBusy) setPanel('settings')
    }
    window.addEventListener('voice-settings', settings)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('voice-mute', toggleMute)
      window.removeEventListener('voice-deafen', toggleDeafen)
      window.removeEventListener('voice-share', toggleShare)
      window.removeEventListener('voice-settings', settings)
      window.removeEventListener('keydown', escape)
    }
  }, [toggleMute, toggleDeafen, toggleShare, hidden, shareBusy, panel])

  const remotes = room ? Array.from(room.remoteParticipants.values()) : []
  const people = local ? [local, ...remotes] : []
  const tiles = [
    ...people
      .filter((p) => p.isScreenShareEnabled)
      .map((person) => ({ person, screen: true, id: person.sid + '-screen' })),
    ...people.map((person) => ({ person, screen: false, id: person.sid })),
  ]
  const focus = selectedTile ?? tiles.find((t) => t.screen && t.person !== local)?.id
  const focused = tiles.length > 1 && tiles.some((t) => t.id === focus)
  if (focused) tiles.sort((a, b) => Number(b.id === focus) - Number(a.id === focus))
  const cols = tiles.length === 1 ? 1 : tiles.length <= 4 ? 2 : tiles.length <= 9 ? 3 : 4
  const disconnected = connection === ConnectionState.Disconnected
  const connecting = connection === ConnectionState.Connecting
  const label = connected
    ? 'Connected'
    : connecting
      ? 'Connecting'
      : disconnected
        ? 'Disconnected'
        : 'Reconnecting'
  return (
    <section hidden={hidden} className="vc-call" aria-label="Voice room">
      <div className="vc-head">
        <Volume2 size={19} />
        <strong title={topic || channelName}>{channelName}</strong>
        {connected && <span className="vc-help">{people.length} in voice</span>}
        {topic && (
          <span className="vc-topic" title={topic}>
            {topic}
          </span>
        )}
        <span className={'vc-status' + (connected ? '' : ' off')}>
          <Signal size={15} />
          {label}
        </span>
        <button title="Voice and video settings" onClick={() => setPanel('settings')}>
          <Settings2 />
        </button>
      </div>
      {problem && (
        <div role="alert" className="vc-alert">
          <CircleAlert size={16} />
          {problem}
          <button title="Dismiss" onClick={() => setProblem('')}>
            <X />
          </button>
        </div>
      )}
      {playBlocked && !deafened && room && (
        <div className="vc-alert">
          Voice playback paused.
          <button onClick={() => room.startAudio().catch((e) => setProblem(message(e)))}>Enable sound</button>
        </div>
      )}
      {remotes.map((p) =>
        Array.from(p.audioTrackPublications.values()).map(
          (pub) =>
            pub.audioTrack && (
              <Sound
                key={pub.trackSid}
                track={pub.audioTrack as RemoteAudioTrack}
                muted={deafened}
                volume={((volumes[p.identity] ?? 100) * prefs.outputVolume) / 100}
                output={prefs.output}
                blocked={setProblem}
              />
            ),
        ),
      )}
      {disconnected || connecting ? (
        <div className="vc-center">
          <Headphones size={38} />
          {connecting ? 'Joining voice…' : 'Voice disconnected'}
          {disconnected && <button onClick={() => retry(attempt + 1)}>Reconnect</button>}
        </div>
      ) : (
        <div
          className={'vc-stage' + (focused ? ' focus' : '')}
          style={{ '--vc-cols': cols } as React.CSSProperties}
        >
          {tiles.map((t) => (
            <Tile
              key={t.id}
              person={t.person}
              user={users.find((u) => String(u.id) === t.person.identity)}
              compact={focused && t.id !== focus}
              screen={t.screen}
              local={t.person === local}
              focused={focused && t.id === focus}
              onPin={tiles.length > 1 ? () => setFocus(t.id === focus ? '' : t.id) : undefined}
              volume={volumes[t.person.identity] ?? 100}
              onVolume={(value) => onVolume(t.person.identity, value)}
            />
          ))}
        </div>
      )}
      <div className="vc-actions">
        <button
          title={muted || deafened ? 'Unmute' : 'Mute'}
          className={muted || deafened ? 'off' : ''}
          onClick={toggleMute}
        >
          {muted || deafened ? <MicOff /> : <Mic />}
        </button>
        <button
          title={deafened ? 'Enable sound' : 'Deafen'}
          className={deafened ? 'off' : ''}
          onClick={toggleDeafen}
        >
          {deafened ? <HeadphoneOff /> : <Headphones />}
        </button>
        <button
          title={camera ? 'Turn camera off' : 'Turn camera on'}
          className={camera ? 'on' : ''}
          disabled={cameraBusy || (!connected && !camera)}
          onClick={toggleCamera}
        >
          {camera ? <Camera /> : <CameraOff />}
        </button>
        <button title="Soundboard" disabled={!connected} onClick={() => setPanel('soundboard')}>
          <Music2 />
        </button>
        <button
          className={sharing ? 'off' : 'share'}
          disabled={shareBusy || (!connected && !sharing)}
          onClick={toggleShare}
        >
          {sharing ? <ScreenShareOff /> : <MonitorUp />}
          {sharing ? 'Stop sharing' : 'Share screen'}
        </button>
        <button className="end" title="Leave voice" onClick={onLeave}>
          <PhoneOff />
        </button>
      </div>
      {prefs.pushToTalk && (
        <div className={'vc-label' + (enabled && micActive ? ' on' : '')}>
          {muted || deafened
            ? 'Microphone muted'
            : pressed && micActive
              ? 'Speaking'
              : 'Hold right Ctrl to talk'}
        </div>
      )}
      {panel === 'picker' && (
        <Picker values={prefs} serverStream={serverStream} close={() => setPanel(null)} share={share} />
      )}
      {panel === 'settings' && !hidden && (
        <Settings values={prefs} close={() => setPanel(null)} apply={configure} />
      )}
      {room && local?.identity && !disconnected && !connecting && (
        <Soundboard
          room={room}
          output={{ deafened, output: prefs.output, outputVolume: prefs.outputVolume, volumes }}
          open={panel === 'soundboard' && !hidden}
          close={() => setPanel(null)}
          onError={setProblem}
        />
      )}
    </section>
  )
}
