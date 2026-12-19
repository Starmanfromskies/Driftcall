import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const CATEGORIES = ['media', 'updates', 'files', 'chat', 'relay']
const USER_CATEGORIES = new Set(['chat', 'files', 'media'])
const VALID_RANGES = new Set(['today', '7d', 'month', '30d', 'all'])
const DAY_MS = 86400000

const SCHEMA = `
CREATE TABLE IF NOT EXISTS traffic_servers(
  kind TEXT NOT NULL,
  serverId INTEGER NOT NULL,
  rx INTEGER DEFAULT 0,
  tx INTEGER DEFAULT 0,
  chatRx INTEGER DEFAULT 0,
  chatTx INTEGER DEFAULT 0,
  filesRx INTEGER DEFAULT 0,
  filesTx INTEGER DEFAULT 0,
  updatesRx INTEGER DEFAULT 0,
  updatesTx INTEGER DEFAULT 0,
  relayRx INTEGER DEFAULT 0,
  relayTx INTEGER DEFAULT 0,
  mediaRx INTEGER DEFAULT 0,
  mediaTx INTEGER DEFAULT 0,
  hostRx INTEGER DEFAULT 0,
  hostTx INTEGER DEFAULT 0,
  updatedAt INTEGER DEFAULT 0,
  resetAt INTEGER DEFAULT 0,
  PRIMARY KEY(kind, serverId)
);
CREATE TABLE IF NOT EXISTS traffic_daily(
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  serverId INTEGER NOT NULL,
  rx INTEGER DEFAULT 0,
  tx INTEGER DEFAULT 0,
  chatRx INTEGER DEFAULT 0,
  chatTx INTEGER DEFAULT 0,
  filesRx INTEGER DEFAULT 0,
  filesTx INTEGER DEFAULT 0,
  updatesRx INTEGER DEFAULT 0,
  updatesTx INTEGER DEFAULT 0,
  relayRx INTEGER DEFAULT 0,
  relayTx INTEGER DEFAULT 0,
  mediaRx INTEGER DEFAULT 0,
  mediaTx INTEGER DEFAULT 0,
  hostRx INTEGER DEFAULT 0,
  hostTx INTEGER DEFAULT 0,
  PRIMARY KEY(day, kind, serverId)
);
CREATE TABLE IF NOT EXISTS traffic_users(
  userId INTEGER PRIMARY KEY,
  rx INTEGER DEFAULT 0,
  tx INTEGER DEFAULT 0,
  chatRx INTEGER DEFAULT 0,
  chatTx INTEGER DEFAULT 0,
  filesRx INTEGER DEFAULT 0,
  filesTx INTEGER DEFAULT 0,
  mediaRx INTEGER DEFAULT 0,
  mediaTx INTEGER DEFAULT 0,
  updatedAt INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS traffic_user_daily(
  day TEXT NOT NULL,
  userId INTEGER NOT NULL,
  rx INTEGER DEFAULT 0,
  tx INTEGER DEFAULT 0,
  chatRx INTEGER DEFAULT 0,
  chatTx INTEGER DEFAULT 0,
  filesRx INTEGER DEFAULT 0,
  filesTx INTEGER DEFAULT 0,
  mediaRx INTEGER DEFAULT 0,
  mediaTx INTEGER DEFAULT 0,
  PRIMARY KEY(day, userId)
);
CREATE TABLE IF NOT EXISTS traffic_cursors(
  key TEXT PRIMARY KEY,
  value INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);
`

export function monotonicDelta(current, previous, { treatFirstAsZero = false } = {}) {
  if (!Number.isFinite(current) || current < 0) return 0
  if (previous == null || !Number.isFinite(previous) || previous < 0) {
    return treatFirstAsZero ? 0 : Math.floor(current)
  }
  if (current >= previous) return Math.floor(current - previous)
  return Math.floor(current)
}

export function readHostNic() {
  try {
    const raw = readFileSync('/proc/net/dev', 'utf8').trim()
    if (!raw) return null
    let rx = 0
    let tx = 0
    for (const line of raw.split('\n').slice(2)) {
      const idx = line.indexOf(':')
      if (idx === -1) continue
      const nic = line.slice(0, idx).trim()
      if (!nic || nic === 'lo') continue
      const fields = line.slice(idx + 1).trim().split(/\s+/)
      const r = Number(fields[0])
      const t = Number(fields[8])
      if (Number.isFinite(r) && r >= 0) rx += r
      if (Number.isFinite(t) && t >= 0) tx += t
    }
    return { rx: Math.floor(rx), tx: Math.floor(tx) }
  } catch {
    return null
  }
}

function parseSystemdByteValue(raw) {
  if (typeof raw !== 'string') return null
  let s = raw.trim()
  const eq = s.indexOf('=')
  if (eq !== -1) s = s.slice(eq + 1).trim()
  if (!s || s === '[not set]' || s === '18446744073709551615') return null
  if (!/^\d+$/.test(s)) return null
  const n = Number(s)
  if (!Number.isSafeInteger(n) || n < 0) return null
  return n
}

