import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const {
  MAX_OVERLAY_ITEMS,
  MAX_STROKE_POINTS,
  resolveDisplayBounds,
  sanitizeOverlayPayload,
  createStreamOverlay,
} = require('../desktop/stream-overlay.cjs')

function createMockHarness(displays) {
  let currentDisplays = displays.map((d) => ({ ...d, bounds: { ...d.bounds }, workArea: { ...d.workArea } }))
  const screen = new EventEmitter()
  screen.getAllDisplays = () => currentDisplays
  screen.getPrimaryDisplay = () => currentDisplays[0]
  screen.setDisplays = (next) => {
    currentDisplays = next.map((d) => ({ ...d, bounds: { ...d.bounds }, workArea: { ...d.workArea } }))
  }

  const ipcMain = new EventEmitter()
  const windows = []

  class MockBrowserWindow extends EventEmitter {
    constructor(options) {
      super()
      this.options = options
      this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height }
      this.visible = Boolean(options.show)
      this.destroyed = false
      this.calls = {
        setIgnoreMouseEvents: [],
        setAlwaysOnTop: [],
        setVisibleOnAllWorkspaces: [],
        setContentProtection: [],
        setBounds: [],
        showInactive: 0,
        hide: 0,
        destroy: 0,
        loadFile: [],
      }

      const webContents = new EventEmitter()
      webContents.mainFrame = { id: `frame-${windows.length + 1}` }
      webContents.sent = []
      webContents.windowOpenHandler = null
      webContents.isDestroyed = () => this.destroyed
      webContents.send = (channel, payload) => {
        webContents.sent.push({ channel, payload })
      }
      webContents.setWindowOpenHandler = (fn) => {
        webContents.windowOpenHandler = fn
      }
      this.webContents = webContents

      windows.push(this)
    }

    isDestroyed() {
      return this.destroyed
    }

    isVisible() {
      return this.visible
    }

    setIgnoreMouseEvents(...args) {
      this.calls.setIgnoreMouseEvents.push(args)
    }

    setAlwaysOnTop(...args) {
      this.calls.setAlwaysOnTop.push(args)
    }

    setVisibleOnAllWorkspaces(...args) {
      this.calls.setVisibleOnAllWorkspaces.push(args)
    }

    setContentProtection(...args) {
      this.calls.setContentProtection.push(args)
    }

    setBounds(bounds, animate) {
      this.bounds = { ...bounds }
      this.calls.setBounds.push({ bounds: { ...bounds }, animate })
    }

    showInactive() {
      this.visible = true
      this.calls.showInactive += 1
    }

    hide() {
      this.visible = false
      this.calls.hide += 1
    }

    destroy() {
      if (this.destroyed) return
      this.destroyed = true
      this.visible = false
      this.calls.destroy += 1
      this.emit('closed')
    }

    loadFile(filePath) {
      this.calls.loadFile.push(filePath)
      return Promise.resolve()
    }
  }

  return { screen, ipcMain, BrowserWindow: MockBrowserWindow, windows }
}

test('resolveDisplayBounds matches specific displayId and falls back to primary display full bounds', () => {
  const { screen } = createMockHarness([
    {
      id: 101,
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    },
    {
      id: 202,
      bounds: { x: 1920, y: -120, width: 2560, height: 1440 },
      workArea: { x: 1920, y: -120, width: 2560, height: 1400 },
    },
  ])

  // Matches string or numeric displayId using full display.bounds (not workArea)
  assert.deepEqual(resolveDisplayBounds(screen, '202'), {
    x: 1920,
    y: -120,
    width: 2560,
    height: 1440,
  })
  assert.deepEqual(resolveDisplayBounds(screen, 202), {
    x: 1920,
    y: -120,
    width: 2560,
    height: 1440,
  })

  // Falls back to primary display for empty, missing, or unknown displayId
  for (const fallbackId of ['', '   ', null, undefined, '99999']) {
    assert.deepEqual(resolveDisplayBounds(screen, fallbackId), {
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    })
  }
})

