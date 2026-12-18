const path = require('node:path')

const MAX_OVERLAY_ITEMS = 160
const MAX_STROKE_POINTS = 600
const MAX_AUTHOR_CHARS = 40
const MAX_TEXT_CHARS = 160
const MAX_ID_CHARS = 96
const DEFAULT_TTL_MS = 3000
const MIN_TTL_MS = 250
const MAX_TTL_MS = 120_000
const DEFAULT_WIDTH = 2.2
const DEFAULT_COLOR = '#b5f369'

const VALID_KINDS = new Set(['stroke', 'shape', 'text'])
const VALID_STROKE_TOOLS = new Set(['pen', 'neon', 'sparkle', 'plasma', 'rainbow', 'highlighter', 'chalk'])
const VALID_SHAPE_TOOLS = new Set(['arrow', 'rect', 'ellipse', 'line'])
const VALID_TEXT_STYLES = new Set(['pill', 'neon'])
const VALID_TEXT_SIZES = new Set(['sm', 'md', 'lg'])

const COLOR_HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const COLOR_FUNC_RE = /^(?:rgba?|hsla?)\(\s*[0-9.,%\s/+-]+\s*\)$/i

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function clamp01(value) {
  return clamp(value, 0, 1)
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function clipText(value, max, preserveNewlines = false) {
  if (typeof value !== 'string') return ''
  const stripped = preserveNewlines
    ? value.replace(/[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]/g, '')
    : value.replace(/[\x00-\x1f\x7f]/g, ' ')
  const clean = preserveNewlines ? stripped.replace(/\r/g, '').trim() : stripped.replace(/\s+/g, ' ').trim()
  return clean.slice(0, max)
}

function sanitizeColor(value) {
  if (typeof value !== 'string') return DEFAULT_COLOR
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 48) return DEFAULT_COLOR
  if (COLOR_HEX_RE.test(trimmed) || COLOR_FUNC_RE.test(trimmed)) return trimmed
  return DEFAULT_COLOR
}

