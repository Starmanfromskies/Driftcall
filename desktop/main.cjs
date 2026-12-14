const {
  app,
  BrowserWindow,
  session,
  desktopCapturer,
  dialog,
  shell,
  ipcMain,
  clipboard,
  safeStorage,
  Notification,
  Tray,
  Menu,
  nativeImage,
  systemPreferences,
  screen,
} = require('electron')
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto')
const { spawn } = require('node:child_process')
const updates = require('./update.cjs')
const appSettings = require('./settings.cjs')
const { trayAnimator } = require('./tray.cjs')
const { openingRect, normal, minimum, expandWindow } = require('./launch.cjs')
const network = require('./network.cjs')
app.setName('Lucid')
// Keep the existing account, preferences, Chromium storage and single-instance lock.
const profile = path.join(app.getPath('appData'), 'Driftcall')
fs.mkdirSync(profile, { recursive: true })
app.setPath('userData', profile)
app.setPath('sessionData', profile)
app.on('window-all-closed', () => app.quit())
app.setAppUserModelId('app.driftcall.desktop')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
let win,
  tray,
  wave,
  quitting = false,
  selection,
  available = [],
  latest,
  updating = false,
  settings = { ...appSettings.defaults }
if (!app.requestSingleInstanceLock()) app.quit()
else {
  // A sign-in launch while Lucid is already running leaves the window as it is.
  app.on('second-instance', (_event, argv) => {
    if (!appSettings.launchedHidden(argv)) showWindow()
  })
  app.on('before-quit', () => {
    quitting = true
  })
  app.on('will-quit', () => {
    wave?.stop()
    tray?.destroy()
  })
  app.whenReady().then(start)
}

