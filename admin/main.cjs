const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const { join } = require('node:path')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const remote = require('./remote.cjs')
const root = app.isPackaged ? __dirname : join(__dirname, '..')
const net = require(join(root, 'desktop/network.cjs'))
const updates = require(join(root, 'desktop/update.cjs'))
app.setName('Lucid Admin')
app.setAppUserModelId('app.lucid.admin')
let win,
  token = '',
  legacy = false,
  busy = false,
  latest
const api = (name, body, session = token) => net.request(net.core, '/api/' + name, body, session, 30000)
const admin = (body) => api('admin', body)
async function logout() {
  const previous = token
  token = ''
  legacy = false
  if (previous) await api('logout', {}, previous).catch(() => {})
}
async function login(credentials) {
  await logout()
  try {
    token = (await api('adminLogin', credentials)).token
  } catch (e) {
    if (!/Please sign in again|Unknown action|Unknown route/.test(e.message)) throw e
    token = (await api('login', credentials)).token
    const state = await api('state', {})
    if (state.me !== state.ownerId) {
      await logout()
      throw Error('Only the Lucid owner can sign in.')
    }
    legacy = true
    return { legacy: true }
  }
  return admin({ op: 'dashboard' })
}
async function verify(host, port, fingerprint) {
  const key = host + ':' + port
  const path = join(app.getPath('userData'), 'ssh-hosts.json')
  let hosts = {}
  if (fs.existsSync(path)) hosts = JSON.parse(fs.readFileSync(path, 'utf8'))
  if (hosts[key]) return hosts[key] === fingerprint
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'SSH host verification',
    message: key,
    detail:
      'Compare this fingerprint with the one from your hosting provider before continuing.\n\n' + fingerprint,
    buttons: ['Cancel', 'Trust this key'],
    defaultId: 0,
    cancelId: 0,
  })
  if (response !== 1) return false
  hosts[key] = fingerprint
  fs.writeFileSync(path, JSON.stringify(hosts))
  return true
}
function progress(value) {
  if (!win.isDestroyed()) win.webContents.send('status', value)
}
async function action(name, b) {
  if (name === 'info') return { version: app.getVersion(), core: net.core.host }
  if (name === 'check') {
    latest = await updates.check(app.getVersion(), true)
    return latest?.version ?? null
  }
  if (name === 'install' && latest) {
    const file = await updates.install(
      latest,
      app.getPath('temp'),
      (n) => progress('Downloading ' + n + '%'),
      undefined,
      true,
    )
    await logout()
    const child = spawn(file, [], { detached: true, stdio: 'ignore', windowsHide: false })
    await new Promise((ok, no) => child.once('spawn', ok).once('error', no))
    child.unref()
    app.quit()
    return
  }
  if (name === 'login') return login({ username: b.username, password: b.password })
  if (name === 'logout') return logout()
  if (!token) throw Error('Sign in first.')
  if (name === 'remote') {
    if (legacy) {
      const state = await api('state', {})
      if (state.me !== state.ownerId || b.mode !== 'upgrade') throw Error('Owner access required.')
    } else {
      await admin({ op: 'dashboard' })
      if (b.mode === 'upgrade') throw Error('Core already supports administration.')
    }
    let release
    if (b.mode === 'publish') {
      const choice = await dialog.showOpenDialog(win, {
        title: 'Choose a signed update manifest',
        properties: ['openFile'],
        filters: [{ name: 'Signed manifest', extensions: ['json'] }],
      })
      if (choice.canceled) throw Error('Cancelled')
      release = require('./publish.cjs').prepare(choice.filePaths[0], updates)
    }
    let privateKey
    if (b.key) {
      const choice = await dialog.showOpenDialog(win, {
        title: 'Choose SSH private key',
        properties: ['openFile'],
      })
      if (choice.canceled) throw Error('Cancelled')
      privateKey = fs.readFileSync(choice.filePaths[0])
    }
    const result = await remote.run({ ...b, privateKey }, root, net.core.host, verify, progress, release)
    if (legacy) {
      await logout()
      return { upgraded: true }
    }
    if (result) await admin(result)
  } else if (name === 'manage' && b.op !== 'nodeAdd') {
    await admin(b)
    if (b.op === 'logout' && b.userId === b.self) {
      token = ''
      return null
    }
  } else if (name !== 'refresh') throw Error('Invalid operation.')
  return admin({ op: 'dashboard' })
}
if (!app.requestSingleInstanceLock()) app.quit()
else
  app.whenReady().then(() => {
    net.init(app.getPath('userData'))
    win = new BrowserWindow({
      width: 1280,
      height: 840,
      minWidth: 1060,
      minHeight: 690,
      autoHideMenuBar: true,
      backgroundColor: '#121417',
      icon: join(root, 'desktop/icon.png'),
      webPreferences: {
        preload: join(__dirname, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.session.setPermissionRequestHandler((_w, _p, cb) => cb(false))
    ipcMain.handle('action', async (event, name, b) => {
      if (event.senderFrame !== win.webContents.mainFrame) throw Error('Unknown window.')
      if (name === 'check') return action(name)
      if (busy && name !== 'info') throw Error('Wait for the current operation to finish.')
      if (name === 'info') return action(name)
      busy = true
      try {
        return await action(name, b)
      } finally {
        busy = false
      }
    })
    win.loadFile(join(__dirname, 'dist/index.html'))
    app.on('second-instance', () => {
      win.restore()
      win.focus()
    })
  })
app.on('window-all-closed', () => {
  void logout()
  app.quit()
})