export async function readSystemdIpAccounting(units) {
  const result = {}
  if (process.platform !== 'linux' || !Array.isArray(units) || !units.length) return result
  await Promise.all(
    units.map(async (unit) => {
      if (typeof unit !== 'string' || !unit.trim()) return
      try {
        const { stdout } = await execFileAsync(
          'systemctl',
          ['show', '--property=IPIngressBytes,IPEgressBytes', '--value', unit],
          { timeout: 2000 },
        )
        const lines = String(stdout || '').split(/\r?\n/)
        const rx = parseSystemdByteValue(lines[0])
        const tx = parseSystemdByteValue(lines[1])
        if (rx !== null || tx !== null) {
          result[unit] = { rx, tx }
        }
      } catch {}
    }),
  )
  return result
}

export function utcDay(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10)
}

function emptyServerCounters() {
  return {
    rx: 0,
    tx: 0,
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
}

function emptyUserCounters() {
  return {
    rx: 0,
    tx: 0,
    chatRx: 0,
    chatTx: 0,
    filesRx: 0,
    filesTx: 0,
    mediaRx: 0,
    mediaTx: 0,
  }
}

function toFullPeriod(row) {
  const rx = Number(row?.rx) || 0
  const tx = Number(row?.tx) || 0
  return {
    rx,
    tx,
    total: rx + tx,
    chatRx: Number(row?.chatRx) || 0,
    chatTx: Number(row?.chatTx) || 0,
    filesRx: Number(row?.filesRx) || 0,
    filesTx: Number(row?.filesTx) || 0,
    updatesRx: Number(row?.updatesRx) || 0,
    updatesTx: Number(row?.updatesTx) || 0,
    relayRx: Number(row?.relayRx) || 0,
    relayTx: Number(row?.relayTx) || 0,
    mediaRx: Number(row?.mediaRx) || 0,
    mediaTx: Number(row?.mediaTx) || 0,
    hostRx: Number(row?.hostRx) || 0,
    hostTx: Number(row?.hostTx) || 0,
  }
}

function addIntoTotals(target, src) {
  target.rx += src.rx
  target.tx += src.tx
  target.total = target.rx + target.tx
  target.chatRx += src.chatRx
  target.chatTx += src.chatTx
  target.filesRx += src.filesRx
  target.filesTx += src.filesTx
  target.updatesRx += src.updatesRx
  target.updatesTx += src.updatesTx
  target.relayRx += src.relayRx
  target.relayTx += src.relayTx
  target.mediaRx += src.mediaRx
  target.mediaTx += src.mediaTx
  target.hostRx += src.hostRx
  target.hostTx += src.hostTx
}

function hasAnyServerDelta(d) {
  return (
    d.rx > 0 ||
    d.tx > 0 ||
    d.hostRx > 0 ||
    d.hostTx > 0 ||
    d.chatRx > 0 ||
    d.chatTx > 0 ||
    d.filesRx > 0 ||
    d.filesTx > 0 ||
    d.updatesRx > 0 ||
    d.updatesTx > 0 ||
    d.relayRx > 0 ||
    d.relayTx > 0 ||
    d.mediaRx > 0 ||
    d.mediaTx > 0
  )
}

function dayList(startTs, endTs) {
  const s = new Date(startTs)
  const e = new Date(endTs)
  const startUtc = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate())
  const endUtc = Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate())
  const days = []
  for (let cur = startUtc; cur <= endUtc; cur += DAY_MS) {
    days.push(new Date(cur).toISOString().slice(0, 10))
  }
  return days
}

function unitEntries(unitStats) {
  if (!unitStats) return []
  if (unitStats instanceof Map) return [...unitStats.entries()]
  if (typeof unitStats === 'object') return Object.entries(unitStats)
  return []
}

function safeNonNegInt(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0
}

