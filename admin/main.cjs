const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const { join } = require('node:path')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const smoke = process.argv.includes('--smoke-test')
app.setName('Lucid Admin')
app.setAppUserModelId('app.lucid.admin')
process.on('uncaughtException', (error) => {
  const detail = error instanceof Error ? error.stack || error.message : String(error)
  console.error('Lucid Admin startup failed:', detail)
  if (!smoke && app.isReady()) dialog.showErrorBox('Lucid Admin failed to start', detail)
  app.exit(1)
})
const root = app.isPackaged ? __dirname : join(__dirname, '..')
const net = require(join(root, 'desktop/network.cjs'))
const updates = require(join(root, 'desktop/update.cjs'))
let remote
const loadRemote = () => (remote ??= require('./remote.cjs'))
let generatedKey
let win,
  token = '',
  legacy = false,
  busy = false,
  latest
const api = (name, body, session = token) => net.request(net.core, '/api/' + name, body, session, 30000)
const admin = (body) => api('admin', body)
async function logout() {
  generatedKey = undefined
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
  if (win && !win.isDestroyed()) win.webContents.send('status', value)
}
async function action(name, b) {
  if (name === 'info') return { version: app.getVersion(), core: net.core.host }
  if (name === 'check') {
    latest = await updates.check(app.getVersion(), true)
    return latest ? { version: latest.version, size: latest.size } : null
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
  if (name === 'createKey') {
    if (typeof b.passphrase !== 'string' || b.passphrase.length < 12)
      throw Error('Use at least 12 characters for the new key passphrase.')
    const result = await dialog.showSaveDialog(win, {
      title: 'Save encrypted SSH private key on this PC',
      defaultPath: join(app.getPath('home'), '.ssh', 'lucid-media-ed25519'),
    })
    if (result.canceled) throw Error('Cancelled')
    if (fs.existsSync(result.filePath) || fs.existsSync(result.filePath + '.pub'))
      throw Error('Choose a new file name. Existing keys will be preserved.')
    const pair = require('ssh2').utils.generateKeyPairSync('ed25519', {
      passphrase: b.passphrase,
      cipher: 'aes256-ctr',
    })
    fs.writeFileSync(result.filePath, pair.private, { flag: 'wx', mode: 0o600 })
    fs.writeFileSync(result.filePath + '.pub', pair.public + '\n', { flag: 'wx', mode: 0o644 })
    generatedKey = result.filePath
    return { publicKey: pair.public.trim(), filename: require('node:path').basename(result.filePath) }
  }
  if (name === 'remote') {
    progress('Checking owner access')
    if (legacy) {
      const state = await api('state', {})
      if (state.me !== state.ownerId || b.mode !== 'upgrade') throw Error('Owner access required.')
    } else {
      await admin({ op: 'dashboard' })
      if (b.mode === 'gateway' && !b.endpoint) throw Error('Select a registered server.')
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
    if (b.method === 'paste') {
      privateKey =
        String(b.pasted || '')
          .trim()
          .replace(/\r/g, '') + '\n'
      if (privateKey.length > 65536 || !privateKey.startsWith('-----BEGIN '))
        throw Error('Paste a private key including its BEGIN and END lines.')
    } else if (b.method === 'generated') {
      if (!generatedKey) throw Error('Create a key or choose the saved file.')
      privateKey = fs.readFileSync(generatedKey)
    } else if (b.method === 'file') {
      const choice = await dialog.showOpenDialog(win, {
        title: 'Choose SSH private key',
        properties: ['openFile'],
      })
      if (choice.canceled) throw Error('Cancelled')
      privateKey = fs.readFileSync(choice.filePaths[0])
    }
    if (privateKey && require('ssh2').utils.parseKey(privateKey, b.password || undefined) instanceof Error)
      throw Error('Check the SSH private key and its passphrase.')
    const result = await loadRemote().run(
      { ...b, privateKey },
      root,
      net.core.host,
      verify,
      progress,
      release,
    )
    if (legacy || b.mode === 'upgrade') {
      await logout()
      return { upgraded: true }
    }
    if (result) {
      progress('Registering the media endpoint on the core')
      try {
        await admin(result)
      } catch (e) {
        throw Error(
          'Registration failed. ' + e.message + ' If already installed, retry with Register a prepared node.',
        )
      }
      progress('Checking the node heartbeat and public HTTPS port')
      const [registered] = net.parse([{ host: result.host, cert: result.cert }])
      let online = false
      for (let i = 0; i < 8; i++) {
        const d = await admin({ op: 'dashboard' })
        if (d.nodes.find((n) => n.host === result.host)?.online) {
          online = true
          break
        }
        await new Promise((resolve) => setTimeout(resolve, 1500))
      }
      if (!online) progress('Registered. Waiting for the gateway to reach the core. Check outbound HTTPS.')
      else {
        const reachable = await net.request(registered, '/health', null, null, 4500).catch(() => null)
        progress(
          reachable?.ok
            ? 'Node online. HTTPS verified from this PC.'
            : 'Registered. Public HTTPS is unreachable. Check DNS and inbound TCP ' + registered.port + '.',
        )
      }
    } else
      progress(
        b.mode === 'gateway' ? 'Media relay upgraded and verified.' : 'Signed update uploaded and verified',
      )
  } else if (name === 'diagReport') {
    return admin({ op: 'diagnosticsGet', reportId: b?.reportId })
  } else if (name === 'manage' && b.op !== 'nodeAdd') {
    await admin(b)
    if (b.op === 'logout' && b.userId === b.self) {
      token = ''
      return null
    }
  } else if (name !== 'refresh') throw Error('Invalid operation.')
  return admin({ op: 'dashboard' })
}
if (!smoke && !app.requestSingleInstanceLock()) app.quit()
else
  app.whenReady().then(() => {
    net.init(app.getPath('userData'))
    win = new BrowserWindow({
      width: 1280,
      height: 840,
      minWidth: 1060,
      minHeight: 690,
      show: !smoke,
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
    if (smoke) {
      loadRemote()
      require('./publish.cjs')
      win.webContents.once('did-finish-load', () => app.exit(0))
      win.webContents.once('did-fail-load', (_e, code, desc) => {
        console.error('Lucid Admin failed to load UI:', code, desc)
        app.exit(1)
      })
    }
    win.loadFile(join(__dirname, 'dist/index.html'))
    app.on('second-instance', () => {
      if (!win || win.isDestroyed()) return
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    })
  })
app.on('window-all-closed', () => {
  void logout()
  app.quit()
})
