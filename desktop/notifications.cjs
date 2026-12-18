const path = require('node:path')

const OVERLAY_WIDTH = 386
const OVERLAY_MARGIN = 14
const MAX_OVERLAY_ITEMS = 4
const MAX_OVERLAY_HEIGHT = 540
const VALID_KINDS = new Set(['call', 'invite', 'mention', 'message', 'friend'])
const VALID_ACTIONS = new Set(['open', 'answer', 'decline', 'join', 'accept', 'dismiss'])

function clip(value, max) {
  if (typeof value !== 'string') return undefined
  const clean = value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').trim()
  return clean ? clean.slice(0, max) : undefined
}

function intOrUndefined(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined
}

function sanitizePayload(raw) {
  if (!raw || typeof raw !== 'object') return null
  const kind = VALID_KINDS.has(raw.kind) ? raw.kind : 'message'
  const id = clip(raw.id, 96) || `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const title = clip(raw.title, 120) || 'Lucid'
  const avatarImage =
    typeof raw.avatarImage === 'string' &&
    raw.avatarImage.startsWith('data:image/') &&
    raw.avatarImage.length <= 260_000
      ? raw.avatarImage
      : undefined
  const persistent = Boolean(raw.persistent || kind === 'call')
  const defaultDuration =
    kind === 'invite' ? 18000 : kind === 'mention' ? 9000 : kind === 'friend' ? 12000 : 6500
  const durationMs = persistent
    ? 0
    : Math.min(30000, Math.max(2500, Number(raw.durationMs) || defaultDuration))

  return {
    id,
    kind,
    title,
    subtitle: clip(raw.subtitle, 120),
    body: clip(raw.body, 220),
    badge: clip(raw.badge, 32),
    avatarText: clip(raw.avatarText, 3) || Array.from(title)[0]?.toUpperCase() || 'L',
    avatarColor: clip(raw.avatarColor, 48),
    avatarImage,
    userId: intOrUndefined(raw.userId),
    channelId: intOrUndefined(raw.channelId),
    serverId: intOrUndefined(raw.serverId),
    messageId: intOrUndefined(raw.messageId),
    persistent,
    durationMs,
    acceptLabel: clip(raw.acceptLabel, 24),
    declineLabel: clip(raw.declineLabel, 24),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
  }
}

function upsertDesktopItem(list, next, maxItems = MAX_OVERLAY_ITEMS) {
  const filtered = list.filter((item) => {
    if (item.id === next.id) return false
    if (
      (next.kind === 'message' || next.kind === 'mention') &&
      (item.kind === 'message' || item.kind === 'mention') &&
      item.channelId !== undefined &&
      item.channelId === next.channelId &&
      !(item.kind === 'mention' && next.kind === 'message')
    ) {
      return false
    }
    return true
  })
  const combined = [...filtered, next]
  if (combined.length <= maxItems) return combined
  const sticky = combined.filter((item) => item.persistent || item.kind === 'call')
  const rest = combined.filter((item) => !item.persistent && item.kind !== 'call')
  const keepRest = Math.max(0, maxItems - sticky.length)
  return [...rest.slice(-keepRest), ...sticky].slice(-maxItems)
}

function overlayBounds(workArea, measuredHeight) {
  const width = Math.min(OVERLAY_WIDTH, Math.max(280, workArea.width - OVERLAY_MARGIN * 2))
  const maxHeight = Math.min(MAX_OVERLAY_HEIGHT, Math.max(120, workArea.height - OVERLAY_MARGIN * 2))
  const height = Math.min(maxHeight, Math.max(96, Math.ceil(measuredHeight || 120)))
  return {
    x: Math.round(workArea.x + workArea.width - width - OVERLAY_MARGIN),
    y: Math.round(workArea.y + workArea.height - height - OVERLAY_MARGIN),
    width: Math.round(width),
    height: Math.round(height),
  }
}

function createNotificationCenter({ BrowserWindow, screen, ipcMain, iconPath, showMainWindow, onAction }) {
  let overlay = null
  let ready = false
  let disposed = false
  let items = []
  let measuredHeight = 140
  const timers = new Map()
  const remaining = new Map()

  const clearTimer = (id) => {
    const entry = timers.get(id)
    if (entry) {
      clearTimeout(entry.timer)
      timers.delete(id)
    }
    remaining.delete(id)
  }

  const scheduleDismiss = (item, delayMs) => {
    if (item.persistent || !item.durationMs) return
    clearTimer(item.id)
    const wait = Math.max(800, delayMs ?? item.durationMs)
    const startedAt = Date.now()
    const timer = setTimeout(() => {
      timers.delete(item.id)
      remaining.delete(item.id)
      dismiss(item.id)
    }, wait)
    timers.set(item.id, { timer, startedAt, wait })
  }

  const reposition = () => {
    if (!overlay || overlay.isDestroyed() || !items.length) return
    const workArea = screen.getPrimaryDisplay().workArea
    overlay.setBounds(overlayBounds(workArea, measuredHeight), false)
  }

  const pushToOverlay = () => {
    if (disposed) return
    if (!items.length) {
      if (overlay && !overlay.isDestroyed()) {
        if (ready && !overlay.webContents.isDestroyed()) overlay.webContents.send('notify-overlay:items', [])
        overlay.hide()
      }
      return
    }
    ensureWindow()
    if (!overlay || overlay.isDestroyed()) return
    if (ready && !overlay.webContents.isDestroyed()) {
      overlay.webContents.send('notify-overlay:items', items)
      reposition()
      if (!overlay.isVisible()) overlay.showInactive()
    }
  }

  const ensureWindow = () => {
    if (disposed || (overlay && !overlay.isDestroyed())) return
    ready = false
    const workArea = screen.getPrimaryDisplay().workArea
    const bounds = overlayBounds(workArea, measuredHeight)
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
        preload: path.join(__dirname, 'notify-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    })
    try {
      overlay.setAlwaysOnTop(true, 'pop-up-menu')
    } catch {}
    try {
      overlay.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true })
    } catch {}
    overlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    overlay.webContents.on('will-navigate', (e) => e.preventDefault())
    overlay.on('closed', () => {
      overlay = null
      ready = false
    })
    overlay.loadFile(path.join(__dirname, 'notify.html')).catch(() => {})
  }

  const isOverlayFrame = (event) =>
    overlay && !overlay.isDestroyed() && event.senderFrame === overlay.webContents.mainFrame

  const onReady = (event) => {
    if (!isOverlayFrame(event)) return
    ready = true
    pushToOverlay()
  }

  const onResize = (event, height) => {
    if (!isOverlayFrame(event)) return
    if (!items.length || !height) {
      if (overlay && !overlay.isDestroyed()) overlay.hide()
      return
    }
    measuredHeight = Number(height) || 140
    reposition()
    if (overlay && !overlay.isDestroyed() && !overlay.isVisible()) overlay.showInactive()
  }

  const onHover = (event, payload) => {
    if (!isOverlayFrame(event) || !payload || typeof payload.id !== 'string') return
    const item = items.find((entry) => entry.id === payload.id)
    if (!item || item.persistent) return
    if (payload.hovered) {
      const active = timers.get(item.id)
      if (active) {
        clearTimeout(active.timer)
        timers.delete(item.id)
        const elapsed = Date.now() - active.startedAt
        remaining.set(item.id, Math.max(1200, active.wait - elapsed))
      }
    } else {
      const left = remaining.get(item.id)
      remaining.delete(item.id)
      scheduleDismiss(item, left ?? 2500)
    }
  }

  const onOverlayAction = (event, payload) => {
    if (!isOverlayFrame(event) || !payload || typeof payload.id !== 'string') return
    const action = VALID_ACTIONS.has(payload.action) ? payload.action : 'dismiss'
    const item = items.find((entry) => entry.id === payload.id)
    if (!item) return
    dismiss(item.id)
    if (action === 'open' || action === 'answer' || action === 'join' || action === 'accept') {
      showMainWindow()
    }
    onAction?.({
      id: item.id,
      kind: item.kind,
      action,
      channelId: item.channelId,
      serverId: item.serverId,
      userId: item.userId,
      messageId: item.messageId,
    })
  }

  ipcMain.on('notify-overlay:ready', onReady)
  ipcMain.on('notify-overlay:resize', onResize)
  ipcMain.on('notify-overlay:hover', onHover)
  ipcMain.on('notify-overlay:action', onOverlayAction)
  screen.on('display-metrics-changed', reposition)

  function show(raw) {
    if (disposed) return
    const item = sanitizePayload(raw)
    if (!item) return
    const prevIds = new Set(items.map((entry) => entry.id))
    items = upsertDesktopItem(items, item)
    const nextIds = new Set(items.map((entry) => entry.id))
    for (const id of prevIds) {
      if (!nextIds.has(id)) clearTimer(id)
    }
    scheduleDismiss(item)
    pushToOverlay()
  }

  function dismiss(id) {
    if (typeof id !== 'string') return
    clearTimer(id)
    const before = items.length
    items = items.filter((entry) => entry.id !== id)
    if (items.length !== before) pushToOverlay()
  }

  function clearAll() {
    for (const id of [...timers.keys()]) clearTimer(id)
    if (!items.length) return
    items = []
    pushToOverlay()
  }

  function destroy() {
    disposed = true
    for (const id of [...timers.keys()]) clearTimer(id)
    items = []
    ipcMain.off('notify-overlay:ready', onReady)
    ipcMain.off('notify-overlay:resize', onResize)
    ipcMain.off('notify-overlay:hover', onHover)
    ipcMain.off('notify-overlay:action', onOverlayAction)
    screen.off('display-metrics-changed', reposition)
    if (overlay && !overlay.isDestroyed()) overlay.destroy()
    overlay = null
  }

  return { show, dismiss, clearAll, destroy }
}

module.exports = {
  OVERLAY_WIDTH,
  OVERLAY_MARGIN,
  sanitizePayload,
  upsertDesktopItem,
  overlayBounds,
  createNotificationCenter,
}
