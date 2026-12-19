import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { LocalVideoTrack, RemoteVideoTrack } from 'livekit-client'
import { ArrowLeftToLine } from 'lucide-react'
import {
  type AudiencePacket,
  type AudiencePermissions,
  type AudienceStore,
  type AudienceTool,
  type TextSize,
  type TextStyle,
} from './audienceTools'
import { AudienceCanvas } from './AudienceCanvas'
import { AudiencePalette, HostAudiencePopover } from './AudienceToolbar'
import { StreamDock } from './StreamDock'
import streamDockCss from './streamDock.css?raw'
import audienceToolsCss from './audienceTools.css?raw'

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
    font-family: 'Inter Variable', 'Inter', 'Rubik Variable', 'Segoe UI', system-ui, -apple-system, sans-serif;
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
    z-index: 14;
  }
  .sp-bar > * {
    pointer-events: auto;
  }
  .sp-top {
    top: 12px;
    justify-content: flex-start;
  }
  .sp-wrap[data-idle="true"] .sp-bar,
  .sp-wrap[data-full="true"] .sp-bar {
    opacity: 0;
    pointer-events: none;
  }
  .sp-wrap[data-idle="true"] .sp-bar > *,
  .sp-wrap[data-full="true"] .sp-bar > * {
    pointer-events: none;
  }
  .sp-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 6px 10px;
    border-radius: 10px;
    background: rgba(16, 17, 21, 0.88);
    border: 1px solid rgba(181, 243, 105, 0.14);
    backdrop-filter: blur(14px);
    color: #f2f3f6;
    font-size: 12px;
    font-weight: 550;
    max-width: 100%;
  }
  .sp-live {
    font-size: 10px;
    font-weight: 750;
    padding: 2px 6px;
    border-radius: 5px;
    background: linear-gradient(135deg, #ff3b5c, #df304c);
    color: #fff;
    letter-spacing: 0.05em;
  }
  .sp-stats {
    font-variant-numeric: tabular-nums;
    font-size: 11px;
    color: #cfd2dc;
  }
  .sp-paused {
    position: absolute;
    z-index: 12;
    padding: 8px 14px;
    border-radius: 10px;
    background: rgba(14, 15, 20, 0.88);
    border: 1px solid rgba(255, 196, 102, 0.32);
    color: #ffd799;
    font-size: 12px;
    font-weight: 550;
  }
  .sp-return-btn {
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    background: rgba(20, 22, 27, 0.88);
    color: #e8e9ef;
    font: inherit;
    font-size: 12px;
    font-weight: 580;
    cursor: pointer;
    backdrop-filter: blur(14px);
    transition: background 0.15s, border-color 0.15s, color 0.15s;
  }
  .sp-return-btn:hover {
    background: rgba(181, 243, 105, 0.14);
    border-color: rgba(181, 243, 105, 0.35);
    color: #fff;
  }
  .sp-wrap .sd-shell.sd-inline {
    opacity: 1;
    transform: translateY(0);
  }
  .sp-wrap[data-idle="true"] .sd-shell.sd-inline:not(:has(.sd-popover)):not(:has(.sd-popover-host)):not(:has(.sd-audience-btn.sd-active)) {
    opacity: 0;
    pointer-events: none;
  }
`

function PopoutVideo({
  track,
  local,
  streamPaused,
  videoRef,
  onStats,
}: {
  track: VideoTrack
  local: boolean
  streamPaused?: boolean
  videoRef: RefObject<HTMLVideoElement | null>
  onStats: (stats: string) => void
}) {
  useEffect(() => {
    const el = videoRef.current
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
        onStats(next)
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
  }, [track, local, streamPaused, videoRef, onStats])
  useEffect(() => {
    if (!streamPaused && videoRef.current?.paused) void videoRef.current.play().catch(() => {})
  }, [streamPaused, videoRef])
  return (
    <>
      <video ref={videoRef} autoPlay playsInline muted />
      {streamPaused && !local && <div className="sp-paused">Stream paused — waiting for bandwidth…</div>}
    </>
  )
}

export function StreamPopout({
  hostId,
  selfId,
  selfName,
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
  onStopSharing,
  onError,
  focusRef,
  audienceStore,
  audiencePermissions,
  audienceState,
  audienceCount,
  audienceTool,
  audienceColor,
  audienceWidth,
  audienceTextStyle,
  audienceTextSize,
  onAudienceTool,
  onAudienceColor,
  onAudienceWidth,
  onAudienceTextStyle,
  onAudienceTextSize,
  onSendAudiencePacket,
  onUpdateHostPermissions,
  showDesktopOverlayToggle,
  autoOpenAudience = false,
  openPaletteToken = 0,
}: {
  hostId: string
  selfId: string
  selfName: string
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
  onStopSharing?: () => void
  onError: (msg: string) => void
  focusRef: MutableRefObject<(() => void) | null>
  audienceStore: AudienceStore
  audiencePermissions: AudiencePermissions
  audienceState: 'enabled' | 'locked' | 'disabled' | 'hidden'
  audienceCount: number
  audienceTool: AudienceTool
  audienceColor: string
  audienceWidth: number
  audienceTextStyle: TextStyle
  audienceTextSize: TextSize
  onAudienceTool: (tool: AudienceTool) => void
  onAudienceColor: (color: string) => void
  onAudienceWidth: (width: number) => void
  onAudienceTextStyle: (style: TextStyle) => void
  onAudienceTextSize: (size: TextSize) => void
  onSendAudiencePacket: (packet: AudiencePacket) => void
  onUpdateHostPermissions?: (next: AudiencePermissions) => void
  showDesktopOverlayToggle?: boolean
  autoOpenAudience?: boolean
  openPaletteToken?: number
}) {
  const [mount, setMount] = useState<HTMLElement | null>(null)
  const [idle, setIdle] = useState(false)
  const [isFull, setIsFull] = useState(false)
  const [stats, setStats] = useState('')
  const [paletteOpen, setPaletteOpen] = useState(
    () => autoOpenAudience && !local && audienceState === 'enabled',
  )
  const [hostMenuOpen, setHostMenuOpen] = useState(
    () => autoOpenAudience && local && audienceState === 'enabled',
  )
  const winRef = useRef<Window | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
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
    style.textContent = popoutCss + '\n' + streamDockCss + '\n' + audienceToolsCss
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

  useEffect(() => {
    if (audienceState !== 'enabled') {
      setPaletteOpen(false)
      setHostMenuOpen(false)
      return
    }
    if (autoOpenAudience) {
      if (local) setHostMenuOpen(true)
      else setPaletteOpen(true)
    }
  }, [autoOpenAudience, local, audienceState])

  useEffect(() => {
    if (openPaletteToken > 0 && audienceState === 'enabled') {
      setHostMenuOpen(false)
      setPaletteOpen(true)
    }
  }, [openPaletteToken, audienceState])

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

  const canAnnotate = audienceState === 'enabled' && paletteOpen
  const handleToggleAudience = () => {
    if (audienceState !== 'enabled') return
    if (local) {
      setHostMenuOpen((v) => !v)
    } else {
      setPaletteOpen((v) => !v)
    }
  }

  if (!mount) return null
  return createPortal(
    <div
      className="sp-wrap"
      data-idle={idle && !paletteOpen && !hostMenuOpen ? 'true' : 'false'}
      data-full={isFull ? 'true' : 'false'}
      onMouseMove={bumpActivity}
      onMouseEnter={bumpActivity}
      onFocus={bumpActivity}
      onDoubleClick={() => {
        if (!canAnnotate) toggleFullscreen()
      }}
    >
      {track ? (
        <PopoutVideo
          track={track}
          local={local}
          streamPaused={streamPaused}
          videoRef={videoRef}
          onStats={setStats}
        />
      ) : (
        <div className="sp-empty">Waiting for stream…</div>
      )}

      {track && (
        <AudienceCanvas
          hostId={hostId}
          isHost={local}
          selfId={selfId}
          selfName={selfName}
          store={audienceStore}
          permissions={audiencePermissions}
          active={canAnnotate}
          tool={audienceTool}
          color={audienceColor}
          width={audienceWidth}
          textStyle={audienceTextStyle}
          textSize={audienceTextSize}
          videoRef={videoRef}
          onSendPacket={onSendAudiencePacket}
        />
      )}

      <div className="sp-bar sp-top">
        <span className="sp-pill">
          <span className="sp-live">LIVE</span>
          <span>
            {name}
            {local ? ' (you)' : ''} · Screen
          </span>
          {stats && <span className="sp-stats">{stats}</span>}
        </span>
        <button type="button" className="sp-return-btn" title="Return stream to stage" onClick={onReturn}>
          <ArrowLeftToLine size={14} />
          Return to stage
        </button>
      </div>

      <StreamDock
        name={name}
        local={local}
        isFullscreen={isFull}
        isExpanded={true}
        stats={stats}
        streamVolume={streamVolume}
        streamMuted={streamMuted}
        onStreamVolume={onStreamVolume}
        onToggleStreamMute={onToggleStreamMute}
        popoutState="hidden"
        onToggleFullscreen={toggleFullscreen}
        onLeaveStream={!local ? onLeave : undefined}
        onStopSharing={local ? onStopSharing : undefined}
        audienceState={audienceState}
        audienceEnabledByHost={audiencePermissions.enabled}
        audienceOpen={local ? hostMenuOpen || paletteOpen : paletteOpen}
        activeAnnotationCount={audienceCount}
        onToggleAudience={handleToggleAudience}
        keepOpen={hostMenuOpen}
        targetDocument={winRef.current?.document}
        popover={
          local && hostMenuOpen && onUpdateHostPermissions ? (
            <HostAudiencePopover
              permissions={audiencePermissions}
              onChange={onUpdateHostPermissions}
              onOpenPalette={() => {
                setHostMenuOpen(false)
                setPaletteOpen((v) => !v)
              }}
              onClearAll={() => {
                audienceStore.applyPacket({ t: 'c', h: hostId }, selfId)
                onSendAudiencePacket({ t: 'c', h: hostId })
              }}
              paletteOpen={paletteOpen}
              activeCount={audienceCount}
              showOverlayOption={showDesktopOverlayToggle}
              onClose={() => setHostMenuOpen(false)}
            />
          ) : null
        }
      />

      {canAnnotate && (
        <AudiencePalette
          isHost={local}
          permissions={audiencePermissions}
          tool={audienceTool}
          color={audienceColor}
          width={audienceWidth}
          textStyle={audienceTextStyle}
          textSize={audienceTextSize}
          canUndo={audienceStore.getActiveItems(hostId).some((item) => item.authorId === selfId)}
          onToolChange={onAudienceTool}
          onColorChange={onAudienceColor}
          onWidthChange={onAudienceWidth}
          onTextStyleChange={onAudienceTextStyle}
          onTextSizeChange={onAudienceTextSize}
          onUndo={() => {
            const removedId = audienceStore.undoLast(hostId, selfId)
            if (removedId) onSendAudiencePacket({ t: 'd', h: hostId, id: removedId })
          }}
          onClear={() => {
            const packet: AudiencePacket = local ? { t: 'c', h: hostId } : { t: 'c', h: hostId, own: true }
            audienceStore.applyPacket(packet, selfId)
            onSendAudiencePacket(packet)
          }}
          onClose={() => setPaletteOpen(false)}
        />
      )}
    </div>,
    mount,
  )
}