test('sanitizeOverlayPayload clamps coords, caps items/points, clips text/authorName and strips invalid entries', () => {
  assert.deepEqual(sanitizeOverlayPayload(null).items, [])
  assert.deepEqual(sanitizeOverlayPayload({ items: 'bad', now: 5000 }), { items: [], now: 5000 })

  const oversizedPoints = Array.from({ length: 750 }, (_, idx) => [
    idx === 0 ? -0.4 : idx === 1 ? 1.8 : idx / 1000,
    idx === 0 ? 1.5 : idx === 1 ? -0.2 : idx / 1000,
  ])

  const payload = sanitizeOverlayPayload({
    now: 123456,
    items: [
      null,
      { kind: 'unknown', id: 'bad-kind' },
      { kind: 'stroke', id: 'empty-stroke', points: [] },
      { kind: 'shape', id: 'missing-coords', x1: 0.1, y1: 0.2 },
      { kind: 'text', id: 'blank-text', x: 0.5, y: 0.5, text: '   \x00  ' },
      {
        id: 'stroke-1',
        kind: 'stroke',
        tool: 'neon',
        color: '#ff4fd8',
        width: 120,
        authorName: 'A'.repeat(65) + '\x00',
        points: oversizedPoints,
        startedAt: 100000,
        finishedAt: null,
        ttlMs: 3000,
        seed: 42,
      },
      {
        id: 'shape-1',
        kind: 'shape',
        tool: 'arrow',
        color: 'javascript:alert(1)',
        width: -4,
        authorName: '  آرش  ',
        x1: -2,
        y1: 0.5,
        x2: 3,
        y2: -0.1,
        startedAt: 120000,
        finishedAt: 121000,
        ttlMs: 999999,
      },
      {
        id: 'text-1',
        kind: 'text',
        color: 'rgb(88, 235, 140)',
        authorName: 'Mina',
        x: 1.5,
        y: -0.3,
        text: 'سلام دنیا! ' + 'x'.repeat(220),
        fontSize: 150,
        textStyle: 'neon',
        startedAt: 122000,
        finishedAt: 122500,
        ttlMs: 50,
      },
      {
        id: 'text-2',
        kind: 'text',
        color: '#b5f369',
        authorName: 'Kai',
        x: 0.25,
        y: 0.35,
        text: 'Persistent note',
        fontSize: 'lg',
        textStyle: 'pill',
        startedAt: 122000,
        finishedAt: 122500,
        ttlMs: 0,
      },
    ],
  })

  assert.equal(payload.now, 123456)
  assert.equal(payload.items.length, 4)

  const [stroke, shape, text, persistentText] = payload.items
  assert.equal(stroke.id, 'stroke-1')
  assert.equal(stroke.tool, 'neon')
  assert.equal(stroke.width, 48)
  assert.equal(stroke.authorName.length, 40)
  assert.equal(stroke.points.length, MAX_STROKE_POINTS)
  assert.deepEqual(stroke.points[0], [0, 1])
  assert.deepEqual(stroke.points[1], [1, 0])
  assert.equal(stroke.finishedAt, null)
  assert.equal(stroke.seed, 42)

  assert.equal(shape.id, 'shape-1')
  assert.equal(shape.tool, 'arrow')
  assert.equal(shape.color, '#b5f369')
  assert.equal(shape.width, 1)
  assert.equal(shape.authorName, 'آرش')
  assert.deepEqual([shape.x1, shape.y1, shape.x2, shape.y2], [0, 0.5, 1, 0])
  assert.equal(shape.ttlMs, 120_000)
  assert.equal(typeof shape.seed, 'number')

  assert.equal(text.id, 'text-1')
  assert.equal(text.color, 'rgb(88, 235, 140)')
  assert.equal(text.x, 1)
  assert.equal(text.y, 0)
  assert.equal(text.text.length, 160)
  assert.equal(text.fontSize, 72)
  assert.equal(text.textStyle, 'neon')
  assert.equal(text.ttlMs, 250)

  assert.equal(persistentText.id, 'text-2')
  assert.equal(persistentText.fontSize, 'lg')
  assert.equal(persistentText.ttlMs, 0)

  // Caps items to MAX_OVERLAY_ITEMS (160)
  const many = Array.from({ length: 210 }, (_, idx) => ({
    id: `item-${idx}`,
    kind: 'stroke',
    points: [[0.2, 0.3]],
  }))
  const capped = sanitizeOverlayPayload({ items: many, now: 500 })
  assert.equal(capped.items.length, MAX_OVERLAY_ITEMS)
  assert.equal(capped.items[0].id, 'item-50')
  assert.equal(capped.items[MAX_OVERLAY_ITEMS - 1].id, 'item-209')
})

