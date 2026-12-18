import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { createPortal } from 'react-dom'
import type { LocalVideoTrack, RemoteVideoTrack } from 'livekit-client'
import { ArrowLeftToLine, LogOut, Maximize, Minimize, Volume2, VolumeX } from 'lucide-react'

type VideoTrack = LocalVideoTrack | RemoteVideoTrack

const popoutCss = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body, #lucid-popout-root {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #090a0d;
    color: #f2f3f6;
    font-family: 'Inter Variable', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif;
    font-size: 13px;
    user-select: none;
  }
  .sp-wrap {
    position: relative;
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    background: #090a0d;
    overflow: hidden;
  }
  .sp-wrap video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: #090a0d;
  }
  .sp-empty {
    color: #a4a6b0;
    font-size: 13px;
    text-align: center;
    padding: 16px;
  }
  .sp-bar {
    position: absolute;
    left: 12px;
    right: 12px;
    display: flex;
    align-items: center;
    gap: 8px;
    transition: opacity 0.2s ease, transform 0.2s ease;
    pointer-events: none;
  }
  .sp-bar > * {
    pointer-events: auto;
  }
  .sp-top {
    top: 12px;
    justify-content: space-between;
  }
  .sp-bottom {
    bottom: 12px;
    justify-content: center;
  }
  .sp-wrap[data-idle="true"] .sp-bar {
    opacity: 0;
    pointer-events: none;
  }
  .sp-wrap[data-idle="true"] .sp-bar > * {
    pointer-events: none;
  }
  .sp-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 6px 10px;
    border-radius: 10px;
    background: rgba(14, 15, 20, 0.84);
    border: 1px solid rgba(255, 255, 255, 0.08);
    backdrop-filter: blur(10px);
    color: #f2f3f6;
    font-size: 12px;
    font-weight: 550;
    max-width: 100%;
  }
  .sp-live {
    font-size: 10px;
    font-weight: 750;
    padding: 2px 5px;
    border-radius: 4px;
    background: #df4859;
    color: #fff;
    letter-spacing: 0.04em;
  }
  .sp-stats {
    font-variant-numeric: tabular-nums;
    font-size: 11px;
    color: #cfd2dc;
  }
  .sp-paused {
    position: absolute;
    z-index: 2;
    padding: 8px 14px;
    border-radius: 10px;
    background: rgba(14, 15, 20, 0.88);
    border: 1px solid rgba(255, 196, 102, 0.32);
    color: #ffd799;
    font-size: 12px;
    font-weight: 550;
  }
  .sp-controls {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px 8px;
    border-radius: 12px;
    background: rgba(14, 15, 20, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.1);
    backdrop-filter: blur(12px);
  }
  .sp-btn {
    border: 0;
    border-radius: 8px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 10px;
    background: rgba(255, 255, 255, 0.07);
    color: #e8e9ef;
    font: inherit;
    font-size: 12px;
    font-weight: 550;
    cursor: pointer;
    white-space: nowrap;
    transition: background 0.14s, color 0.14s;
  }
  .sp-btn:hover {
    background: rgba(255, 255, 255, 0.15);
    color: #fff;
  }
  .sp-btn.muted {
    background: rgba(223, 72, 89, 0.24);
    color: #ff9aa5;
  }
  .sp-btn.danger {
    background: rgba(223, 72, 89, 0.22);
    color: #ff9aa5;
  }
  .sp-btn.danger:hover {
    background: #c93748;
    color: #fff;
  }
  .sp-btn svg {
    width: 15px;
    height: 15px;
    flex: none;
  }
  .sp-vol {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 0 6px;
    font-variant-numeric: tabular-nums;
    font-size: 12px;
    color: #d6d8e0;
  }
  .sp-vol input {
    width: 96px;
    accent-color: #b5f369;
    cursor: pointer;
  }
