import { useLayoutEffect, useRef, useState } from 'react'
import {
  AudioLines,
  Check,
  Gamepad2,
  Leaf,
  MonitorUp,
  ScanLine,
  Settings,
  Signal,
  UserRound,
  X,
} from 'lucide-react'
import type { Server, StreamQuality } from './model'
import { StreamQualityFields, sameStream } from './StreamQualityFields'
import { localStreamQuality } from './Voice'
import './server-settings.css'

const presets = [
  { title: 'Personal', detail: 'Each member', icon: UserRound, value: null },
  {
    title: 'Data saver',
    detail: '720p · 30 FPS',
    icon: Leaf,
    value: { height: 720, fps: 30, mbps: 4, priority: 'motion' },
  },
  {
    title: 'Smooth',
    detail: '1080p · 60 FPS',
    icon: Gamepad2,
    value: { height: 1080, fps: 60, mbps: 12, priority: 'motion' },
  },
  {
    title: 'High detail',
    detail: '1440p · 60 FPS',
    icon: ScanLine,
    value: { height: 1440, fps: 60, mbps: 24, priority: 'detail' },
  },
] as const

export function voiceRates(server: Server) {
  return [32, 48, 64, 96, 128, 192, 256].slice(0, 5 + (server.boosts?.length || 0))
}

type Props = {
  server: Server
  manager: boolean
  ping: number | null
  busy: boolean
  error: string
  save: (fields: Record<string, unknown>) => void
  close: () => void
}

export default function ServerSettings({ server, manager, ping, busy, error, save, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const [local] = useState(localStreamQuality)
  const [name, rename] = useState<string>()
  const [rate, setRate] = useState<number>()
  const [share, setShare] = useState<StreamQuality | null>()
  const [all, setAll] = useState(false)
  const baseline = server.quality ?? { audioBitrate: 64, stream: null }
  const stream = share === undefined || !manager ? baseline.stream : share
  const rates = voiceRates(server)
  const bitrate = manager && rate && rates.includes(rate) ? rate : baseline.audioBitrate
  const rooms = server.channels.filter((c) => c.type === 'voice')
  const custom = rooms.filter((c) => c.usesServerBitrate === false)
  const applyAll = all && custom.length > 0
  const changes: Record<string, unknown> = {}
  if (name !== undefined && name.trim() !== server.name) changes.name = name.trim()
  if (bitrate !== baseline.audioBitrate) changes.audioBitrate = bitrate
  if (!sameStream(stream, baseline.stream)) changes.stream = stream
  if (applyAll) changes.applyToAll = true
  const dirty = Object.keys(changes).length > 0
  const preset = presets.find((p) => sameStream(stream, p.value))
  const inherited = applyAll ? rooms.length : rooms.length - custom.length
  return (
    <dialog
      ref={ref}
      className="sq-dialog"
      aria-labelledby="sq-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy && manager && dirty) save({ serverId: server.id, ...changes })
        }}
      >
        <header>
          <Settings size={20} />
          <h2 id="sq-title">Server settings</h2>
          {ping !== null && (
            <span className="sq-ping" title="Current voice server round-trip time">
              <Signal size={15} />
              {ping} ms
            </span>
          )}
          <button
            type="button"
            className="tool"
            aria-label="Close server settings"
            disabled={busy}
            onClick={close}
          >
            <X />
          </button>
        </header>
        <div className="sq-scroll">
          <fieldset disabled={busy || !manager}>
            <div className="sq-identity">
              <label>
                Server name
                <input
                  required
                  maxLength={48}
                  value={manager ? (name ?? server.name) : server.name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <span>
                {server.members.length} {server.members.length === 1 ? 'member' : 'members'} · {rooms.length}{' '}
                voice {rooms.length === 1 ? 'channel' : 'channels'}
              </span>
            </div>
            <section aria-label="Voice quality">
              <div className="sq-heading">
                <AudioLines />
                <h3>Voice quality</h3>
                <label className="sq-rate">
                  Bitrate
                  <select
                    aria-label="Voice bitrate"
                    value={bitrate}
                    onChange={(e) => setRate(Number(e.target.value))}
                  >
                    {rates.map((n) => (
                      <option key={n} value={n}>
                        {n} kbps
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p>
                {inherited === rooms.length
                  ? 'All voice channels use this bitrate. Changes take effect during calls.'
                  : inherited === 0
                    ? 'New channels will use this bitrate. Existing channels have custom settings.'
                    : inherited +
                      ' of ' +
                      rooms.length +
                      ' channels use this bitrate. Changes take effect during calls.'}
              </p>
              {custom.length > 0 && manager && (
                <label className="sq-all">
                  <input type="checkbox" checked={applyAll} onChange={(e) => setAll(e.target.checked)} />
                  Apply to all voice channels and replace{' '}
                  {custom.length === 1 ? 'one custom bitrate' : custom.length + ' custom bitrates'}
                </label>
              )}
            </section>
            <section aria-label="Screen sharing">
              <div className="sq-heading">
                <MonitorUp />
                <h3>Screen sharing</h3>
                <span>{preset?.title ?? 'Custom'}</span>
              </div>
              <div className="sq-presets" role="group" aria-label="Stream presets">
                {presets.map(({ title, detail, icon: Icon, value }) => (
                  <button
                    type="button"
                    aria-label={title}
                    aria-pressed={preset?.title === title}
                    key={title}
                    onClick={() => setShare(value)}
                  >
                    <Icon size={19} />
                    {preset?.title === title && <Check className="sq-tick" size={14} />}
                    <strong>{title}</strong>
                    <small>{detail}</small>
                  </button>
                ))}
              </div>
              <StreamQualityFields value={stream ?? local} change={setShare} />
              <p>
                {!stream
                  ? manager
                    ? 'Personal uses each member’s own settings. Adjust a value above to set a shared default.'
                    : 'Personal uses each member’s own settings. Your current values are shown above.'
                  : (stream.priority === 'motion'
                      ? 'Motion favors smooth playback.'
                      : 'Detail keeps text sharp.') + ' Members can adjust these defaults before each share.'}
              </p>
            </section>
          </fieldset>
        </div>
        {error && <div role="alert">{error}</div>}
        <footer>
          <span>
            {manager
              ? 'Stream settings apply to the next share.'
              : 'Only the owner and admins can make changes.'}
          </span>
          <button type="button" className="secondary" disabled={busy} onClick={close}>
            {manager ? 'Cancel' : 'Done'}
          </button>
          {manager && (
            <button className="primary" disabled={busy || !dirty}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          )}
        </footer>
      </form>
    </dialog>
  )
}