test('createStreamOverlay enforces click-through, content protection, idle hide, display realignment and cleanup', () => {
  const { screen, ipcMain, BrowserWindow, windows } = createMockHarness([
    {
      id: 1,
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    },
    {
      id: 2,
      bounds: { x: 1920, y: 0, width: 2560, height: 1440 },
      workArea: { x: 1920, y: 0, width: 2560, height: 1400 },
    },
  ])

  const controller = createStreamOverlay({
    BrowserWindow,
    screen,
    ipcMain,
    iconPath: 'desktop/icon.png',
  })

  const sampleStroke = {
    id: 's1',
    kind: 'stroke',
    tool: 'plasma',
    color: '#63e6c8',
    width: 6,
    authorName: 'Kai',
    points: [
      [0.1, 0.2],
      [0.4, 0.6],
    ],
    startedAt: 1000,
    finishedAt: null,
    ttlMs: 3000,
  }

  // Inactive before start(): sync does not create any window
  controller.sync({ items: [sampleStroke], now: 1000 })
  assert.equal(windows.length, 0)

  // Start targeting secondary display 2; stays idle until items arrive
  controller.start({ displayId: '2', enabled: true })
  controller.sync({ items: [], now: 1000 })
  assert.equal(windows.length, 0)

  // First non-empty sync creates transparent click-through overlay on display 2
  controller.sync({ items: [sampleStroke], now: 1000 })
  assert.equal(windows.length, 1)
  const win = windows[0]

  assert.equal(win.options.x, 1920)
  assert.equal(win.options.y, 0)
  assert.equal(win.options.width, 2560)
  assert.equal(win.options.height, 1440)
  assert.equal(win.options.frame, false)
  assert.equal(win.options.transparent, true)
  assert.equal(win.options.backgroundColor, '#00000000')
  assert.equal(win.options.resizable, false)
  assert.equal(win.options.movable, false)
  assert.equal(win.options.minimizable, false)
  assert.equal(win.options.maximizable, false)
  assert.equal(win.options.fullscreenable, false)
  assert.equal(win.options.skipTaskbar, true)
  assert.equal(win.options.focusable, false)
  assert.equal(win.options.alwaysOnTop, true)
  assert.equal(win.options.hasShadow, false)
  assert.equal(win.options.show, false)
  assert.equal(win.options.webPreferences.contextIsolation, true)
  assert.equal(win.options.webPreferences.nodeIntegration, false)
  assert.equal(win.options.webPreferences.sandbox, true)
  assert.equal(win.options.webPreferences.backgroundThrottling, false)
  assert.ok(win.options.webPreferences.preload.endsWith('stream-overlay-preload.cjs'))

  assert.deepEqual(win.calls.setIgnoreMouseEvents, [[true]])
  assert.deepEqual(win.calls.setContentProtection, [[true]])
  assert.deepEqual(win.calls.setAlwaysOnTop, [[true, 'screen-saver']])
  assert.deepEqual(win.calls.setVisibleOnAllWorkspaces, [[true, { visibleOnFullScreen: true }]])
  assert.deepEqual(win.webContents.windowOpenHandler(), { action: 'deny' })

  let navPrevented = false
  win.webContents.emit('will-navigate', {
    preventDefault() {
      navPrevented = true
    },
  })
  assert.equal(navPrevented, true)
  assert.ok(win.calls.loadFile[0].endsWith('stream-overlay.html'))
  assert.equal(win.isVisible(), false)

  // Spoofed ready event from another frame must be ignored
  ipcMain.emit('stream-overlay:ready', { senderFrame: { id: 'evil-frame' } })
  assert.equal(win.isVisible(), false)
  assert.equal(win.webContents.sent.length, 0)

  // Genuine ready event delivers payload and calls showInactive()
  ipcMain.emit('stream-overlay:ready', { senderFrame: win.webContents.mainFrame })
  assert.equal(win.calls.showInactive, 1)
  assert.equal(win.isVisible(), true)
  assert.equal(win.webContents.sent.length, 1)
  assert.equal(win.webContents.sent[0].channel, 'stream-overlay:sync')
  assert.equal(win.webContents.sent[0].payload.items.length, 1)

  // Subsequent sync sends immediately without calling showInactive again
  controller.sync({
    items: [
      sampleStroke,
      { id: 't1', kind: 'text', x: 0.5, y: 0.5, text: 'Watch out!', authorName: 'Mina', startedAt: 1200 },
    ],
    now: 1200,
  })
  assert.equal(win.calls.showInactive, 1)
  assert.equal(win.webContents.sent.length, 2)
  assert.equal(win.webContents.sent[1].payload.items.length, 2)

  // Empty items hides overlay and clears canvas for 0% idle GPU/CPU
  controller.sync({ items: [], now: 1500 })
  assert.equal(win.isVisible(), false)
  assert.equal(win.calls.hide, 1)
  assert.equal(win.webContents.sent[2].payload.items.length, 0)

  // Re-showing on new item calls showInactive again
  controller.sync({ items: [sampleStroke], now: 1600 })
  assert.equal(win.isVisible(), true)
  assert.equal(win.calls.showInactive, 2)

  // Display metric change updates bounds
  screen.setDisplays([
    {
      id: 1,
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    },
    {
      id: 2,
      bounds: { x: 1920, y: 0, width: 3840, height: 2160 },
      workArea: { x: 1920, y: 0, width: 3840, height: 2120 },
    },
  ])
  screen.emit('display-metrics-changed')
  assert.deepEqual(win.bounds, { x: 1920, y: 0, width: 3840, height: 2160 })

  // Removing target display falls back cleanly to primary display
  screen.setDisplays([
    {
      id: 1,
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    },
  ])
  screen.emit('display-removed')
  assert.deepEqual(win.bounds, { x: 0, y: 0, width: 1920, height: 1080 })

  // start({ enabled: false }) stops and hides overlay
  controller.start({ displayId: '1', enabled: false })
  assert.equal(win.isVisible(), false)
  controller.sync({ items: [sampleStroke], now: 2000 })
  assert.equal(win.isVisible(), false)

  // Re-enabling and recovering cleanly from render-process-gone
  controller.start({ displayId: '1', enabled: true })
  win.webContents.emit('render-process-gone')
  assert.equal(win.isDestroyed(), true)

  controller.sync({ items: [sampleStroke], now: 2200 })
  assert.equal(windows.length, 2)
  const win2 = windows[1]
  ipcMain.emit('stream-overlay:ready', { senderFrame: win2.webContents.mainFrame })
  assert.equal(win2.isVisible(), true)

  // destroy() destroys window and detaches all IPC and screen listeners
  assert.equal(ipcMain.listenerCount('stream-overlay:ready'), 1)
  assert.equal(screen.listenerCount('display-metrics-changed'), 1)
  assert.equal(screen.listenerCount('display-removed'), 1)

  controller.destroy()
  assert.equal(win2.isDestroyed(), true)
  assert.equal(ipcMain.listenerCount('stream-overlay:ready'), 0)
  assert.equal(screen.listenerCount('display-metrics-changed'), 0)
  assert.equal(screen.listenerCount('display-removed'), 0)

  // Post-destroy calls are safe no-ops
  controller.start({ displayId: '1', enabled: true })
  controller.sync({ items: [sampleStroke], now: 2500 })
  assert.equal(windows.length, 2)
})

