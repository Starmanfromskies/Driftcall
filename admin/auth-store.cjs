const fs = require('node:fs')
const path = require('node:path')
const { randomBytes } = require('node:crypto')

function defaultCrypto() {
  try {
    const { safeStorage } = require('electron')
    if (safeStorage) return safeStorage
  } catch {}
  return null
}

function normalizeHost(host) {
  return String(host ?? '')
    .trim()
    .toLowerCase()
}

function normalizePort(port) {
  const n = Number(port)
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 22
}

function makeSshKey(host, port) {
  const h = normalizeHost(host)
  if (!h) return ''
  return `${h}:${normalizePort(port)}`
}

function createAuthStore(userDataDir, cryptoAdapter) {
  const vaultPath = path.join(userDataDir, 'admin-vault.json')

  function getCrypto() {
    return cryptoAdapter !== undefined ? cryptoAdapter : defaultCrypto()
  }

  function available() {
    const c = getCrypto()
    try {
      return Boolean(c && typeof c.isEncryptionAvailable === 'function' && c.isEncryptionAvailable())
    } catch {
      return false
    }
  }

  function encryptJson(obj) {
    const c = getCrypto()
    if (!available() || !c) throw Error('Secure credential storage is unavailable on this device.')
    const buf = c.encryptString(JSON.stringify(obj))
    return Buffer.isBuffer(buf) ? buf.toString('base64') : Buffer.from(buf).toString('base64')
  }

  function decryptJson(blob) {
    const c = getCrypto()
    if (!blob || !available() || !c) return null
    try {
      const plain = c.decryptString(Buffer.from(String(blob), 'base64'))
      return JSON.parse(plain)
    } catch {
      return null
    }
  }

  function readVault() {
    try {
      if (!fs.existsSync(vaultPath)) return { version: 1, login: null, ssh: {} }
      const parsed = JSON.parse(fs.readFileSync(vaultPath, 'utf8'))
      return {
        version: 1,
        login: parsed?.login && typeof parsed.login === 'object' ? parsed.login : null,
        ssh: parsed?.ssh && typeof parsed.ssh === 'object' && !Array.isArray(parsed.ssh) ? parsed.ssh : {},
      }
    } catch {
      return { version: 1, login: null, ssh: {} }
    }
  }

  function writeVault(data) {
    fs.mkdirSync(userDataDir, { recursive: true })
    const tmp = vaultPath + '.tmp-' + process.pid + '-' + Date.now() + '-' + randomBytes(4).toString('hex')
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 })
    fs.renameSync(tmp, vaultPath)
    try {
      fs.chmodSync(vaultPath, 0o600)
    } catch {}
  }

  function getLoginMeta() {
    const { login } = readVault()
    const hasSavedLogin = Boolean(login && typeof login.secret === 'string' && login.secret.length > 0 && login.username)
    return {
      hasSavedLogin,
      username: hasSavedLogin ? String(login.username) : '',
      helloEnabled: hasSavedLogin ? Boolean(login.helloEnabled) : false,
      savedAt: hasSavedLogin ? Number(login.savedAt) || 0 : 0,
    }
  }

  function saveLogin({ username, password, helloEnabled = false }) {
    const user = String(username ?? '').trim()
    const pass = String(password ?? '')
    if (!user || !pass) throw Error('Username and password are required.')
    const vault = readVault()
    const savedAt = Date.now()
    vault.login = {
      username: user,
      helloEnabled: Boolean(helloEnabled),
      savedAt,
      secret: encryptJson({ username: user, password: pass }),
    }
    writeVault(vault)
    return getLoginMeta()
  }

  function loadLogin() {
    const { login } = readVault()
    if (!login || typeof login.secret !== 'string') return null
    const decoded = decryptJson(login.secret)
    if (!decoded || typeof decoded.username !== 'string' || typeof decoded.password !== 'string') return null
    return {
      username: decoded.username,
      password: decoded.password,
      helloEnabled: Boolean(login.helloEnabled),
      savedAt: Number(login.savedAt) || 0,
    }
  }

  function clearLogin() {
    const vault = readVault()
    if (vault.login) {
      vault.login = null
      writeVault(vault)
    }
  }

  function findSshEntry(sshMap, host, port) {
    const h = normalizeHost(host)
    if (!h || !sshMap) return null
    const hasPort = port !== undefined && port !== null && String(port).trim() !== ''
    if (hasPort) {
      const exact = `${h}:${normalizePort(port)}`
      if (Object.hasOwn(sshMap, exact) && sshMap[exact]) return { key: exact, record: sshMap[exact] }
    }
    const matches = Object.entries(sshMap).filter(([, rec]) => rec && normalizeHost(rec.host) === h)
    if (!matches.length) return null
    matches.sort((a, b) => (Number(b[1].savedAt) || 0) - (Number(a[1].savedAt) || 0))
    return { key: matches[0][0], record: matches[0][1] }
  }

  function safeSshMeta(rec) {
    if (!rec) return null
    return {
      host: normalizeHost(rec.host),
      port: normalizePort(rec.port),
      username: String(rec.username || 'root'),
      method: String(rec.method || 'password'),
      hasPassword: Boolean(rec.hasPassword),
      hasSudo: Boolean(rec.hasSudo),
      keyPath: String(rec.keyPath || ''),
      savedAt: Number(rec.savedAt) || 0,
    }
  }

  function getSshMeta(host, port) {
    const found = findSshEntry(readVault().ssh, host, port)
    return found ? safeSshMeta(found.record) : null
  }

  function listSshMeta() {
    const { ssh } = readVault()
    const out = {}
    for (const [key, rec] of Object.entries(ssh)) {
      if (rec && rec.host) out[key] = safeSshMeta(rec)
    }
    return out
  }

  function saveSsh({ host, port = 22, username = 'root', method = 'password', password = '', sudo = '', keyPath = '' }) {
    const h = normalizeHost(host)
    if (!h) throw Error('SSH host is required.')
    const p = normalizePort(port)
    const key = makeSshKey(h, p)
    const vault = readVault()
    const savedAt = Date.now()
    const passStr = String(password ?? '')
    const sudoStr = String(sudo ?? '')
    vault.ssh[key] = {
      host: h,
      port: p,
      username: String(username || 'root').trim(),
      method: String(method || 'password'),
      hasPassword: passStr.length > 0,
      hasSudo: sudoStr.length > 0,
      keyPath: String(keyPath || ''),
      savedAt,
      secret: encryptJson({ password: passStr, sudo: sudoStr }),
    }
    writeVault(vault)
    return safeSshMeta(vault.ssh[key])
  }

  function loadSsh(host, port) {
    const found = findSshEntry(readVault().ssh, host, port)
    if (!found) return null
    const rec = found.record
    const decoded = decryptJson(rec.secret)
    if (!decoded) return null
    return {
      ...safeSshMeta(rec),
      password: String(decoded.password ?? ''),
      sudo: String(decoded.sudo ?? ''),
    }
  }

  function clearSsh(host, port) {
    const vault = readVault()
    const h = normalizeHost(host)
    if (!h) return
    const hasPort = port !== undefined && port !== null && String(port).trim() !== ''
    let changed = false
    if (hasPort) {
      const exact = `${h}:${normalizePort(port)}`
      if (Object.hasOwn(vault.ssh, exact)) {
        delete vault.ssh[exact]
        changed = true
      }
    }
    if (!changed) {
      const found = findSshEntry(vault.ssh, h, port)
      if (found) {
        delete vault.ssh[found.key]
        changed = true
      }
    }
    if (changed) writeVault(vault)
  }

  return {
    path: vaultPath,
    available,
    getLoginMeta,
    saveLogin,
    loadLogin,
    clearLogin,
    getSshMeta,
    listSshMeta,
    saveSsh,
    loadSsh,
    clearSsh,
  }
}

module.exports = { createAuthStore, makeSshKey, normalizeHost, normalizePort }
