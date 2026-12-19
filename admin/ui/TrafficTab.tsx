import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileText,
  HardDrive,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
} from 'lucide-react'

export type TrafficRange = 'today' | '7d' | 'month' | '30d' | 'all'

export type TrafficBucket = {
  rx: number
  tx: number
  total: number
  chatRx: number
  chatTx: number
  filesRx: number
  filesTx: number
  updatesRx: number
  updatesTx: number
  relayRx: number
  relayTx: number
  mediaRx: number
  mediaTx: number
  hostRx: number
  hostTx: number
}

export type TrafficServer = {
  kind: 'core' | 'node'
  id: number
  key: string
  name: string
  host: string
  region: string
  online: boolean
  primary: boolean
  period: TrafficBucket
  lifetime: TrafficBucket
  updatedAt: number
  resetAt: number
}

export type TrafficDayServer = {
  rx: number
  tx: number
  total: number
  chat: number
  files: number
  updates: number
  relay: number
  media: number
  hostRx: number
  hostTx: number
}

export type TrafficDay = TrafficDayServer & {
  day: string
  byServer?: Record<string, TrafficDayServer>
}

export type TrafficUser = {
  userId: number
  username: string
  displayName: string
  roleId?: string
  rx: number
  tx: number
  total: number
  chatRx: number
  chatTx: number
  filesRx: number
  filesTx: number
  mediaRx: number
  mediaTx: number
  updatedAt: number
}

export type TrafficReport = {
  range: TrafficRange
  generatedAt: number
  totals: TrafficBucket
  servers: TrafficServer[]
  daily: TrafficDay[]
  users: TrafficUser[]
}

export type TrafficResetTarget = {
  kind: 'core' | 'node' | 'all'
  id?: number
  label: string
}

type Props = {
  report: TrafficReport | null
  range: TrafficRange
  busy: boolean
  unsupported: boolean
  onRangeChange: (range: TrafficRange) => void
  onRefresh: () => void
  onReset: (target: TrafficResetTarget) => void
  onUpgradeCore?: () => void
}

const RANGES: { id: TrafficRange; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: 'month', label: 'This month' },
  { id: '30d', label: '30 days' },
  { id: 'all', label: 'All time' },
]

const CATEGORIES = [
  { id: 'media', label: 'Media', color: '#58eb8c' },
  { id: 'updates', label: 'Updates', color: '#60a5fa' },
  { id: 'files', label: 'Files', color: '#a78bfa' },
  { id: 'chat', label: 'Chat', color: '#fbbf24' },
  { id: 'relay', label: 'Relay', color: '#2dd4bf' },
] as const

const EMPTY_BUCKET: TrafficBucket = {
  rx: 0,
  tx: 0,
  total: 0,
  chatRx: 0,
  chatTx: 0,
  filesRx: 0,
  filesTx: 0,
  updatesRx: 0,
  updatesTx: 0,
  relayRx: 0,
  relayTx: 0,
  mediaRx: 0,
  mediaTx: 0,
  hostRx: 0,
  hostTx: 0,
}

export function formatTrafficBytes(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return '0 B'
  if (value >= 1e12) return (value / 1e12).toFixed(2) + ' TB'
  if (value >= 1e9) return (value / 1e9).toFixed(2) + ' GB'
  if (value >= 1e6) return (value / 1e6).toFixed(1) + ' MB'
  if (value >= 1e3) return (value / 1e3).toFixed(1) + ' KB'
  return Math.round(value) + ' B'
}