test('stream-overlay.html renders all brushes, shapes, RTL/LTR text, fades smoothly and stops rAF on expiry', () => {
  const htmlPath = path.join(__dirname, '..', 'desktop', 'stream-overlay.html')
  const preloadPath = path.join(__dirname, '..', 'desktop', 'stream-overlay-preload.cjs')
  const html = fs.readFileSync(htmlPath, 'utf8')
  const preload = fs.readFileSync(preloadPath, 'utf8')

  assert.match(html, /Content-Security-Policy/)
  assert.match(html, /default-src 'none'/)
  assert.match(html, /pointer-events:\s*none/)
  assert.match(html, /window\.streamOverlay/)
  assert.match(preload, /exposeInMainWorld\('streamOverlay'/)
  assert.match(preload, /stream-overlay:ready/)
  assert.match(preload, /stream-overlay:sync/)

  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(scriptMatch, 'stream-overlay.html should contain an inline script')

  // Execute the inline renderer against a mock HiDPI Canvas 2D + rAF harness
  const drawOps = []
  const directions = new Set()
  const mockCtx = {
    direction: 'ltr',
    setTransform() {},
    clearRect() {
      drawOps.push('clearRect')
    },
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    arcTo() {},
    ellipse() {},
    stroke() {
      drawOps.push('stroke')
    },
    fill() {
      drawOps.push('fill')
    },
    fillRect() {
      drawOps.push('fillRect')
    },
    measureText(str) {
      return { width: String(str).length * 8 }
    },
    fillText(str) {
      directions.add(this.direction)
      drawOps.push(`fillText:${str}`)
    },
    strokeText(str) {
      directions.add(this.direction)
      drawOps.push(`strokeText:${str}`)
    },
  }

  let syncCb = null
  let readyCalled = 0
  let perfNow = 100
  let nextRafId = 1
  const rafQueue = new Map()

  const mockWindow = {
    innerWidth: 1920,
    innerHeight: 1080,
    devicePixelRatio: 1.5,
    addEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    streamOverlay: {
      ready() {
        readyCalled += 1
      },
      onSync(cb) {
        syncCb = cb
        return () => {}
      },
    },
  }

  const mockCanvas = {
    width: 0,
    height: 0,
    getContext: () => mockCtx,
  }
  const mockDocument = {
    getElementById: (id) => (id === 'canvas' ? mockCanvas : null),
  }
  const mockPerformance = { now: () => perfNow }
  const mockRAF = (cb) => {
    const id = nextRafId++
    rafQueue.set(id, cb)
    return id
  }
  const mockCancelRAF = (id) => {
    rafQueue.delete(id)
  }

  const runner = new Function(
    'window',
    'document',
    'performance',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    scriptMatch[1],
  )
  runner(mockWindow, mockDocument, mockPerformance, mockRAF, mockCancelRAF)

  assert.equal(readyCalled, 1)
  assert.equal(typeof syncCb, 'function')
  assert.equal(mockCanvas.width, 2880)
  assert.equal(mockCanvas.height, 1620)
  assert.equal(rafQueue.size, 0)

  const baseNow = 10_000
  const allItems = [
    ...['pen', 'neon', 'sparkle', 'plasma', 'rainbow', 'highlighter', 'chalk'].map((tool, i) => ({
      id: `brush-${tool}`,
      kind: 'stroke',
      tool,
      color: '#58eb8c',
      width: 6,
      authorName: i % 2 === 0 ? 'Kai' : 'آرش',
      points: [
        [0.05, 0.1 + i * 0.08],
        [0.25, 0.15 + i * 0.08],
        [0.45, 0.1 + i * 0.08],
      ],
      startedAt: baseNow - 500,
      finishedAt: baseNow,
      ttlMs: 3000,
      seed: i + 1,
    })),
    ...['arrow', 'rect', 'ellipse', 'line'].map((tool, i) => ({
      id: `shape-${tool}`,
      kind: 'shape',
      tool,
      color: '#ffc857',
      width: 5,
      authorName: 'Mina',
      x1: 0.55,
      y1: 0.1 + i * 0.18,
      x2: 0.85,
      y2: 0.22 + i * 0.18,
      startedAt: baseNow - 200,
      finishedAt: baseNow,
      ttlMs: 3000,
      seed: 100 + i,
    })),
    {
      id: 'text-pill',
      kind: 'text',
      tool: 'text',
      color: '#9b8cff',
      authorName: 'Mina',
      x: 0.02,
      y: 0.02,
      text: 'Look right here!',
      fontSize: 'md',
      textStyle: 'pill',
      startedAt: baseNow,
      finishedAt: baseNow,
      ttlMs: 3000,
      seed: 201,
    },
    {
      id: 'text-neon-rtl',
      kind: 'text',
      tool: 'text',
      color: '#ff4fd8',
      authorName: 'سارا',
      x: 0.98,
      y: 0.98,
      text: 'اینجا رو ببین!',
      fontSize: 'lg',
      textStyle: 'neon',
      startedAt: baseNow,
      finishedAt: baseNow,
      ttlMs: 3000,
      seed: 202,
    },
  ]

  const flushFrame = (nextPerfNow) => {
    perfNow = nextPerfNow
    const pending = [...rafQueue.entries()]
    rafQueue.clear()
    for (const [, cb] of pending) cb(perfNow)
  }

  syncCb(sanitizeOverlayPayload({ items: allItems, now: baseNow }))
  assert.equal(rafQueue.size, 1)

  // Frame 1: active rendering (0ms elapsed)
  flushFrame(116)
  assert.ok(drawOps.includes('stroke'))
  assert.ok(drawOps.includes('fill'))
  assert.ok(drawOps.includes('fillRect'))
  assert.ok(drawOps.includes('fillText:Look right here!'))
  assert.ok(drawOps.includes('strokeText:اینجا رو ببین!'))
  assert.ok(directions.has('ltr'))
  assert.ok(directions.has('rtl'))
  assert.equal(rafQueue.size, 1)

  // Frame 2: during last 650ms fade window (2600ms elapsed)
  flushFrame(100 + 2600)
  assert.equal(rafQueue.size, 1)

  // Frame 3: past 3000ms ttl -> all items locally pruned and rAF stops automatically!
  flushFrame(100 + 3100)
  assert.equal(rafQueue.size, 0)

  // Persistent item (ttlMs: 0) stays rendered past 3000ms until explicitly cleared
  syncCb(
    sanitizeOverlayPayload({
      items: [
        {
          id: 'stay-forever',
          kind: 'text',
          x: 0.3,
          y: 0.3,
          text: 'Pinned',
          fontSize: 'sm',
          textStyle: 'pill',
          authorName: 'Kai',
          startedAt: baseNow,
          finishedAt: baseNow,
          ttlMs: 0,
        },
      ],
      now: baseNow,
    }),
  )
  flushFrame(100 + 60_000)
  assert.equal(rafQueue.size, 1)

  // Clearing with empty items stops rAF immediately
  syncCb({ items: [], now: baseNow + 60_000 })
  assert.equal(rafQueue.size, 0)
})

test('createStreamOverlay supports interactive borderless host annotation dock and restores click-through on close', () => {
  const { screen, ipcMain, BrowserWindow, windows } = createMockHarness([
    {
      id: 1,
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    },
  ])

  const receivedPackets = []
  const receivedControls = []
  const controller = createStreamOverlay({
    BrowserWindow,
    screen,
    ipcMain,
    iconPath: 'desktop/icon.png',
    onHostPacket: (p) => receivedPackets.push(p),
    onHostControl: (a) => receivedControls.push(a),
  })

  controller.setAnnotate({
    enabled: true,
    displayId: '1',
    hostId: 'host-1',
    selfName: 'Alex',
    tool: 'pen',
    color: '#b5f369',
    width: 2,
    fadeSeconds: 3,
  })
  assert.equal(windows.length, 1)
  const win = windows[0]

  ipcMain.emit('stream-overlay:ready', { senderFrame: win.webContents.mainFrame })
  assert.equal(win.isVisible(), true)
  assert.deepEqual(win.calls.setIgnoreMouseEvents.at(-1), [false])

  // Overlay forwards host drawing packets and control events to main window
  const pkt = { t: 's', h: 'host-1', id: 's1', n: 'Alex', c: '#b5f369', tool: 'pen', w: 2, p: [0.2, 0.3], ttl: 3000, seed: 1 }
  ipcMain.emit('stream-overlay:packet', { senderFrame: win.webContents.mainFrame }, pkt)
  assert.equal(receivedPackets.length, 1)
  assert.equal(receivedPackets[0].id, 's1')

  // Switching to pass-through mode uses forward: true so hovering the top dock still works
  ipcMain.emit('stream-overlay:mouse-ignore', { senderFrame: win.webContents.mainFrame }, true)
  assert.deepEqual(win.calls.setIgnoreMouseEvents.at(-1), [true, { forward: true }])

  // Closing the top dock restores click-through and hides overlay when empty
  ipcMain.emit('stream-overlay:control', { senderFrame: win.webContents.mainFrame }, { type: 'close' })
  assert.equal(receivedControls.length, 1)
  assert.equal(receivedControls[0].type, 'close')
  assert.equal(win.isVisible(), false)
  assert.deepEqual(win.calls.setIgnoreMouseEvents.at(-1), [true])

  controller.destroy()
})