function showWindow() {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

let lastMenuKey
function updateTray(state = {}) {
  wave.update(state)
  const { signedIn, inCall, channelName, muted, deafened, sharing } = state
  const key = JSON.stringify([signedIn, inCall, channelName, muted, deafened, sharing])
  if (key === lastMenuKey) return
  lastMenuKey = key
  // Keep call and capture timers responsive even in the tray.
  if (!win.webContents.isDestroyed() && win.webContents.getBackgroundThrottling() === !!inCall)
    win.webContents.setBackgroundThrottling(!inCall)
  const items = [{ label: 'Open Lucid', click: showWindow }]
  const send = (action) => () => {
    if (action === 'settings' || action === 'show-call') showWindow()
    win.webContents.send('tray-action', action)
  }
  const status = ['Lucid']
  if (signedIn && inCall) {
    const channel = String(channelName ?? '').replace(/[\r\n]/g, ' ')
    status.push(channel, deafened ? 'Deafened' : muted ? 'Mic muted' : 'Mic on')
    if (sharing) status.push('Sharing screen')
    items.push(
      { type: 'separator' },
      { label: 'Show call · ' + channel.replaceAll('&', '&&'), click: send('show-call') },
      { label: muted ? 'Unmute microphone' : 'Mute microphone', click: send('mute') },
      { label: deafened ? 'Undeafen' : 'Deafen', click: send('deafen') },
    )
    if (sharing) items.push({ label: 'Stop sharing', click: send('stop-share') })
    items.push({ label: 'Leave call', click: send('leave') })
  }
  if (signedIn)
    items.push({ type: 'separator' }, { label: 'Voice and video settings', click: send('settings') })
  items.push({ type: 'separator' }, { label: 'Quit Lucid', click: () => app.quit() })
  tray.setToolTip(status.join(' · '))
  tray.setContextMenu(Menu.buildFromTemplate(items))
}

async function start() {
  const folder = app.getPath('userData'),
    sessionFile = path.join(folder, 'account.bin'),
    inviteFile = path.join(folder, 'owner-invite'),
    settingsFile = path.join(folder, 'settings.json')
  settings = appSettings.load(settingsFile)
  const ses = session.defaultSession
  await ses.setProxy({ mode: 'direct' })
  network.init(folder)
  // Limit the renderer's dynamic connect-src to pinned Lucid hosts.
  ses.webRequest.onBeforeRequest((details, done) => {
    const url = new URL(details.url)
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) return done({})
    const endpoint = network.lookup(url.hostname)
    done({
      cancel:
        !endpoint ||
        Number(url.port || 443) !== (endpoint.port ?? 443) ||
        !['https:', 'wss:'].includes(url.protocol) ||
        (endpoint !== network.core && !/^\/rtc(?:\/|$)/.test(url.pathname)),
    })
  })
  ses.setCertificateVerifyProc(({ hostname, certificate }, done) => {
    const endpoint = network.lookup(hostname)
    if (!endpoint) return done(-2)
    try {
      const cert = new crypto.X509Certificate(certificate.data)
      return done(cert.fingerprint256 === endpoint.pin ? 0 : -2)
    } catch {
      return done(-2)
    }
  })
  const allowed = (contents, permission) =>
    contents === win?.webContents &&
    ['media', 'display-capture', 'speaker-selection', 'fullscreen'].includes(permission)
  ses.setPermissionCheckHandler(allowed)
  ses.setPermissionRequestHandler((contents, permission, done) => done(allowed(contents, permission)))
  ses.setDisplayMediaRequestHandler((req, done) => {
    const choice = selection
    selection = null
    if (!choice || req.frame !== win.webContents.mainFrame) return done({})
    done({ video: choice.source, ...(choice.audio && req.audioRequested ? { audio: 'loopback' } : {}) })
  })
  const startHidden = appSettings.launchedHidden(process.argv)
  const area = screen.getPrimaryDisplay().workArea
  win = new BrowserWindow({
    title: 'Lucid',
    ...(startHidden
      ? { ...normal, minWidth: minimum.width, minHeight: minimum.height }
      : {
          width: Math.min(area.width, normal.width),
          height: Math.min(area.height, normal.height),
          resizable: false,
          maximizable: false,
        }),
    frame: false,
    show: false,
    backgroundColor: '#141519',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      additionalArguments: startHidden ? [] : ['--lucid-intro'],
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: true,
    },
  })
  if (!startHidden) win.setShape([openingRect(win.getBounds(), 0)])
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  require('./tenor.cjs')(win)
  tray = new Tray(path.join(__dirname, 'icon.png'))
  wave = trayAnimator(tray, () => systemPreferences.getAnimationSettings().prefersReducedMotion)
  tray.on('click', showWindow)
  function syncMotion() {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return
    const hidden = !win.isVisible() || win.isMinimized()
    win.webContents.send('window-motion', hidden, !win.isFocused())
  }
  for (const event of ['show', 'hide', 'minimize', 'restore', 'focus', 'blur']) win.on(event, syncMotion)
  win.webContents.on('did-finish-load', syncMotion)
  win.webContents.on('render-process-gone', () => updateTray())
  updateTray()
  // Windows can end the session without sending Electron's before-quit event.
  win.on('session-end', () => {
    quitting = true
  })
  win.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    if (settings.closeToTray) win.hide()
    else app.quit()
  })
  // A sign-in launch with --hidden stays in the tray until the user opens it.
  win.once('ready-to-show', () => {
    if (!startHidden) win.show()
  })
  // Only the app's own top-level page may use the desktop bridge.
  const trusted = (event) => !win.isDestroyed() && event.senderFrame === win.webContents.mainFrame
  const handle = (name, fn) =>
    ipcMain.handle(name, (event, ...args) => {
      if (!trusted(event)) throw Error('Unknown window')
      return fn(...args)
    })
  const on = (name, fn) =>
    ipcMain.on(name, (event, ...args) => {
      if (trusted(event)) fn(...args)
    })
  let expansion
  handle('expand', () => {
    if (startHidden) return
    return (expansion ??= expandWindow(
      win,
      screen,
      systemPreferences.getAnimationSettings().prefersReducedMotion,
    ))
  })
  on('tray-state', (state) => updateTray(state && typeof state === 'object' ? state : {}))
  const loginItem = (values) =>
    appSettings.loginItem(values, {
      packaged: app.isPackaged,
      appPath: app.getAppPath(),
      execPath: process.execPath,
    })
  // Task Manager can disable the sign-in entry. Report what Windows will actually do.
  const currentSettings = () => {
    if (!settings.openAtLogin || process.platform !== 'win32') return { ...settings }
    const { path: file, args } = loginItem(settings)
    const login = app.getLoginItemSettings({ path: file, args })
    return { ...settings, openAtLogin: login.executableWillLaunchAtLogin ?? login.openAtLogin }
  }
  handle('probeNodes', network.probe)
  handle('mediaUrl', network.mediaUrl)
  handle('appSettings', currentSettings)
  handle('setAppSettings', (changes) => {
    const next = appSettings.merge(settings, changes)
    const updateLogin = 'openAtLogin' in changes || 'startHidden' in changes
    if (updateLogin) app.setLoginItemSettings(loginItem(next))
    try {
      appSettings.save(settingsFile, next)
      settings = next
    } catch (error) {
      if (updateLogin) app.setLoginItemSettings(loginItem(settings))
      throw error
    }
    return currentSettings()
  })
  handle('init', () => {
    let invite = '',
      token = ''
    try {
      token = safeStorage.decryptString(fs.readFileSync(sessionFile))
    } catch {}
    try {
      invite = fs.readFileSync(inviteFile, 'utf8').trim()
    } catch {}
    return { version: app.getVersion(), token, invite }
  })
  handle('session', (token) => {
    if (token) {
      fs.writeFileSync(sessionFile, safeStorage.encryptString(token))
      fs.rmSync(inviteFile, { force: true })
    } else fs.rmSync(sessionFile, { force: true })
  })
  handle('copy', (text) => clipboard.writeText(text))
  handle('icon', (png, { frames, muted }) => {
    const icon = png
      ? nativeImage.createFromDataURL(png)
      : nativeImage.createFromPath(path.join(__dirname, 'icon.png'))
    const dots = nativeImage.createFromDataURL(muted)
    const animation = frames.map((frame) => nativeImage.createFromDataURL(frame))
    if (
      !icon.isEmpty() &&
      !dots.isEmpty() &&
      animation.length &&
      animation.every((frame) => !frame.isEmpty())
    ) {
      win.setIcon(icon)
      wave.icons({ idle: icon, muted: dots, frames: animation })
    }
  })
  handle('download', async (id, name, token) => {
    const base = path.basename(name).replace(/[<>:"|?*\x00-\x1f]/g, '_')
    const result = await dialog.showSaveDialog(win, {
      defaultPath: path.join(app.getPath('downloads'), base),
    })
    if (result.canceled) return
    await require('./download.cjs')(id, result.filePath, token, (n) => {
      if (!win.isDestroyed()) win.webContents.send('transfer-progress', id, n)
    })
  })
  handle('open', async (link) => {
    const url = new URL(link)
    if (['https:', 'http:'].includes(url.protocol)) await shell.openExternal(url.href)
  })
  handle('save', async (name, data) => {
    const base = path.basename(name).replace(/[<>:"|?*\x00-\x1f]/g, '_')
    const result = await dialog.showSaveDialog(win, {
      defaultPath: path.join(app.getPath('downloads'), base),
    })
    if (result.canceled) return false
    await fs.promises.writeFile(result.filePath, Buffer.from(data, 'base64'))
    if (process.platform === 'win32')
      await fs.promises
        .writeFile(result.filePath + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n')
        .catch(() => {})
    return true
  })
  handle('sources', async () => {
    available = await desktopCapturer.getSources({
      types: ['window', 'screen'],
      thumbnailSize: { width: 384, height: 216 },
    })
    return available.map(({ id, name, thumbnail }) => ({ id, name, thumbnail: thumbnail.toDataURL() }))
  })
  handle('select', (id, audio) => {
    const source = available.find((s) => s.id === id)
    available = []
    if (!source) throw Error('Choose a window or screen again.')
    selection = { source, audio }
  })
  handle('check', async () => {
    latest = await updates.check(app.getVersion())
    return latest ? { version: latest.version, size: latest.size } : null
  })
  handle('upgrade', async () => {
    if (updating || !latest) throw Error('Check for updates again.')
    updating = true
    try {
      const file = await updates.install(latest, app.getPath('temp'), (n) =>
        win.webContents.send('progress', n),
      )
      // The compact updater and NSIS show their own progress and prompts, so keep them visible.
      const child = spawn(file, [], { detached: true, stdio: 'ignore', windowsHide: false })
      await new Promise((resolve, reject) => {
        child.once('spawn', resolve)
        child.once('error', reject)
      })
      child.unref()
      app.quit()
    } finally {
      updating = false
    }
  })
  on('chrome', (what) => {
    if (what === 'min') win.minimize()
    if (what === 'max') win.isMaximized() ? win.unmaximize() : win.maximize()
    if (what === 'close') win.close()
  })
  on('notify', (title, body) => {
    if (win.isFocused() || typeof title !== 'string' || typeof body !== 'string') return
    // The renderer plays Lucid's own sounds on the selected output.
    const note = new Notification({ title, body, silent: true, icon: path.join(__dirname, 'icon.png') })
    note.on('click', showWindow)
    note.show()
  })
  win.loadFile(path.join(__dirname, '../dist/index.html'))
}