function hashString(str) {
  let hash = 2166136261
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function normalizeShapeTool(tool) {
  if (typeof tool !== 'string') return 'arrow'
  const lower = tool.trim().toLowerCase()
  if (lower === 'rectangle') return 'rect'
  if (lower === 'circle') return 'ellipse'
  return VALID_SHAPE_TOOLS.has(lower) ? lower : 'arrow'
}

function normalizeStrokeTool(tool) {
  if (typeof tool !== 'string') return 'pen'
  const lower = tool.trim().toLowerCase()
  return VALID_STROKE_TOOLS.has(lower) ? lower : 'pen'
}

function sanitizePoints(rawPoints) {
  if (!Array.isArray(rawPoints) || rawPoints.length === 0) return []
  const points = []
  const limit = Math.min(rawPoints.length, MAX_STROKE_POINTS)
  for (let i = 0; i < rawPoints.length && points.length < limit; i++) {
    const pt = rawPoints[i]
    let x = null
    let y = null
    if (Array.isArray(pt) && pt.length >= 2) {
      x = finiteNumber(pt[0])
      y = finiteNumber(pt[1])
    } else if (pt && typeof pt === 'object') {
      x = finiteNumber(pt.x)
      y = finiteNumber(pt.y)
    }
    if (x === null || y === null) continue
    points.push([clamp01(x), clamp01(y)])
  }
  return points
}

function sanitizeItem(entry, index, now) {
  if (!entry || typeof entry !== 'object') return null
  const kind = typeof entry.kind === 'string' ? entry.kind.trim().toLowerCase() : ''
  if (!VALID_KINDS.has(kind)) return null

  const id = clipText(entry.id, MAX_ID_CHARS) || `${kind}-${index}`
  const color = sanitizeColor(entry.color)
  const rawWidth = finiteNumber(entry.width)
  const width = rawWidth === null ? DEFAULT_WIDTH : clamp(rawWidth, 1, 48)
  const authorName = clipText(entry.authorName, MAX_AUTHOR_CHARS)

  const rawStarted = finiteNumber(entry.startedAt)
  const startedAt = rawStarted !== null && rawStarted > 0 ? rawStarted : now

  const rawFinished = finiteNumber(entry.finishedAt)
  const finishedAt = rawFinished !== null && rawFinished > 0 ? rawFinished : null

  const rawTtl = finiteNumber(entry.ttlMs)
  const ttlMs =
    rawTtl === null || rawTtl < 0 ? DEFAULT_TTL_MS : rawTtl === 0 ? 0 : clamp(rawTtl, MIN_TTL_MS, MAX_TTL_MS)

  const rawSeed = finiteNumber(entry.seed)
  const seed = rawSeed !== null ? Math.floor(rawSeed) >>> 0 : hashString(id)

  if (kind === 'stroke') {
    const points = sanitizePoints(entry.points)
    if (points.length === 0) return null
    return {
      id,
      kind: 'stroke',
      tool: normalizeStrokeTool(entry.tool),
      color,
      width,
      authorName,
      points,
      startedAt,
      finishedAt,
      ttlMs,
      seed,
    }
  }

  if (kind === 'shape') {
    const x1 = finiteNumber(entry.x1)
    const y1 = finiteNumber(entry.y1)
    const x2 = finiteNumber(entry.x2)
    const y2 = finiteNumber(entry.y2)
    if (x1 === null || y1 === null || x2 === null || y2 === null) return null
    return {
      id,
      kind: 'shape',
      tool: normalizeShapeTool(entry.tool),
      color,
      width,
      authorName,
      x1: clamp01(x1),
      y1: clamp01(y1),
      x2: clamp01(x2),
      y2: clamp01(y2),
      startedAt,
      finishedAt,
      ttlMs,
      seed,
    }
  }

  const x = finiteNumber(entry.x)
  const y = finiteNumber(entry.y)
  const text = clipText(entry.text, MAX_TEXT_CHARS, true)
  if (x === null || y === null || !text) return null
  const rawFontSizeStr = typeof entry.fontSize === 'string' ? entry.fontSize.trim().toLowerCase() : ''
  const rawFontSizeNum = finiteNumber(entry.fontSize)
  const fontSize = VALID_TEXT_SIZES.has(rawFontSizeStr)
    ? rawFontSizeStr
    : rawFontSizeNum !== null
      ? clamp(rawFontSizeNum, 10, 72)
      : 'md'
  const rawStyle = typeof entry.textStyle === 'string' ? entry.textStyle.trim().toLowerCase() : ''
  const textStyle = VALID_TEXT_STYLES.has(rawStyle) ? rawStyle : 'pill'

  return {
    id,
    kind: 'text',
    tool: 'text',
    color,
    width,
    authorName,
    x: clamp01(x),
    y: clamp01(y),
    text,
    fontSize,
    textStyle,
    startedAt,
    finishedAt,
    ttlMs,
    seed,
  }
}

function sanitizeOverlayPayload(raw) {
  const fallbackNow = Date.now()
  if (!raw || typeof raw !== 'object') {
    return { items: [], now: fallbackNow }
  }
  const rawNow = finiteNumber(raw.now)
  const now = rawNow !== null && rawNow > 0 ? rawNow : fallbackNow
  if (!Array.isArray(raw.items) || raw.items.length === 0) {
    return { items: [], now }
  }

  const sanitized = []
  for (let i = 0; i < raw.items.length; i++) {
    const item = sanitizeItem(raw.items[i], i, now)
    if (item) sanitized.push(item)
  }

  const items =
    sanitized.length > MAX_OVERLAY_ITEMS ? sanitized.slice(sanitized.length - MAX_OVERLAY_ITEMS) : sanitized
  return { items, now }
}

function resolveDisplayBounds(screen, displayId) {
  const targetId = displayId !== undefined && displayId !== null ? String(displayId).trim() : ''
  let matched = null

  if (targetId && typeof screen?.getAllDisplays === 'function') {
    const displays = screen.getAllDisplays()
    if (Array.isArray(displays)) {
      matched = displays.find((d) => d && String(d.id) === targetId) || null
    }
  }

  const display =
    matched || (typeof screen?.getPrimaryDisplay === 'function' ? screen.getPrimaryDisplay() : null)
  const bounds = display?.bounds || { x: 0, y: 0, width: 1280, height: 720 }

  return {
    x: Math.round(Number(bounds.x) || 0),
    y: Math.round(Number(bounds.y) || 0),
    width: Math.max(1, Math.round(Number(bounds.width) || 1280)),
    height: Math.max(1, Math.round(Number(bounds.height) || 720)),
  }
}

function boundsEqual(a, b) {
  return !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

function createStreamOverlay({ BrowserWindow, screen, ipcMain, iconPath }) {
  let overlay = null
  let ready = false
  let disposed = false
  let active = false
  let displayId = ''
  let lastBounds = null
  let lastPayload = { items: [], now: Date.now() }
  let hideTimer = null

  const clearHideTimer = () => {
    if (hideTimer !== null) {
      clearTimeout(hideTimer)
      hideTimer = null
    }
  }

  const scheduleAutoHide = (payload) => {
    clearHideTimer()
    if (!payload.items.length) return
    let maxExpireAt = 0
    for (const item of payload.items) {
      if (item.ttlMs === 0 || typeof item.finishedAt !== 'number' || item.finishedAt <= 0) return
      const expireAt = item.finishedAt + item.ttlMs
      if (expireAt > maxExpireAt) maxExpireAt = expireAt
    }
    const delay = maxExpireAt - payload.now
    if (delay <= 0) return
    hideTimer = setTimeout(() => {
      hideTimer = null
      if (disposed) return
      lastPayload = { items: [], now: Date.now() }
      if (overlay && !overlay.isDestroyed()) {
        if (ready && !overlay.webContents.isDestroyed()) {
          overlay.webContents.send('stream-overlay:sync', lastPayload)
        }
        overlay.hide()
      }
    }, delay + 180)
    hideTimer.unref?.()
  }

  const applyBounds = (force = false) => {
    if (disposed || !overlay || overlay.isDestroyed()) return
    const next = resolveDisplayBounds(screen, displayId)
    if (!force && boundsEqual(lastBounds, next)) return
    lastBounds = next
    try {
      overlay.setBounds(next, false)
    } catch {}
  }

  const onDisplayChange = () => {
    applyBounds(false)
    if (!disposed && overlay && !overlay.isDestroyed() && overlay.isVisible()) {
      try {
        overlay.setAlwaysOnTop(true, 'screen-saver')
      } catch {}
    }
  }

  const ensureWindow = () => {
    if (disposed || (overlay && !overlay.isDestroyed())) return
    ready = false
    const bounds = resolveDisplayBounds(screen, displayId)
    lastBounds = bounds

    overlay = new BrowserWindow({
      ...bounds,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      hasShadow: false,
      show: false,
      icon: iconPath,
      webPreferences: {
        preload: path.join(__dirname, 'stream-overlay-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    })

    try {
      overlay.setIgnoreMouseEvents(true)
    } catch {}
    try {
      overlay.setAlwaysOnTop(true, 'screen-saver')
    } catch {}
    try {
      overlay.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true })
    } catch {}
    try {
      overlay.setContentProtection?.(true)
    } catch {}
    try {
      overlay.setBounds(bounds, false)
    } catch {}

    overlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    overlay.webContents.on('will-navigate', (e) => e.preventDefault())
    overlay.webContents.on('render-process-gone', () => {
      clearHideTimer()
      const dead = overlay
      overlay = null
      ready = false
      lastBounds = null
      if (dead && !dead.isDestroyed()) {
        try {
          dead.destroy()
        } catch {}
      }
    })
    overlay.on('closed', () => {
      clearHideTimer()
      overlay = null
      ready = false
      lastBounds = null
    })
    overlay.loadFile(path.join(__dirname, 'stream-overlay.html')).catch(() => {})
  }

  const pushToOverlay = () => {
    if (disposed) return
    if (!active || !lastPayload.items.length) {
      clearHideTimer()
      if (overlay && !overlay.isDestroyed()) {
        if (ready && !overlay.webContents.isDestroyed()) {
          overlay.webContents.send('stream-overlay:sync', { items: [], now: lastPayload.now })
        }
        overlay.hide()
      }
      return
    }
    ensureWindow()
    if (!overlay || overlay.isDestroyed()) return
    if (ready && !overlay.webContents.isDestroyed()) {
      applyBounds(false)
      overlay.webContents.send('stream-overlay:sync', lastPayload)
      if (!overlay.isVisible()) overlay.showInactive()
      scheduleAutoHide(lastPayload)
    }
  }

  const isOverlayFrame = (event) => {
    if (!overlay || overlay.isDestroyed() || !event) return false
    if (overlay.webContents.mainFrame !== undefined) {
      return event.senderFrame === overlay.webContents.mainFrame
    }
    return event.sender === overlay.webContents
  }

  const onReady = (event) => {
    if (!isOverlayFrame(event)) return
    ready = true
    pushToOverlay()
  }

  ipcMain.on('stream-overlay:ready', onReady)
  screen.on('display-metrics-changed', onDisplayChange)
  screen.on('display-removed', onDisplayChange)

  function start(options = {}) {
    if (disposed) return
    const opts = options && typeof options === 'object' ? options : {}
    const enabled = opts.enabled !== false
    if (!enabled) {
      stop()
      return
    }
    const nextDisplayId =
      opts.displayId !== undefined && opts.displayId !== null ? String(opts.displayId).trim() : ''
    displayId = nextDisplayId
    active = true
    if (overlay && !overlay.isDestroyed()) {
      applyBounds(false)
      if (lastPayload.items.length > 0) pushToOverlay()
    }
  }

  function sync(payload) {
    if (disposed) return
    const sanitized = sanitizeOverlayPayload(payload)
    if (!active || sanitized.items.length === 0) {
      lastPayload = { items: [], now: sanitized.now }
      pushToOverlay()
      return
    }
    lastPayload = sanitized
    pushToOverlay()
  }

  function stop() {
    clearHideTimer()
    active = false
    lastPayload = { items: [], now: Date.now() }
    if (overlay && !overlay.isDestroyed()) {
      if (ready && !overlay.webContents.isDestroyed()) {
        overlay.webContents.send('stream-overlay:sync', lastPayload)
      }
      overlay.hide()
    }
  }

  function destroy() {
    if (disposed) return
    disposed = true
    clearHideTimer()
    active = false
    lastPayload = { items: [], now: Date.now() }
    ipcMain.off('stream-overlay:ready', onReady)
    screen.off('display-metrics-changed', onDisplayChange)
    screen.off('display-removed', onDisplayChange)
    if (overlay && !overlay.isDestroyed()) {
      overlay.destroy()
    }
    overlay = null
    ready = false
    lastBounds = null
  }

  return { start, sync, stop, destroy }
}

module.exports = {
  MAX_OVERLAY_ITEMS,
  MAX_STROKE_POINTS,
  MAX_AUTHOR_CHARS,
  MAX_TEXT_CHARS,
  DEFAULT_TTL_MS,
  resolveDisplayBounds,
  sanitizeOverlayPayload,
  createStreamOverlay,
}