function formatDayShort(day: string): string {
  const parts = day.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return day
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

function formatDateTime(ts: number | undefined): string {
  if (!ts) return '—'
  return new Date(ts).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function serverRoleLabel(s: TrafficServer): string {
  if (s.kind === 'core') return s.primary ? 'Primary core' : 'Failover core'
  return 'Bridge / Media'
}

function categoryBreakdown(b: TrafficBucket) {
  return {
    media: (b.mediaRx || 0) + (b.mediaTx || 0),
    updates: (b.updatesRx || 0) + (b.updatesTx || 0),
    files: (b.filesRx || 0) + (b.filesTx || 0),
    chat: (b.chatRx || 0) + (b.chatTx || 0),
    relay: (b.relayRx || 0) + (b.relayTx || 0),
    host: (b.hostRx || 0) + (b.hostTx || 0),
  }
}

export function TrafficTab({
  report,
  range,
  busy,
  unsupported,
  onRangeChange,
  onRefresh,
  onReset,
  onUpgradeCore,
}: Props) {
  const [selectedServerKey, setSelectedServerKey] = useState<string>('all')
  const [activeDayKey, setActiveDayKey] = useState<string>('')
  const [userQuery, setUserQuery] = useState('')

  const servers = report?.servers ?? []

  useEffect(() => {
    if (selectedServerKey !== 'all' && !servers.some((s) => s.key === selectedServerKey)) {
      setSelectedServerKey('all')
    }
  }, [servers, selectedServerKey])

  const selectedServer = useMemo(
    () => (selectedServerKey === 'all' ? null : servers.find((s) => s.key === selectedServerKey) ?? null),
    [servers, selectedServerKey],
  )

  const activeBucket: TrafficBucket = selectedServer
    ? selectedServer.period
    : report?.totals ?? EMPTY_BUCKET

  const activeCats = useMemo(() => categoryBreakdown(activeBucket), [activeBucket])

  const chartDays = useMemo(() => {
    const raw = report?.daily ?? []
    return raw.map((d) => {
      if (!selectedServer) {
        return {
          day: d.day,
          rx: d.rx || 0,
          tx: d.tx || 0,
          total: d.total || 0,
          chat: d.chat || 0,
          files: d.files || 0,
          updates: d.updates || 0,
          relay: d.relay || 0,
          media: d.media || 0,
          hostRx: d.hostRx || 0,
          hostTx: d.hostTx || 0,
        }
      }
      const sub = d.byServer?.[selectedServer.key]
      return {
        day: d.day,
        rx: sub?.rx || 0,
        tx: sub?.tx || 0,
        total: sub?.total || 0,
        chat: sub?.chat || 0,
        files: sub?.files || 0,
        updates: sub?.updates || 0,
        relay: sub?.relay || 0,
        media: sub?.media || 0,
        hostRx: sub?.hostRx || 0,
        hostTx: sub?.hostTx || 0,
      }
    })
  }, [report?.daily, selectedServer])

  const hasChartData = useMemo(
    () =>
      chartDays.some(
        (d) =>
          d.total > 0 ||
          d.media + d.updates + d.files + d.chat + d.relay > 0 ||
          d.hostRx + d.hostTx > 0,
      ),
    [chartDays],
  )

  useEffect(() => {
    if (!chartDays.length) {
      setActiveDayKey('')
      return
    }
    if (!activeDayKey || !chartDays.some((d) => d.day === activeDayKey)) {
      const latestWithData = [...chartDays].reverse().find((d) => d.total > 0 || d.hostRx + d.hostTx > 0)
      setActiveDayKey((latestWithData ?? chartDays[chartDays.length - 1]).day)
    }
  }, [chartDays, activeDayKey])

  const activeDay = useMemo(
    () => chartDays.find((d) => d.day === activeDayKey) ?? chartDays[chartDays.length - 1] ?? null,
    [chartDays, activeDayKey],
  )

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase()
    const list = [...(report?.users ?? [])].sort((a, b) => (b.total || 0) - (a.total || 0))
    if (!q) return list
    return list.filter(
      (u) =>
        (u.displayName + ' ' + u.username + ' ' + u.userId).toLowerCase().includes(q),
    )
  }, [report?.users, userQuery])

  const maxUserTotal = useMemo(
    () => filteredUsers.reduce((acc, u) => Math.max(acc, u.total || 0), 0),
    [filteredUsers],
  )

  const allUsersTotal = useMemo(
    () => (report?.users ?? []).reduce((sum, u) => sum + (u.total || 0), 0),
    [report?.users],
  )

  if (unsupported) {
    return (
      <div className="traffic-tab">
        <section className="traffic-upgrade-banner">
          <ShieldAlert size={30} />
          <h2>Core server upgrade required for persistent traffic analytics</h2>
          <p>
            Your connected Lucid core server is running an older build that does not record persistent
            per-server and per-user traffic counters yet. Upgrade the core server first to enable reboot-safe
            bandwidth analytics.
          </p>
          {onUpgradeCore && (
            <button type="button" className="primary" onClick={onUpgradeCore}>
              Upgrade Core
            </button>
          )}
        </section>
      </div>
    )
  }

  // Pure SVG chart geometry
  const svgWidth = 860
  const svgHeight = 230
  const padLeft = 72
  const padRight = 18
  const padTop = 16
  const padBottom = 34
  const plotW = svgWidth - padLeft - padRight
  const plotH = svgHeight - padTop - padBottom

  const maxBarValue = Math.max(
    1,
    ...chartDays.map((d) =>
      Math.max(d.total, d.media + d.updates + d.files + d.chat + d.relay),
    ),
  )
  const yTicks = [0, 0.25, 0.5, 0.75, 1]
  const stepX = chartDays.length > 0 ? plotW / chartDays.length : plotW
  const barW = Math.max(6, Math.min(34, stepX * 0.66))
  const labelEvery = chartDays.length > 10 ? Math.ceil(chartDays.length / 8) : 1

  const kpiCards = [
    {
      id: 'total',
      label: 'Total Lucid Traffic',
      value: formatTrafficBytes(activeBucket.total),
      detail: `↓ ${formatTrafficBytes(activeBucket.rx)} in · ↑ ${formatTrafficBytes(activeBucket.tx)} out`,
      icon: Activity,
      tone: 'lime',
    },
    {
      id: 'media',
      label: 'Voice, Video & Streams',
      value: formatTrafficBytes(activeCats.media),
      detail: `LiveKit SFU, TURN & RTC · ↓ ${formatTrafficBytes(activeBucket.mediaRx)} / ↑ ${formatTrafficBytes(activeBucket.mediaTx)}`,
      icon: Radio,
      tone: 'media',
    },
    {
      id: 'updates',
      label: 'Updates & Sync',
      value: formatTrafficBytes(activeCats.updates),
      detail: `App updates & bridge sync · ↓ ${formatTrafficBytes(activeBucket.updatesRx)} / ↑ ${formatTrafficBytes(activeBucket.updatesTx)}`,
      icon: Download,
      tone: 'updates',
    },
    {
      id: 'files-chat',
      label: 'Files & Chat',
      value: formatTrafficBytes(activeCats.files + activeCats.chat),
      detail: `Files ${formatTrafficBytes(activeCats.files)} · Chat/API ${formatTrafficBytes(activeCats.chat)}`,
      icon: FileText,
      tone: 'files',
    },
    {
      id: 'host',
      label: 'Host Network (Persistent)',
      value: formatTrafficBytes(activeCats.host),
      detail: `Reboot-safe VPS NIC · ↓ ${formatTrafficBytes(activeBucket.hostRx)} / ↑ ${formatTrafficBytes(activeBucket.hostTx)}`,
      icon: HardDrive,
      tone: 'host',
    },
  ]

  return (
    <div className="traffic-tab">
      <section className="traffic-toolbar">
        <div className="traffic-toolbar-head">
          <div>
            <h2>Server &amp; User Traffic</h2>
            <p>
              Counters are recorded per server and persist across service restarts and VPS reboots.
              {report?.generatedAt ? ` Last updated ${formatDateTime(report.generatedAt)}.` : ''}
            </p>
          </div>
          <div className="traffic-toolbar-actions">
            <button type="button" disabled={busy} onClick={onRefresh}>
              <RefreshCw />
              {busy ? 'Loading…' : 'Refresh'}
            </button>
            <button
              type="button"
              className="danger"
              disabled={busy || !report}
              onClick={() => onReset({ kind: 'all', label: 'all servers' })}
            >
              <RotateCcw />
              Reset all
            </button>
          </div>
        </div>
        <div className="traffic-toolbar-controls">
          <div className="traffic-range-pills" role="group" aria-label="Traffic time range">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={range === r.id}
                className={range === r.id ? 'active' : ''}
                disabled={busy}
                onClick={() => onRangeChange(r.id)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <label className="traffic-scope-field">
            <span>Server scope</span>
            <select
              aria-label="Server scope"
              value={selectedServerKey}
              disabled={busy}
              onChange={(e) => setSelectedServerKey(e.target.value)}
            >
              <option value="all">All servers ({servers.length})</option>
              {servers.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.name} ({s.host})
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <div className="traffic-kpi-grid">
        {kpiCards.map((card) => {
          const Icon = card.icon
          return (
            <section
              key={card.id}
              className={'traffic-kpi-card tone-' + card.tone}
              data-traffic-kpi={card.id}
            >
              <div className="traffic-kpi-top">
                <span>{card.label}</span>
                <Icon size={17} />
              </div>
              <strong>{card.value}</strong>
              <small>{card.detail}</small>
            </section>
          )
        })}
      </div>

      <section className="traffic-panel traffic-chart-panel">
        <div className="traffic-panel-head">
          <div>
            <h3>
              Daily Traffic Breakdown
              {selectedServer ? ` · ${selectedServer.name}` : ' · All servers'}
            </h3>
            <small>Hover or focus any day bar to inspect exact category and host NIC totals.</small>
          </div>
          <div className="traffic-legend">
            {CATEGORIES.map((c) => (
              <span key={c.id} className="traffic-legend-item">
                <i style={{ background: c.color }} />
                {c.label}
              </span>
            ))}
          </div>
        </div>

        {!report && busy ? (
          <div className="empty">Loading persistent traffic counters…</div>
        ) : !hasChartData ? (
          <div className="empty traffic-chart-empty">
            No daily traffic recorded for this period yet.
          </div>
        ) : (
          <>
            <div className="traffic-chart-wrap">
              <svg
                className="traffic-chart-svg"
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                role="img"
                aria-label="Daily traffic bar chart"
              >
                {yTicks.map((tick) => {
                  const y = padTop + plotH * (1 - tick)
                  const val = maxBarValue * tick
                  return (
                    <g key={tick}>
                      <line
                        x1={padLeft}
                        x2={svgWidth - padRight}
                        y1={y}
                        y2={y}
                        className="traffic-grid-line"
                      />
                      <text
                        x={padLeft - 10}
                        y={y + 4}
                        textAnchor="end"
                        className="traffic-axis-label"
                      >
                        {formatTrafficBytes(val)}
                      </text>
                    </g>
                  )
                })}

                {chartDays.map((d, idx) => {
                  const xCenter = padLeft + idx * stepX + stepX / 2
                  const barX = xCenter - barW / 2
                  const isActive = activeDay?.day === d.day
                  const stackedSum = d.media + d.updates + d.files + d.chat + d.relay
                  const displayTotal = Math.max(d.total, stackedSum)
                  const totalH = displayTotal > 0 ? Math.max(2, (displayTotal / maxBarValue) * plotH) : 0
                  const segments: { id: string; color: string; value: number }[] = [
                    { id: 'media', color: '#58eb8c', value: d.media },
                    { id: 'updates', color: '#60a5fa', value: d.updates },
                    { id: 'files', color: '#a78bfa', value: d.files },
                    { id: 'chat', color: '#fbbf24', value: d.chat },
                    { id: 'relay', color: '#2dd4bf', value: d.relay },
                  ]

                  let cursorY = padTop + plotH
                  const rects =
                    stackedSum > 0
                      ? segments
                          .filter((s) => s.value > 0)
                          .map((s) => {
                            const segH = (s.value / maxBarValue) * plotH
                            cursorY -= segH
                            return { ...s, y: cursorY, h: Math.max(1, segH) }
                          })
                      : displayTotal > 0
                        ? [{ id: 'other', color: '#b5f369', y: padTop + plotH - totalH, h: totalH }]
                        : []

                  const showXLabel =
                    idx === 0 || idx === chartDays.length - 1 || idx % labelEvery === 0

                  return (
                    <g
                      key={d.day}
                      className={'traffic-bar-group' + (isActive ? ' active' : '')}
                      data-traffic-day={d.day}
                      tabIndex={0}
                      role="button"
                      aria-label={`${d.day}: ${formatTrafficBytes(d.total)}`}
                      onMouseEnter={() => setActiveDayKey(d.day)}
                      onFocus={() => setActiveDayKey(d.day)}
                      onClick={() => setActiveDayKey(d.day)}
                    >
                      <rect
                        x={padLeft + idx * stepX}
                        y={padTop}
                        width={stepX}
                        height={plotH}
                        className="traffic-bar-hit"
                      />
                      {rects.map((seg) => (
                        <rect
                          key={seg.id}
                          x={barX}
                          y={seg.y}
                          width={barW}
                          height={seg.h}
                          rx={2}
                          fill={seg.color}
                        />
                      ))}
                      {showXLabel && (
                        <text
                          x={xCenter}
                          y={svgHeight - 10}
                          textAnchor="middle"
                          className="traffic-axis-label"
                        >
                          {formatDayShort(d.day)}
                        </text>
                      )}
                    </g>
                  )
                })}
              </svg>
            </div>

            {activeDay && (
              <div className="traffic-day-readout" data-testid="traffic-day-readout">
                <div className="traffic-day-readout-date">
                  <strong>{activeDay.day}</strong>
                  <span>Total {formatTrafficBytes(activeDay.total)}</span>
                </div>
                <div className="traffic-day-readout-metrics">
                  <span>
                    <ArrowDownLeft size={13} /> Download <b>{formatTrafficBytes(activeDay.rx)}</b>
                  </span>
                  <span>
                    <ArrowUpRight size={13} /> Upload <b>{formatTrafficBytes(activeDay.tx)}</b>
                  </span>
                  <span>
                    <i style={{ background: '#58eb8c' }} /> Media <b>{formatTrafficBytes(activeDay.media)}</b>
                  </span>
                  <span>
                    <i style={{ background: '#60a5fa' }} /> Updates <b>{formatTrafficBytes(activeDay.updates)}</b>
                  </span>
                  <span>
                    <i style={{ background: '#a78bfa' }} /> Files <b>{formatTrafficBytes(activeDay.files)}</b>
                  </span>
                  <span>
                    <i style={{ background: '#fbbf24' }} /> Chat <b>{formatTrafficBytes(activeDay.chat)}</b>
                  </span>
                  <span>
                    <i style={{ background: '#2dd4bf' }} /> Relay <b>{formatTrafficBytes(activeDay.relay)}</b>
                  </span>
                  <span>
                    Host NIC <b>{formatTrafficBytes(activeDay.hostRx + activeDay.hostTx)}</b>
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <div className="traffic-section-head">
        <h3>Per-Server Persistent Traffic ({servers.length})</h3>
        <small>Select a server to filter the summary and daily chart above.</small>
      </div>

      {servers.length === 0 ? (
        <section className="traffic-panel">
          <div className="empty">No server traffic records available yet.</div>
        </section>
      ) : (
        <div className="traffic-server-grid">
          {servers.map((s) => {
            const isSelected = selectedServerKey === s.key
            const cats = categoryBreakdown(s.period)
            const catSum = cats.media + cats.updates + cats.files + cats.chat + cats.relay
            const barDenom = Math.max(1, catSum)
            const segments = [
              { id: 'media', label: 'Media', color: '#58eb8c', value: cats.media },
              { id: 'updates', label: 'Updates', color: '#60a5fa', value: cats.updates },
              { id: 'files', label: 'Files', color: '#a78bfa', value: cats.files },
              { id: 'chat', label: 'Chat', color: '#fbbf24', value: cats.chat },
              { id: 'relay', label: 'Relay', color: '#2dd4bf', value: cats.relay },
            ]

            return (
              <section
                key={s.key}
                data-traffic-server={s.key}
                className={'traffic-server-card' + (isSelected ? ' selected' : '')}
                onClick={() => setSelectedServerKey(isSelected ? 'all' : s.key)}
              >
                <div className="traffic-server-top">
                  <div className="traffic-server-id">
                    <div className="nodeIcon">
                      <Server />
                    </div>
                    <div>
                      <h4>{s.name}</h4>
                      <small>{s.host}</small>
                    </div>
                  </div>
                  <span className={s.online ? 'good' : 'traffic-offline'}>
                    ● {s.online ? 'Online' : 'Offline'}
                  </span>
                </div>

                <div className="row badges traffic-server-badges">
                  <em>{serverRoleLabel(s)}</em>
                  {s.region && <em className="badge-region">{s.region}</em>}
                  {isSelected && <em className="badge-origin">Filtered</em>}
                </div>

                <div className="traffic-server-totals">
                  <div>
                    <small>Selected period</small>
                    <strong>{formatTrafficBytes(s.period.total)}</strong>
                    <small className="traffic-dir-line">
                      ↓ {formatTrafficBytes(s.period.rx)} · ↑ {formatTrafficBytes(s.period.tx)}
                    </small>
                  </div>
                  <div className="traffic-server-lifetime">
                    <small>Persistent lifetime</small>
                    <strong>All-time: {formatTrafficBytes(s.lifetime.total)}</strong>
                    <small>Host NIC: {formatTrafficBytes(cats.host)}</small>
                  </div>
                </div>

                <div
                  className="traffic-stack-bar"
                  role="presentation"
                  aria-label={`${s.name} traffic category split`}
                >
                  {catSum > 0 ? (
                    segments
                      .filter((seg) => seg.value > 0)
                      .map((seg) => (
                        <span
                          key={seg.id}
                          style={{
                            width: `${(seg.value / barDenom) * 100}%`,
                            background: seg.color,
                          }}
                          title={`${seg.label}: ${formatTrafficBytes(seg.value)}`}
                        />
                      ))
                  ) : (
                    <span className="traffic-stack-empty" />
                  )}
                </div>

                <div className="traffic-server-cats">
                  {segments.map((seg) => (
                    <div key={seg.id} className="traffic-server-cat">
                      <span>
                        <i style={{ background: seg.color }} />
                        {seg.label}
                      </span>
                      <b>{formatTrafficBytes(seg.value)}</b>
                    </div>
                  ))}
                  <div className="traffic-server-cat">
                    <span>
                      <i className="host-dot" />
                      Host NIC
                    </span>
                    <b>{formatTrafficBytes(cats.host)}</b>
                  </div>
                </div>

                <div className="traffic-server-foot">
                  <small>
                    {s.resetAt ? `Reset ${formatDateTime(s.resetAt)}` : `Updated ${formatDateTime(s.updatedAt)}`}
                  </small>
                  <button
                    type="button"
                    className="traffic-reset-btn"
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation()
                      onReset({ kind: s.kind, id: s.id, label: s.name })
                    }}
                  >
                    <RotateCcw size={13} />
                    Reset
                  </button>
                </div>
              </section>
            )
          })}
        </div>
      )}

      <section className="traffic-panel traffic-users-panel">
        <div className="traffic-panel-head">
          <div>
            <h3>Top Users by Traffic ({filteredUsers.length})</h3>
            <small>
              Downloaded = bytes sent from Lucid servers to the user; Uploaded = bytes received from the user.
            </small>
          </div>
          <div className="app-search-box traffic-user-search">
            <Search size={15} />
            <input
              aria-label="Search traffic users"
              placeholder="Filter by name or @username"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
            />
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="empty">No matching user traffic records for this period.</div>
        ) : (
          <div className="traffic-users-table-wrap">
            <table className="traffic-users-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>User</th>
                  <th>↓ Downloaded</th>
                  <th>↑ Uploaded</th>
                  <th>Files</th>
                  <th>Chat / API</th>
                  <th>RTC / Media</th>
                  <th>Total</th>
                  <th>Share</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u, idx) => {
                  const filesTotal = (u.filesRx || 0) + (u.filesTx || 0)
                  const chatTotal = (u.chatRx || 0) + (u.chatTx || 0)
                  const mediaTotal = (u.mediaRx || 0) + (u.mediaTx || 0)
                  const barPct = maxUserTotal > 0 ? Math.max(2, ((u.total || 0) / maxUserTotal) * 100) : 0
                  const sharePct = allUsersTotal > 0 ? ((u.total || 0) / allUsersTotal) * 100 : 0
                  return (
                    <tr key={u.userId} data-traffic-user={u.username}>
                      <td className="traffic-rank">{idx + 1}</td>
                      <td>
                        <div className="traffic-user-cell">
                          <div className="avatar traffic-user-avatar">
                            {(u.displayName || u.username || '?').slice(0, 1)}
                          </div>
                          <div>
                            <b>{u.displayName || u.username}</b>
                            <small>@{u.username}</small>
                          </div>
                        </div>
                      </td>
                      <td>{formatTrafficBytes(u.tx)}</td>
                      <td>{formatTrafficBytes(u.rx)}</td>
                      <td>{formatTrafficBytes(filesTotal)}</td>
                      <td>{formatTrafficBytes(chatTotal)}</td>
                      <td>{formatTrafficBytes(mediaTotal)}</td>
                      <td>
                        <strong>{formatTrafficBytes(u.total)}</strong>
                      </td>
                      <td className="traffic-share-cell">
                        <div className="traffic-share-track">
                          <span style={{ width: `${barPct}%` }} />
                        </div>
                        <small>{sharePct.toFixed(1)}%</small>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