export function createCoreTraffic({
  db,
  run: runFn,
  get: getFn,
  all: allFn,
  transaction: txFn,
  config,
  flushMs = 15000,
  pollMs = 30000,
  units = ['drift-media.service'],
  readNic = readHostNic,
  readUnits = readSystemdIpAccounting,
  now = () => Date.now(),
}) {
  const stmts = new Map()
  const prepare = (sql) => {
    if (!stmts.has(sql)) stmts.set(sql, db.prepare(sql))
    return stmts.get(sql)
  }
  const run = runFn || ((sql, ...args) => prepare(sql).run(...args))
  const get = getFn || ((sql, ...args) => prepare(sql).get(...args))
  const all = allFn || ((sql, ...args) => prepare(sql).all(...args))
  const transaction =
    txFn ||
    ((fn) => {
      db.exec('BEGIN IMMEDIATE')
      try {
        const res = fn()
        db.exec('COMMIT')
        return res
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
    })

  db.exec(SCHEMA)
  run("INSERT OR IGNORE INTO traffic_servers(kind,serverId) VALUES('core',0)")

  const pendingServers = new Map() // `${day}\0${kind}\0${serverId}` -> { day, kind, serverId, delta }
  const pendingUsers = new Map() // `${day}\0${userId}` -> { day, userId, delta }

  let flushTimer = null
  let pollTimer = null
  let polling = false
  let closed = false
  let lastPrunedDay = ''

  const UPSERT_SERVER_SQL = `
    INSERT INTO traffic_servers(
      kind,serverId,rx,tx,chatRx,chatTx,filesRx,filesTx,updatesRx,updatesTx,relayRx,relayTx,mediaRx,mediaTx,hostRx,hostTx,updatedAt,resetAt
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)
    ON CONFLICT(kind,serverId) DO UPDATE SET
      rx=rx+excluded.rx,
      tx=tx+excluded.tx,
      chatRx=chatRx+excluded.chatRx,
      chatTx=chatTx+excluded.chatTx,
      filesRx=filesRx+excluded.filesRx,
      filesTx=filesTx+excluded.filesTx,
      updatesRx=updatesRx+excluded.updatesRx,
      updatesTx=updatesTx+excluded.updatesTx,
      relayRx=relayRx+excluded.relayRx,
      relayTx=relayTx+excluded.relayTx,
      mediaRx=mediaRx+excluded.mediaRx,
      mediaTx=mediaTx+excluded.mediaTx,
      hostRx=hostRx+excluded.hostRx,
      hostTx=hostTx+excluded.hostTx,
      updatedAt=excluded.updatedAt
  `

  const UPSERT_DAILY_SQL = `
    INSERT INTO traffic_daily(
      day,kind,serverId,rx,tx,chatRx,chatTx,filesRx,filesTx,updatesRx,updatesTx,relayRx,relayTx,mediaRx,mediaTx,hostRx,hostTx
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(day,kind,serverId) DO UPDATE SET
      rx=rx+excluded.rx,
      tx=tx+excluded.tx,
      chatRx=chatRx+excluded.chatRx,
      chatTx=chatTx+excluded.chatTx,
      filesRx=filesRx+excluded.filesRx,
      filesTx=filesTx+excluded.filesTx,
      updatesRx=updatesRx+excluded.updatesRx,
      updatesTx=updatesTx+excluded.updatesTx,
      relayRx=relayRx+excluded.relayRx,
      relayTx=relayTx+excluded.relayTx,
      mediaRx=mediaRx+excluded.mediaRx,
      mediaTx=mediaTx+excluded.mediaTx,
      hostRx=hostRx+excluded.hostRx,
      hostTx=hostTx+excluded.hostTx
  `

  const UPSERT_USER_SQL = `
    INSERT INTO traffic_users(
      userId,rx,tx,chatRx,chatTx,filesRx,filesTx,mediaRx,mediaTx,updatedAt
    ) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(userId) DO UPDATE SET
      rx=rx+excluded.rx,
      tx=tx+excluded.tx,
      chatRx=chatRx+excluded.chatRx,
      chatTx=chatTx+excluded.chatTx,
      filesRx=filesRx+excluded.filesRx,
      filesTx=filesTx+excluded.filesTx,
      mediaRx=mediaRx+excluded.mediaRx,
      mediaTx=mediaTx+excluded.mediaTx,
      updatedAt=excluded.updatedAt
  `

  const UPSERT_USER_DAILY_SQL = `
    INSERT INTO traffic_user_daily(
      day,userId,rx,tx,chatRx,chatTx,filesRx,filesTx,mediaRx,mediaTx
    ) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(day,userId) DO UPDATE SET
      rx=rx+excluded.rx,
      tx=tx+excluded.tx,
      chatRx=chatRx+excluded.chatRx,
      chatTx=chatTx+excluded.chatTx,
      filesRx=filesRx+excluded.filesRx,
      filesTx=filesTx+excluded.filesTx,
      mediaRx=mediaRx+excluded.mediaRx,
      mediaTx=mediaTx+excluded.mediaTx
  `

  function applyServerDelta(day, kind, serverId, d, ts) {
    run(
      UPSERT_SERVER_SQL,
      kind,
      serverId,
      d.rx,
      d.tx,
      d.chatRx,
      d.chatTx,
      d.filesRx,
      d.filesTx,
      d.updatesRx,
      d.updatesTx,
      d.relayRx,
      d.relayTx,
      d.mediaRx,
      d.mediaTx,
      d.hostRx,
      d.hostTx,
      ts,
    )
    run(
      UPSERT_DAILY_SQL,
      day,
      kind,
      serverId,
      d.rx,
      d.tx,
      d.chatRx,
      d.chatTx,
      d.filesRx,
      d.filesTx,
      d.updatesRx,
      d.updatesTx,
      d.relayRx,
      d.relayTx,
      d.mediaRx,
      d.mediaTx,
      d.hostRx,
      d.hostTx,
    )
  }

  function record(category, rxBytes, txBytes, userId = null) {
    if (closed || !CATEGORIES.includes(category)) return
    const rx = Number.isFinite(rxBytes) && rxBytes > 0 ? Math.floor(rxBytes) : 0
    const tx = Number.isFinite(txBytes) && txBytes > 0 ? Math.floor(txBytes) : 0
    if (rx === 0 && tx === 0) return

    const day = utcDay(now())
    const skey = `${day}:core:0`
    let sEntry = pendingServers.get(skey)
    if (!sEntry) {
      sEntry = { day, kind: 'core', serverId: 0, delta: emptyServerCounters() }
      pendingServers.set(skey, sEntry)
    }
    sEntry.delta.rx += rx
    sEntry.delta.tx += tx
    sEntry.delta[category + 'Rx'] += rx
    sEntry.delta[category + 'Tx'] += tx

    if (Number.isSafeInteger(userId) && userId > 0 && USER_CATEGORIES.has(category)) {
      const ukey = `${day}:${userId}`
      let uEntry = pendingUsers.get(ukey)
      if (!uEntry) {
        uEntry = { day, userId, delta: emptyUserCounters() }
        pendingUsers.set(ukey, uEntry)
      }
      uEntry.delta.rx += rx
      uEntry.delta.tx += tx
      uEntry.delta[category + 'Rx'] += rx
      uEntry.delta[category + 'Tx'] += tx
    }
  }

  function flush() {
    if (closed) return
    if (pendingServers.size === 0 && pendingUsers.size === 0) return
    const ts = now()
    transaction(() => {
      for (const { day, kind, serverId, delta } of pendingServers.values()) {
        if (!hasAnyServerDelta(delta)) continue
        applyServerDelta(day, kind, serverId, delta, ts)
      }
      for (const { day, userId, delta } of pendingUsers.values()) {
        if (delta.rx === 0 && delta.tx === 0) continue
        run(
          UPSERT_USER_SQL,
          userId,
          delta.rx,
          delta.tx,
          delta.chatRx,
          delta.chatTx,
          delta.filesRx,
          delta.filesTx,
          delta.mediaRx,
          delta.mediaTx,
          ts,
        )
        run(
          UPSERT_USER_DAILY_SQL,
          day,
          userId,
          delta.rx,
          delta.tx,
          delta.chatRx,
          delta.chatTx,
          delta.filesRx,
          delta.filesTx,
          delta.mediaRx,
          delta.mediaTx,
        )
      }
    })
    pendingServers.clear()
    pendingUsers.clear()
  }

  function ingestRemote(kind, serverId, snapshot) {
    if (closed) return
    if ((kind !== 'core' && kind !== 'node') || !Number.isSafeInteger(serverId) || serverId < 0) return
    if (!snapshot || typeof snapshot !== 'object') return

    const ts = now()
    const day = utcDay(ts)

    transaction(() => {
      const delta = emptyServerCounters()
      const cursorUpdates = []

      const cats = snapshot.categories && typeof snapshot.categories === 'object' ? snapshot.categories : null
      if (cats) {
        for (const cat of CATEGORIES) {
          const cObj = cats[cat]
          if (!cObj || typeof cObj !== 'object') continue
          for (const dir of ['rx', 'tx']) {
            const raw = cObj[dir]
            if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) continue
            const curVal = Math.floor(raw)
            const key = `${kind}:${serverId}:${cat}:${dir}`
            const prevRow = get('SELECT value FROM traffic_cursors WHERE key=?', key)
            const prev = prevRow ? prevRow.value : null
            const d = monotonicDelta(curVal, prev, { treatFirstAsZero: false })
            if (d > 0) {
              delta[dir] += d
              delta[cat + (dir === 'rx' ? 'Rx' : 'Tx')] += d
            }
            cursorUpdates.push([key, curVal, ts])
          }
        }
      }

      const host = snapshot.host && typeof snapshot.host === 'object' ? snapshot.host : null
      if (host) {
        const treatFirstAsZero = !snapshot.hostPersistent
        for (const dir of ['rx', 'tx']) {
          const raw = host[dir]
          if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) continue
          const curVal = Math.floor(raw)
          const key = `${kind}:${serverId}:host:${dir}`
          const prevRow = get('SELECT value FROM traffic_cursors WHERE key=?', key)
          const prev = prevRow ? prevRow.value : null
          const d = monotonicDelta(curVal, prev, { treatFirstAsZero })
          if (d > 0) {
            delta[dir === 'rx' ? 'hostRx' : 'hostTx'] += d
          }
          cursorUpdates.push([key, curVal, ts])
        }
      }

      for (const [key, val, updatedAt] of cursorUpdates) {
        run('INSERT OR REPLACE INTO traffic_cursors(key,value,updatedAt) VALUES(?,?,?)', key, val, updatedAt)
      }

      if (hasAnyServerDelta(delta)) {
        applyServerDelta(day, kind, serverId, delta, ts)
      } else {
        run(
          'INSERT OR IGNORE INTO traffic_servers(kind,serverId,updatedAt) VALUES(?,?,?)',
          kind,
          serverId,
          ts,
        )
        run('UPDATE traffic_servers SET updatedAt=? WHERE kind=? AND serverId=?', ts, kind, serverId)
      }
    })
  }

  async function pollSystem() {
    if (closed || polling) return
    polling = true
    try {
      const [unitStats, nic] = await Promise.all([
        typeof readUnits === 'function' && Array.isArray(units) && units.length
          ? Promise.resolve(readUnits(units)).catch(() => null)
          : Promise.resolve(null),
        typeof readNic === 'function' ? Promise.resolve(readNic()).catch(() => null) : Promise.resolve(null),
      ])
      if (closed) return

      const ts = now()
      const day = utcDay(ts)

      transaction(() => {
        const delta = emptyServerCounters()
        const cursorUpdates = []

        for (const [uName, stats] of unitEntries(unitStats)) {
          if (!stats || typeof stats !== 'object') continue
          for (const dir of ['rx', 'tx']) {
            const raw = stats[dir]
            if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) continue
            const curVal = Math.floor(raw)
            const key = `unit:${uName}:${dir}`
            const prevRow = get('SELECT value FROM traffic_cursors WHERE key=?', key)
            const prev = prevRow ? prevRow.value : null
            const d = monotonicDelta(curVal, prev, { treatFirstAsZero: false })
            if (d > 0) {
              delta[dir] += d
              delta[dir === 'rx' ? 'mediaRx' : 'mediaTx'] += d
            }
            cursorUpdates.push([key, curVal, ts])
          }
        }

        if (nic && typeof nic === 'object') {
          for (const dir of ['rx', 'tx']) {
            const raw = nic[dir]
            if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) continue
            const curVal = Math.floor(raw)
            const key = `nic:core:0:${dir}`
            const prevRow = get('SELECT value FROM traffic_cursors WHERE key=?', key)
            const prev = prevRow ? prevRow.value : null
            const d = monotonicDelta(curVal, prev, { treatFirstAsZero: true })
            if (d > 0) {
              delta[dir === 'rx' ? 'hostRx' : 'hostTx'] += d
            }
            cursorUpdates.push([key, curVal, ts])
          }
        }

        for (const [key, val, updatedAt] of cursorUpdates) {
          run('INSERT OR REPLACE INTO traffic_cursors(key,value,updatedAt) VALUES(?,?,?)', key, val, updatedAt)
        }

        if (hasAnyServerDelta(delta)) {
          applyServerDelta(day, 'core', 0, delta, ts)
        }
      })
    } finally {
      polling = false
    }
  }

  function snapshotSelf() {
    flush()
    const row = get("SELECT * FROM traffic_servers WHERE kind='core' AND serverId=0") || emptyServerCounters()
    return {
      persistent: true,
      hostPersistent: true,
      rx: Number(row.rx) || 0,
      tx: Number(row.tx) || 0,
      categories: {
        chat: { rx: Number(row.chatRx) || 0, tx: Number(row.chatTx) || 0 },
        files: { rx: Number(row.filesRx) || 0, tx: Number(row.filesTx) || 0 },
        updates: { rx: Number(row.updatesRx) || 0, tx: Number(row.updatesTx) || 0 },
        relay: { rx: Number(row.relayRx) || 0, tx: Number(row.relayTx) || 0 },
        media: { rx: Number(row.mediaRx) || 0, tx: Number(row.mediaTx) || 0 },
      },
      host: {
        rx: Number(row.hostRx) || 0,
        tx: Number(row.hostTx) || 0,
      },
      updatedAt: Number(row.updatedAt) || 0,
    }
  }

  function reset({ kind = 'all', id = null } = {}) {
    if (closed) return
    flush()
    const ts = now()
    transaction(() => {
      if (kind === 'all') {
        run(
          `UPDATE traffic_servers SET
            rx=0,tx=0,chatRx=0,chatTx=0,filesRx=0,filesTx=0,
            updatesRx=0,updatesTx=0,relayRx=0,relayTx=0,mediaRx=0,mediaTx=0,
            hostRx=0,hostTx=0,updatedAt=?,resetAt=?`,
          ts,
          ts,
        )
        run(
          "INSERT OR IGNORE INTO traffic_servers(kind,serverId,updatedAt,resetAt) VALUES('core',0,?,?)",
          ts,
          ts,
        )
        run('DELETE FROM traffic_daily')
        run('DELETE FROM traffic_users')
        run('DELETE FROM traffic_user_daily')
      } else if (kind === 'core' || kind === 'node') {
        if (id == null || id === '') return
        const sid = Number(id)
        if (!Number.isSafeInteger(sid) || sid < 0) return
        run(
          `INSERT INTO traffic_servers(kind,serverId,updatedAt,resetAt) VALUES(?,?,?,?)
           ON CONFLICT(kind,serverId) DO UPDATE SET
             rx=0,tx=0,chatRx=0,chatTx=0,filesRx=0,filesTx=0,
             updatesRx=0,updatesTx=0,relayRx=0,relayTx=0,mediaRx=0,mediaTx=0,
             hostRx=0,hostTx=0,updatedAt=excluded.updatedAt,resetAt=excluded.resetAt`,
          kind,
          sid,
          ts,
          ts,
        )
        run('DELETE FROM traffic_daily WHERE kind=? AND serverId=?', kind, sid)
        if (kind === 'core' && sid === 0) {
          run('DELETE FROM traffic_users')
          run('DELETE FROM traffic_user_daily')
        }
      }
    })
  }

  function hasUsersTable() {
    return !!get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'")
  }

  function report({ range = 'all', servers = [] } = {}) {
    flush()
    const r = VALID_RANGES.has(range) ? range : 'all'
    const ts = now()
    const today = utcDay(ts)

    if (lastPrunedDay !== today) {
      const cutoff = utcDay(ts - 365 * DAY_MS)
      run('DELETE FROM traffic_daily WHERE day < ?', cutoff)
      run('DELETE FROM traffic_user_daily WHERE day < ?', cutoff)
      lastPrunedDay = today
    }

    let chartDays
    let periodStart = null
    if (r === 'today') {
      chartDays = dayList(ts, ts)
      periodStart = chartDays[0]
    } else if (r === '7d') {
      chartDays = dayList(ts - 6 * DAY_MS, ts)
      periodStart = chartDays[0]
    } else if (r === 'month') {
      const d = new Date(ts)
      const firstOfMonth = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)
      chartDays = dayList(firstOfMonth, ts)
      periodStart = chartDays[0]
    } else if (r === '30d') {
      chartDays = dayList(ts - 29 * DAY_MS, ts)
      periodStart = chartDays[0]
    } else {
      chartDays = dayList(ts - 29 * DAY_MS, ts)
      periodStart = null
    }

    const lifetimeRows = all('SELECT * FROM traffic_servers')
    const lifetimeMap = new Map()
    for (const row of lifetimeRows) {
      lifetimeMap.set(`${row.kind}:${row.serverId}`, row)
    }

    const periodMap = new Map()
    if (periodStart) {
      const periodRows = all(
        `SELECT kind, serverId,
          sum(rx) AS rx, sum(tx) AS tx,
          sum(chatRx) AS chatRx, sum(chatTx) AS chatTx,
          sum(filesRx) AS filesRx, sum(filesTx) AS filesTx,
          sum(updatesRx) AS updatesRx, sum(updatesTx) AS updatesTx,
          sum(relayRx) AS relayRx, sum(relayTx) AS relayTx,
          sum(mediaRx) AS mediaRx, sum(mediaTx) AS mediaTx,
          sum(hostRx) AS hostRx, sum(hostTx) AS hostTx
        FROM traffic_daily
        WHERE day >= ? AND day <= ?
        GROUP BY kind, serverId`,
        periodStart,
        today,
      )
      for (const row of periodRows) {
        periodMap.set(`${row.kind}:${row.serverId}`, row)
      }
    }

    const metaMap = new Map()
    for (const srv of Array.isArray(servers) ? servers : []) {
      if (!srv || (srv.kind !== 'core' && srv.kind !== 'node')) continue
      const sid = Number(srv.id)
      if (!Number.isSafeInteger(sid) || sid < 0) continue
      const key = `${srv.kind}:${sid}`
      metaMap.set(key, {
        kind: srv.kind,
        id: sid,
        key,
        name: srv.name || (srv.kind === 'core' ? (sid === 0 ? 'Core' : `Core #${sid}`) : `Node #${sid}`),
        host: srv.host || '',
        region: srv.region || '',
        online: !!srv.online,
        primary: !!srv.primary || (srv.kind === 'core' && sid === 0),
      })
    }

    for (const key of new Set([...lifetimeMap.keys(), ...periodMap.keys()])) {
      if (metaMap.has(key)) continue
      const [kind, rawId] = key.split(':')
      const sid = Number(rawId)
      metaMap.set(key, {
        kind,
        id: sid,
        key,
        name: kind === 'core' ? (sid === 0 ? 'Core' : `Core #${sid}`) : `Node #${sid}`,
        host: '',
        region: '',
        online: false,
        primary: kind === 'core' && sid === 0,
      })
    }

    const orderedMeta = [...metaMap.values()].sort((a, b) => {
      if (a.primary !== b.primary) return a.primary ? -1 : 1
      if (a.kind !== b.kind) return a.kind === 'core' ? -1 : 1
      return a.id - b.id
    })

    const totals = toFullPeriod(null)
    const serverEntries = orderedMeta.map((meta) => {
      const lifeRow = lifetimeMap.get(meta.key)
      const lifetime = toFullPeriod(lifeRow)
      const period = periodStart ? toFullPeriod(periodMap.get(meta.key)) : { ...lifetime }
      addIntoTotals(totals, period)
      return {
        ...meta,
        period,
        lifetime,
        updatedAt: Number(lifeRow?.updatedAt) || 0,
        resetAt: Number(lifeRow?.resetAt) || 0,
      }
    })

    const chartStart = chartDays[0]
    const dailyRows = all(
      `SELECT day, kind, serverId, rx, tx, chatRx, chatTx, filesRx, filesTx,
        updatesRx, updatesTx, relayRx, relayTx, mediaRx, mediaTx, hostRx, hostTx
       FROM traffic_daily
       WHERE day >= ? AND day <= ?
       ORDER BY day ASC, kind ASC, serverId ASC`,
      chartStart,
      today,
    )
    const dailyByDay = new Map()
    for (const day of chartDays) {
      dailyByDay.set(day, {
        day,
        rx: 0,
        tx: 0,
        total: 0,
        chat: 0,
        files: 0,
        updates: 0,
        relay: 0,
        media: 0,
        hostRx: 0,
        hostTx: 0,
        byServer: {},
      })
    }
    for (const row of dailyRows) {
      const entry = dailyByDay.get(row.day)
      if (!entry) continue
      const key = `${row.kind}:${row.serverId}`
      const rx = Number(row.rx) || 0
      const tx = Number(row.tx) || 0
      const chat = (Number(row.chatRx) || 0) + (Number(row.chatTx) || 0)
      const files = (Number(row.filesRx) || 0) + (Number(row.filesTx) || 0)
      const updates = (Number(row.updatesRx) || 0) + (Number(row.updatesTx) || 0)
      const relay = (Number(row.relayRx) || 0) + (Number(row.relayTx) || 0)
      const media = (Number(row.mediaRx) || 0) + (Number(row.mediaTx) || 0)
      const hostRx = Number(row.hostRx) || 0
      const hostTx = Number(row.hostTx) || 0
      entry.byServer[key] = {
        rx,
        tx,
        total: rx + tx,
        chat,
        files,
        updates,
        relay,
        media,
        hostRx,
        hostTx,
      }
      entry.rx += rx
      entry.tx += tx
      entry.total = entry.rx + entry.tx
      entry.chat += chat
      entry.files += files
      entry.updates += updates
      entry.relay += relay
      entry.media += media
      entry.hostRx += hostRx
      entry.hostTx += hostTx
    }

    const withUsers = hasUsersTable()
    let userRows = []
    if (!periodStart) {
      userRows = withUsers
        ? all(
            `SELECT t.userId, u.username, u.displayName,
              t.rx, t.tx, t.chatRx, t.chatTx, t.filesRx, t.filesTx, t.mediaRx, t.mediaTx, t.updatedAt
             FROM traffic_users t
             LEFT JOIN users u ON u.id = t.userId
             WHERE (t.rx + t.tx) > 0
             ORDER BY (t.rx + t.tx) DESC, t.userId ASC`,
          )
        : all(
            `SELECT userId, rx, tx, chatRx, chatTx, filesRx, filesTx, mediaRx, mediaTx, updatedAt
             FROM traffic_users
             WHERE (rx + tx) > 0
             ORDER BY (rx + tx) DESC, userId ASC`,
          )
    } else {
      userRows = withUsers
        ? all(
            `SELECT d.userId, u.username, u.displayName,
              sum(d.rx) AS rx, sum(d.tx) AS tx,
              sum(d.chatRx) AS chatRx, sum(d.chatTx) AS chatTx,
              sum(d.filesRx) AS filesRx, sum(d.filesTx) AS filesTx,
              sum(d.mediaRx) AS mediaRx, sum(d.mediaTx) AS mediaTx,
              coalesce(t.updatedAt, 0) AS updatedAt
             FROM traffic_user_daily d
             LEFT JOIN traffic_users t ON t.userId = d.userId
             LEFT JOIN users u ON u.id = d.userId
             WHERE d.day >= ? AND d.day <= ?
             GROUP BY d.userId
             HAVING (sum(d.rx) + sum(d.tx)) > 0
             ORDER BY (sum(d.rx) + sum(d.tx)) DESC, d.userId ASC`,
            periodStart,
            today,
          )
        : all(
            `SELECT d.userId,
              sum(d.rx) AS rx, sum(d.tx) AS tx,
              sum(d.chatRx) AS chatRx, sum(d.chatTx) AS chatTx,
              sum(d.filesRx) AS filesRx, sum(d.filesTx) AS filesTx,
              sum(d.mediaRx) AS mediaRx, sum(d.mediaTx) AS mediaTx,
              coalesce(t.updatedAt, 0) AS updatedAt
             FROM traffic_user_daily d
             LEFT JOIN traffic_users t ON t.userId = d.userId
             WHERE d.day >= ? AND d.day <= ?
             GROUP BY d.userId
             HAVING (sum(d.rx) + sum(d.tx)) > 0
             ORDER BY (sum(d.rx) + sum(d.tx)) DESC, d.userId ASC`,
            periodStart,
            today,
          )
    }

    const users = userRows.map((u) => {
      const rx = Number(u.rx) || 0
      const tx = Number(u.tx) || 0
      return {
        userId: u.userId,
        username: u.username || `user-${u.userId}`,
        displayName: u.displayName || u.username || `User #${u.userId}`,
        roleId: 'user',
        rx,
        tx,
        total: rx + tx,
        chatRx: Number(u.chatRx) || 0,
        chatTx: Number(u.chatTx) || 0,
        filesRx: Number(u.filesRx) || 0,
        filesTx: Number(u.filesTx) || 0,
        mediaRx: Number(u.mediaRx) || 0,
        mediaTx: Number(u.mediaTx) || 0,
        updatedAt: Number(u.updatedAt) || 0,
      }
    })

    return {
      range: r,
      generatedAt: ts,
      totals,
      servers: serverEntries,
      daily: [...dailyByDay.values()],
      users,
    }
  }

  function start() {
    if (closed || flushTimer) return
    flushTimer = setInterval(() => {
      try {
        flush()
      } catch {}
    }, flushMs)
    flushTimer.unref()
    pollTimer = setInterval(() => {
      pollSystem().catch(() => {})
    }, pollMs)
    pollTimer.unref()
    pollSystem().catch(() => {})
  }

  function stop() {
    if (flushTimer) {
      clearInterval(flushTimer)
      flushTimer = null
    }
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    if (!closed) {
      try {
        flush()
      } catch {}
      closed = true
    }
  }

  return {
    record,
    ingestRemote,
    pollSystem,
    flush,
    snapshotSelf,
    reset,
    report,
    start,
    stop,
  }
}

