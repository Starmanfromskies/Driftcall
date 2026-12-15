import { Settings2, Trash2, Hash, Volume2 } from 'lucide-react'
import type { Channel, Server } from './model'
import { voiceRates } from './ServerSettings'
import { FeatureNotice, optionLabel, useFeature } from './FeatureGate'

export function ChannelSettings({
  edited,
  server,
  me,
  manager,
  busy,
  confirming,
  confirmDelete,
  remove,
  audioSettings,
}: {
  edited: Channel
  server: Server
  me: number
  manager: boolean
  busy: boolean
  confirming: boolean
  confirmDelete: (value: boolean) => void
  remove: () => void
  audioSettings: () => void
}) {
  const lastText = edited.type === 'text' && server.channels.filter((c) => c.type === 'text').length < 2
  const highVoiceState = useFeature('audio.highBitrate')
  const currentRate = edited.usesServerBitrate ? 0 : edited.audioBitrate || 64
  return (
    <>
      {confirming && (
        <>
          <p>
            Delete <b>{(edited.type === 'text' ? '#' : '') + edited.name}</b>?{' '}
            {edited.type === 'voice'
              ? 'Anyone in it is disconnected.'
              : 'Its messages, pins and files are deleted for everyone.'}{' '}
            This can’t be undone.
          </p>
          <button type="button" className="primary danger-fill" onClick={remove}>
            <Trash2 size={17} />
            {busy ? 'Deleting…' : 'Delete channel'}
          </button>
          <button type="button" className="secondary" autoFocus onClick={() => confirmDelete(false)}>
            Cancel
          </button>
        </>
      )}

      <div hidden={confirming}>
        <div className="ch-preview">
          {edited.type === 'voice' ? <Volume2 /> : <Hash />}
          <div>
            <small>
              {server.name} · {edited.type} channel
            </small>
            <strong>{edited.name}</strong>
          </div>
        </div>
        <div className="ch-fields">
          <label>
            Channel name
            <input
              autoFocus={manager}
              name="name"
              required
              maxLength={48}
              defaultValue={edited.name}
              readOnly={!manager}
            />
          </label>
          <label>
            Topic
            <input
              name="topic"
              maxLength={240}
              placeholder={manager ? 'What is this channel for?' : 'No topic'}
              defaultValue={edited.topic}
              readOnly={!manager}
            />
          </label>
          {edited.type === 'voice' ? (
            <>
              <label>
                Voice bitrate
                <select name="audioBitrate" disabled={!manager} defaultValue={currentRate}>
                  <option value={0}>Server default · {server.quality?.audioBitrate ?? 64} kbps</option>
                  {voiceRates(server).map((rate) => {
                    const st = rate > 96 ? highVoiceState : 'enabled'
                    if (st === 'hidden' && rate !== currentRate) return null
                    return (
                      <option key={rate} value={rate} disabled={st !== 'enabled' && rate !== currentRate}>
                        {optionLabel(rate + ' kbps', st)}
                      </option>
                    )
                  })}
                </select>
              </label>
              {highVoiceState !== 'enabled' && highVoiceState !== 'hidden' && (
                <FeatureNotice state={highVoiceState} label="High voice bitrate (128–256 kbps)" />
              )}
              <p>Higher bitrates use more data for clearer voice.</p>
            </>
          ) : (
            <label>
              <input
                name="silentChannel"
                type="checkbox"
                defaultChecked={localStorage.getItem('silent:' + me + ':' + edited.id) === 'true'}
              />{' '}
              Mute desktop alerts for this channel
            </label>
          )}
        </div>
        <button className="primary">{manager || edited.type === 'text' ? 'Save changes' : 'Done'}</button>
        {edited.type === 'voice' && (
          <button className="secondary" type="button" onClick={audioSettings}>
            <Settings2 size={16} />
            Microphone and speakers
          </button>
        )}
        {manager && (
          <button
            className="secondary danger"
            type="button"
            disabled={lastText}
            onClick={() => confirmDelete(true)}
          >
            <Trash2 size={16} />
            Delete channel
          </button>
        )}
        {manager && lastText && <p className="panel-note">A server needs at least one text channel.</p>}
      </div>
    </>
  )
}