`

function PopoutVideo({
  track,
  local,
  streamPaused,
}: {
  track: VideoTrack
  local: boolean
  streamPaused?: boolean
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [stats, showStats] = useState('')
  useEffect(() => {
    const el = ref.current
    if (!el) return
    track.attach(el)
    const ensurePlay = () => {
      if (el.paused) void el.play().catch(() => {})
    }
    ensurePlay()
    el.addEventListener('loadedmetadata', ensurePlay)
    const mediaTrack = track.mediaStreamTrack
    mediaTrack?.addEventListener?.('unmute', ensurePlay)
    let active = true
    let previous: { bytes: number; time: number } | undefined
    async function read() {
      if (!active) return
      const report = await track.getRTCStatsReport().catch(() => undefined)
      if (!active || !report) return
      report.forEach((r) => {
        if (r.type !== (local ? 'outbound-rtp' : 'inbound-rtp') || r.kind !== 'video') return
        const bytes = local ? r.bytesSent : r.bytesReceived
        const rate =
          previous && r.timestamp > previous.time
            ? ((bytes - previous.bytes) * 8) / (r.timestamp - previous.time) / 1000
            : undefined
        previous = { bytes, time: r.timestamp }
        const width = r.frameWidth
        const height = r.frameHeight
        const next = [
          local ? 'Sending' : 'Receiving',
          width && height && width + ' × ' + height,
          r.framesPerSecond != null && Math.round(r.framesPerSecond) + ' FPS',
          rate != null && rate >= 0 && rate.toFixed(1) + ' Mbps',
          streamPaused && !local && 'Paused by network',
        ]
          .filter(Boolean)
          .join(' · ')
        showStats((prev) => (prev === next ? prev : next))
      })
    }
    const timer = window.setInterval(read, 1400)
    return () => {
      active = false
      clearInterval(timer)
      el.removeEventListener('loadedmetadata', ensurePlay)
      mediaTrack?.removeEventListener?.('unmute', ensurePlay)
      track.detach(el)
    }
  }, [track, local, streamPaused])
  useEffect(() => {
    if (!streamPaused && ref.current?.paused) void ref.current.play().catch(() => {})
  }, [streamPaused])
  return (
    <>
      <video ref={ref} autoPlay playsInline muted />
      {streamPaused && !local && <div className="sp-paused">Stream paused — waiting for bandwidth…</div>}
      {stats && (
        <div className="sp-bar sp-top" style={{ justifyContent: 'flex-end', pointerEvents: 'none' }}>
          <span className="sp-pill sp-stats">{stats}</span>
        </div>
      )}
    </>
  )
}

export function StreamPopout({
  name,
  local,
  track,
  streamPaused,
  streamVolume,
  streamMuted,
  onStreamVolume,
  onToggleStreamMute,
  onReturn,
  onLeave,
  onError,
  focusRef,
}: {
  name: string
  local: boolean
  track?: VideoTrack
  streamPaused?: boolean
  streamVolume: number
  streamMuted: boolean
  onStreamVolume: (value: number) => void
  onToggleStreamMute: () => void
  onReturn: () => void
  onLeave?: () => void
  onError: (msg: string) => void
  focusRef: MutableRefObject<(() => void) | null>
}) {
  const [mount, setMount] = useState<HTMLElement | null>(null)
  const [idle, setIdle] = useState(false)
  const [isFull, setIsFull] = useState(false)
  const winRef = useRef<Window | null>(null)
  const idleTimer = useRef<number>(0)
  const returnRef = useRef(onReturn)
  returnRef.current = onReturn
  const errorRef = useRef(onError)
  errorRef.current = onError

  useEffect(() => {
    const child = window.open(
      'about:blank',
      'lucid-stream-popout',
      'width=1080,height=640,resizable=yes,menubar=no,toolbar=no,location=no,status=no',
    )
    if (!child) {
      errorRef.current('Could not open a separate stream window.')
      returnRef.current()
      return
    }
    winRef.current = child
    focusRef.current = () => {
      if (!child.closed) child.focus()
    }
    child.document.title = name + ' · Stream — Lucid'
    const style = child.document.createElement('style')
    style.textContent = popoutCss
    child.document.head.appendChild(style)
    const root = child.document.createElement('div')
    root.id = 'lucid-popout-root'
    child.document.body.innerHTML = ''
    child.document.body.appendChild(root)
    setMount(root)

    let closedByEffect = false
    const onUnload = () => {
      if (!closedByEffect) returnRef.current()
    }
    const onFull = () => setIsFull(!!child.document.fullscreenElement)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !child.document.fullscreenElement) {
        setIdle(false)
      }
    }
    child.addEventListener('beforeunload', onUnload)
    child.document.addEventListener('fullscreenchange', onFull)
    child.addEventListener('keydown', onKey)
    const parentUnload = () => {
      if (!child.closed) child.close()
    }
    window.addEventListener('beforeunload', parentUnload)

    return () => {
      closedByEffect = true
      window.clearTimeout(idleTimer.current)
      focusRef.current = null
      window.removeEventListener('beforeunload', parentUnload)
      child.removeEventListener('beforeunload', onUnload)
      child.document.removeEventListener('fullscreenchange', onFull)
      child.removeEventListener('keydown', onKey)
      if (!child.closed) child.close()
      winRef.current = null
    }
  }, [focusRef])

  useEffect(() => {
    if (winRef.current && !winRef.current.closed) {
      winRef.current.document.title = name + ' · Stream — Lucid'
    }
  }, [name])

  function bumpActivity() {
    setIdle(false)
    window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => setIdle(true), 2400)
  }

  function toggleFullscreen() {
    const doc = winRef.current?.document
    if (!doc) return
    if (doc.fullscreenElement) void doc.exitFullscreen().catch(() => {})
    else void doc.documentElement.requestFullscreen().catch(() => {})
  }

  if (!mount) return null
  return createPortal(
    <div
      className="sp-wrap"
      data-idle={idle ? 'true' : 'false'}
      onMouseMove={bumpActivity}
      onMouseEnter={bumpActivity}
      onFocus={bumpActivity}
      onDoubleClick={toggleFullscreen}
    >
      {track ? (
        <PopoutVideo track={track} local={local} streamPaused={streamPaused} />
      ) : (
        <div className="sp-empty">Waiting for stream…</div>
      )}
      <div className="sp-bar sp-top" style={{ justifyContent: 'flex-start' }}>
        <span className="sp-pill">
          <span className="sp-live">LIVE</span>
          <span>
            {name}
            {local ? ' (you)' : ''} · Screen
          </span>
        </span>
      </div>
      <div className="sp-bar sp-bottom" onDoubleClick={(e) => e.stopPropagation()}>
        <div className="sp-controls">
          {!local && (
            <>
              <button
                type="button"
                className={'sp-btn' + (streamMuted || streamVolume === 0 ? ' muted' : '')}
                title={streamMuted ? 'Unmute stream audio' : 'Mute stream audio'}
                aria-label={streamMuted ? 'Unmute stream audio' : 'Mute stream audio'}
                onClick={onToggleStreamMute}
              >
                {streamMuted || streamVolume === 0 ? <VolumeX /> : <Volume2 />}
                {streamMuted || streamVolume === 0 ? 'Stream muted' : 'Stream audio'}
              </button>
              <label className="sp-vol" aria-label="Stream audio volume">
                <input
                  type="range"
                  min={0}
                  max={200}
                  value={streamMuted ? 0 : streamVolume}
                  aria-label="Stream volume"
                  onChange={(e) => {
                    const next = Number(e.currentTarget.value)
                    if (streamMuted && next > 0) onToggleStreamMute()
                    onStreamVolume(next)
                  }}
                />
                <span>{streamMuted ? 0 : streamVolume}%</span>
              </label>
            </>
          )}
          <button
            type="button"
            className="sp-btn"
            title={isFull ? 'Exit full screen' : 'Toggle full screen'}
            onClick={toggleFullscreen}
          >
            {isFull ? <Minimize /> : <Maximize />}
            {isFull ? 'Exit full screen' : 'Full screen'}
          </button>
          <button type="button" className="sp-btn" title="Return stream to stage" onClick={onReturn}>
            <ArrowLeftToLine />
            Return to stage
          </button>
          {!local && onLeave && (
            <button type="button" className="sp-btn danger" title="Leave stream" onClick={onLeave}>
              <LogOut />
              Leave stream
            </button>
          )}
        </div>
      </div>
    </div>,
    mount,
  )
}
