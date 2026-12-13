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
} = require('electron')
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto')
const { spawn } = require('node:child_process')
const updates = require('./update.cjs')
const { host, pin } = require('./host.json')
app.setName('Driftcall')
app.on('window-all-closed', () => app.quit())
app.setAppUserModelId('app.driftcall.desktop')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
let win,
  tray,
  quitting = false,
  selection,
  available = [],
  latest,
  updating = false
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', showWindow)
  app.on('before-quit', () => {
    quitting = true
  })
  app.on('will-quit', () => tray?.destroy())
  app.whenReady().then(start)
}

function showWindow() {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function updateTray({ signedIn, inCall, channelName, muted, deafened, sharing } = {}) {
  const items = [{ label: 'Open Driftcall', click: showWindow }]
  const send = (action) => () => {
    if (action === 'settings' || action === 'show-call') showWindow()
    win.webContents.send('tray-action', action)
  }
  const status = ['Driftcall']
  if (signedIn && inCall) {
    const channel = channelName.replace(/[\r\n]/g, ' ')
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
  items.push({ type: 'separator' }, { label: 'Quit Driftcall', click: () => app.quit() })
  tray.setToolTip(status.join(' · '))
  tray.setContextMenu(Menu.buildFromTemplate(items))
}

async function start() {
  const folder = app.getPath('userData'),
    sessionFile = path.join(folder, 'account.bin'),
    inviteFile = path.join(folder, 'owner-invite')
  const ses = session.defaultSession
  await ses.setProxy({ mode: 'direct' })
  ses.setCertificateVerifyProc(({ hostname, certificate }, done) => {
    if (hostname !== host) return done(-3)
    try {
      const cert = new crypto.X509Certificate(certificate.data)
      return done(cert.fingerprint256 === pin ? 0 : -2)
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
  win = new BrowserWindow({
    title: 'Driftcall',
    width: 1260,
    height: 824,
    minWidth: 1000,
    minHeight: 660,
    frame: false,
    show: false,
    backgroundColor: '#141519',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  require('./tenor.cjs')(win)
  tray = new Tray(path.join(__dirname, 'icon.png'))
  tray.on('click', showWindow)
  updateTray()
  ipcMain.on('tray-state', (event, state) => {
    if (event.senderFrame === win.webContents.mainFrame) updateTray(state)
  })
  // Windows can end the session without sending Electron's before-quit event.
  win.on('session-end', () => {
    quitting = true
  })
  win.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    win.hide()
  })
  win.once('ready-to-show', () => win.show())
  const handle = (name, fn) =>
    ipcMain.handle(name, (event, ...args) => {
      if (event.senderFrame !== win.webContents.mainFrame) throw Error('Unknown window')
      return fn(...args)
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
  handle('icon', (png) => {
    const icon = png
      ? nativeImage.createFromDataURL(png)
      : nativeImage.createFromPath(path.join(__dirname, 'icon.png'))
    if (!icon.isEmpty()) {
      win.setIcon(icon)
      tray.setImage(icon)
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
    if (updating || !latest) return
    updating = true
    try {
      const file = await updates.install(latest, app.getPath('temp'), (n) =>
        win.webContents.send('progress', n),
      )
      const child = spawn(file, [], { detached: true, stdio: 'ignore', windowsHide: true })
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
  ipcMain.on('chrome', (_, what) => {
    if (what === 'min') win.minimize()
    if (what === 'max') win.isMaximized() ? win.unmaximize() : win.maximize()
    if (what === 'close') win.close()
  })
  ipcMain.on('notify', (_, title, body) => {
    if (win.isFocused()) return
    const note = new Notification({ title, body, icon: path.join(__dirname, 'icon.png') })
    note.on('click', showWindow)
    note.show()
  })
  win.loadFile(path.join(__dirname, '../dist/index.html'))
}