export function createNodeTraffic({
  stateFile = '',
  flushMs = 15000,
  pollMs = 30000,
  units = ['lucid-livekit.service', 'lucid-turn.service'],
  readNic = readHostNic,
  readUnits = readSystemdIpAccounting,
  now = () => Date.now(),
} = {}) {
  const state = {
    version: 1,
    categories: {
      chat: { rx: 0, tx: 0 },
      files: { rx: 0, tx: 0 },
      updates: { rx: 0, tx: 0 },
      relay: { rx: 0, tx: 0 },
      media: { rx: 0, tx: 0 },
    },
    host: { rx: 0, tx: 0 },
    cursors: {},
    updatedAt: 0,
  }

  if (typeof stateFile === 'string' && stateFile && existsSync(stateFile)) {
    try {
      const saved = JSON.parse(readFileSync(stateFile, 'utf8'))
      if (saved && typeof saved === 'object') {
        if (saved.categories && typeof saved.categories === 'object') {
          for (const cat of CATEGORIES) {
            if (saved.categories[cat] && typeof saved.categories[cat] === 'object') {
              state.categories[cat].rx = safeNonNegInt(saved.categories[cat].rx)
              state.categories[cat].tx = safeNonNegInt(saved.categories[cat].tx)
            }
          }
        }
        if (saved.host && typeof saved.host === 'object') {
          state.host.rx = safeNonNegInt(saved.host.rx)
          state.host.tx = safeNonNegInt(saved.host.tx)
        }
        if (saved.cursors && typeof saved.cursors === 'object') {
          for (const [k, v] of Object.entries(saved.cursors)) {
            if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
              state.cursors[k] = Math.floor(v)
            }
          }
        }
        state.updatedAt = safeNonNegInt(saved.updatedAt)
      }
    } catch {}
  }

  let dirty = false
  let flushTimer = null
  let pollTimer = null
  let polling = false
  let closed = false

  function record(category, rxBytes, txBytes) {
    if (closed || !CATEGORIES.includes(category)) return
    const rx = Number.isFinite(rxBytes) && rxBytes > 0 ? Math.floor(rxBytes) : 0
    const tx = Number.isFinite(txBytes) && txBytes > 0 ? Math.floor(txBytes) : 0
    if (rx === 0 && tx === 0) return
    state.categories[category].rx += rx
    state.categories[category].tx += tx
    state.updatedAt = now()
    dirty = true
  }

  async function pollSystem() {
    if (closed || polling) return
    polling = true
    try {
      const [unitStats, nic] = await Promise.all([
        typeof readUnits === 'function' && Array.isArray(units) && units.length
          ? Promise.resolve(readUnits(units)).catch(() => null)
          : Promise.resolve(null),
        typeof readNic === 'function' ? Promise.resolve(readNic()).catch(() => null) : Promise.resolve(null),
      ])
      if (closed) return

      const ts = now()
      let changed = false

      for (const [uName, stats] of unitEntries(unitStats)) {
        if (!stats || typeof stats !== 'object') continue
        for (const dir of ['rx', 'tx']) {
          const raw = stats[dir]
          if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) continue
          const curVal = Math.floor(raw)
          const key = `unit:${uName}:${dir}`
          const prev = Object.hasOwn(state.cursors, key) ? state.cursors[key] : null
          const d = monotonicDelta(curVal, prev, { treatFirstAsZero: false })
          if (d > 0) {
            state.categories.media[dir] += d
            state.updatedAt = ts
            changed = true
          }
          if (state.cursors[key] !== curVal) {
            state.cursors[key] = curVal
            changed = true
          }
        }
      }

      if (nic && typeof nic === 'object') {
        for (const dir of ['rx', 'tx']) {
          const raw = nic[dir]
          if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) continue
          const curVal = Math.floor(raw)
          const key = `nic:${dir}`
          const prev = Object.hasOwn(state.cursors, key) ? state.cursors[key] : null
          const d = monotonicDelta(curVal, prev, { treatFirstAsZero: true })
          if (d > 0) {
            state.host[dir] += d
            state.updatedAt = ts
            changed = true
          }
          if (state.cursors[key] !== curVal) {
            state.cursors[key] = curVal
            changed = true
          }
        }
      }

      if (changed) dirty = true
    } finally {
      polling = false
    }
  }

  function flush() {
    if (!stateFile || !dirty) return
    const tmp = `${stateFile}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
    try {
      mkdirSync(dirname(stateFile), { recursive: true })
      writeFileSync(tmp, JSON.stringify(state, null, 2))
      renameSync(tmp, stateFile)
      dirty = false
    } catch {
      try {
        unlinkSync(tmp)
      } catch {}
    }
  }

  function snapshot() {
    let rx = 0
    let tx = 0
    const categories = {}
    for (const cat of CATEGORIES) {
      const c = state.categories[cat]
      rx += c.rx
      tx += c.tx
      categories[cat] = { rx: c.rx, tx: c.tx }
    }
    return {
      persistent: Boolean(stateFile),
      hostPersistent: true,
      rx,
      tx,
      categories,
      host: { rx: state.host.rx, tx: state.host.tx },
      updatedAt: state.updatedAt,
    }
  }

  function start() {
    if (closed || flushTimer) return
    flushTimer = setInterval(() => {
      flush()
    }, flushMs)
    flushTimer.unref()
    pollTimer = setInterval(() => {
      pollSystem().catch(() => {})
    }, pollMs)
    pollTimer.unref()
    pollSystem().catch(() => {})
  }

  function stop() {
    if (flushTimer) {
      clearInterval(flushTimer)
      flushTimer = null
    }
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    flush()
    closed = true
  }

  return {
    record,
    pollSystem,
    flush,
    snapshot,
    start,
    stop,
  }
}
