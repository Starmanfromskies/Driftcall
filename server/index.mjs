import { createReadStream, createWriteStream, readFileSync } from 'node:fs'
import { unlink, stat } from 'node:fs/promises'
import { ingress } from './relay.mjs'
import { randomUUID, sign } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { createServer } from 'node:https'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { WebSocketServer, WebSocket } from 'ws'
import { createStore, RequestError } from './store.mjs'
import { livekit } from './livekit.mjs'

const MAX_BODY = 12 * 1024 * 1024
async function readJson(req, limit) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
    throw new RequestError('Expected JSON.', 415)
  if (Number(req.headers['content-length']) > limit) throw new RequestError('Request too large.', 413)
  let length = 0
  const parts = []
  for await (const chunk of req) {
    if ((length += chunk.length) > limit) throw new RequestError('Request too large.', 413)
    parts.push(chunk)
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString())
    if (body && typeof body === 'object' && !Array.isArray(body)) return body
  } catch {}
  throw new RequestError('Invalid JSON.')
}

function json(res, value = {}, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(value))
}

export async function serveUpdate(req, res, folder, name) {
  const path = join(folder, name)
  const file = await stat(path).catch(() => null)
  if (!file?.isFile()) throw new RequestError('File not found.', 404)
  const installer = !name.endsWith('.json')
  const headers = { 'Content-Type': installer ? 'application/octet-stream' : 'application/json' }
  let start = 0,
    end = file.size - 1
  if (installer) headers['Accept-Ranges'] = 'bytes'
  const range = installer && req.method === 'GET' && /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range || '')
  if (range) {
    if (range[1]) {
      start = Number(range[1])
      if (range[2]) end = Math.min(end, Number(range[2]))
    } else start = Math.max(0, file.size - Number(range[2]))
    if (start > end || start >= file.size) {
      res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + file.size }).end()
      return
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + file.size
  }
  res.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 })
  if (req.method === 'HEAD' || !file.size) return res.end()
  const stream = createReadStream(path, { start, end })
  res.on('close', () => stream.destroy())
  stream.on('error', () => res.destroy()).pipe(res)
}

export function start(config) {
  for (const key of ['DB', 'TLS_KEY', 'TLS_CERT', 'LK_KEY', 'LK_SECRET', 'UPDATES']) {
    if (!config[key]) throw Error('Missing configuration ' + key)
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
  const agents = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false })
  function broadcast(event, channelId) {
    const data = JSON.stringify(event)
    for (const ws of wss.clients) {
      if (!ws.session || ws.session.expires <= Date.now() || ws.readyState !== WebSocket.OPEN) continue
      if (channelId && !store.access(ws.session.userId, channelId)) continue
      ws.send(data)
    }
  }
  // Every state event makes each client refetch its whole state. The first change
  // after a quiet period goes out at once. Further changes within 50 ms share
  // one follow-up event sent at the end of that interval.
  let stateTimer = null
  let stateDirty = false
  function sendState() {
    broadcast({ type: 'state' })
    stateTimer = setTimeout(flushState, 50).unref()
  }
  function flushState() {
    stateTimer = null
    if (!stateDirty) return
    stateDirty = false
    sendState()
  }
  function changed() {
    if (stateTimer) stateDirty = true
    else sendState()
  }
  const lastEntrance = new Map()
  function announceEntrance(userId, serverId, channelId, respectCooldown = false) {
    const now = Date.now()
    if (respectCooldown && now - (lastEntrance.get(userId) ?? 0) < 45000) return
    const targets = store.entranceTargets(userId, serverId)
    if (!targets.length) return
    if (respectCooldown) lastEntrance.set(userId, now)
    for (const target of targets) {
      const payload = JSON.stringify({
        type: 'entrance',
        userId,
        serverId: target.serverId,
        ...(channelId ? { channelId } : {}),
        soundId: target.soundId,
      })
      for (const client of wss.clients) {
        if (
          !client.session ||
          client.session.userId === userId ||
          client.session.expires <= now ||
          client.readyState !== WebSocket.OPEN
        )
          continue
        if (!store.member(client.session.userId, target.serverId)) continue
        if (store.blocked(client.session.userId, userId)) continue
        client.send(payload)
      }
    }
  }
  const store = createStore(config, {
    changed,
    entrance(uid, sid) {
      announceEntrance(uid, sid, undefined, false)
    },
    message(channelId, userId, messageId, action, meta) {
      broadcast({ type: 'messages', channelId, userId, messageId, action, ...(meta || {}) }, channelId)
    },
    moveCall(cid, old, nodeId) {
      if (old) store.fleet.command(old, { type: 'close', cid })
      else rtc.closeRoom(cid)
      for (const ws of wss.clients)
        if (ws.voice?.voiceId === cid && ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'moveCall', channelId: cid, nodeId }))
        }
    },
    inRoom(uid, cid) {
      for (const ws of wss.clients)
        if (ws.session?.userId === uid && ws.voice?.voiceId === cid && ws.readyState === 1) return true
      return false
    },
    pings(uid) {
      for (const ws of wss.clients)
        if (ws.session?.userId === uid && ws.measured > Date.now() - 90000 && ws.readyState === 1)
          return ws.pings
    },
    deliver(uid, event) {
      let delivered = false
      for (const client of wss.clients) {
        if (
          !client.voiceActions ||
          client.session?.userId !== uid ||
          client.session.expires <= Date.now() ||
          client.readyState !== WebSocket.OPEN
        )
          continue
        if (event.type === 'moveVoice' && client.voice?.voiceId !== event.from) continue
        client.send(JSON.stringify(event))
        delivered = true
      }
      return delivered
    },
    presence(uid) {
      let online = false,
        voice,
        game
      for (const ws of wss.clients) {
        if (ws.session?.userId !== uid || ws.readyState !== WebSocket.OPEN) continue
        online = true
        voice ??= ws.voice
        game ??= ws.game
      }
      return { online, voice, game }
    },
    logout(hash) {
      for (const ws of wss.clients) if (ws.session?.hash === hash) ws.close(4001)
    },
    kick(uid, channelIds) {
      for (const ws of wss.clients) {
        if (ws.session?.userId === uid && channelIds.includes(ws.voice?.voiceId)) {
          ws.voice = null
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'disconnected' }))
        }
      }
      store.fleet.moderate(uid, channelIds)
      rtc.kick(uid, channelIds)
    },
    closeRooms(channelIds) {
      for (const ws of wss.clients) if (channelIds.includes(ws.voice?.voiceId)) ws.voice = null
      store.fleet.moderate(null, channelIds)
      for (const cid of channelIds) rtc.closeRoom(cid)
    },
  })
  const access = (uid, cid, nid) => store.voiceAccess(uid, cid) && store.fleet.allowed(uid, cid, nid)
  const rtc = livekit(config, { voiceAccess: (uid, cid) => access(uid, cid, 0) })
  const attempts = new Map()
  const heartbeat = setInterval(() => {
    const now = Date.now()
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate()
      else if (ws.session?.expires <= now) ws.close(4001)
      else {
        ws.alive = false
        ws.ping()
      }
    }
    for (const [ip, record] of attempts) if (record.until <= now) attempts.delete(ip)
  }, 20000)
  heartbeat.unref()

  wss.on('connection', (ws) => {
    ws.alive = true
    const timeout = setTimeout(() => ws.close(4001), 10000)
    ws.on('pong', () => {
      ws.alive = true
    })
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clearTimeout(timeout)
      if (ws.session && server.listening) {
        store.lastSeen(ws.session.userId)
        changed()
      }
    })
    ws.on('message', (raw) => {
      if (ws.readyState !== WebSocket.OPEN) return
      if (ws.session?.expires <= Date.now()) return ws.close(4001)
      let event
      try {
        event = JSON.parse(raw.toString())
      } catch {
        return ws.close(1007)
      }
      if (!ws.session) {
        const candidate = event?.type === 'auth' && store.authenticate(event.token)
        if (!candidate) return ws.close(4001)
        let alreadyOnline = false
        for (const other of wss.clients) {
          if (
            other !== ws &&
            other.session?.userId === candidate.userId &&
            other.readyState === WebSocket.OPEN
          ) {
            alreadyOnline = true
            break
          }
        }
        ws.session = candidate
        ws.voiceActions = event.voiceActions === true
        store.lastSeen(ws.session.userId)
        clearTimeout(timeout)
        ws.send(JSON.stringify({ type: 'ready' }))
        changed()
        if (!alreadyOnline) announceEntrance(ws.session.userId, undefined, undefined, true)
        return
      }
      const userId = ws.session.userId
      const channelId = event?.channelId
      if (event?.type === 'game') {
        const name =
          store.entitlements.allowed(userId, 'app.gameActivity') && typeof event.name === 'string'
            ? event.name.trim().slice(0, 100)
            : ''
        if (name && /[\x00-\x1f\\/]/.test(name)) return
        if (name === (ws.game?.name ?? '')) return
        const now = Date.now()
        if (name && ws.lastGame && now - ws.lastGame < 3000) return
        ws.lastGame = now
        ws.game = name
          ? {
              name,
              since: now,
              total: Number.isSafeInteger(event.total) ? Math.max(0, Math.min(event.total, 3153600000)) : 0,
            }
          : undefined
        changed()
        return
      }
      if (
        event?.type === 'pings' &&
        event.pings &&
        typeof event.pings === 'object' &&
        !Array.isArray(event.pings)
      ) {
        ws.pings = event.pings
        ws.measured = Date.now()
        return
      }
      if (event?.type === 'voice' && ws.voice && ws.voice.voiceId !== channelId)
        store.fleet.release(userId, ws.voice.voiceId, ws.voice.nodeId)
      if (event?.type === 'voice' && channelId === null) {
        ws.voice = null
        changed()
        return
      }
      if (!Number.isSafeInteger(channelId)) return
      const channel = store.access(userId, channelId)
      if (!channel || store.blockedChannel(channel)) return
      if (event.type === 'typing' && (!ws.lastTyping || Date.now() - ws.lastTyping >= 400)) {
        ws.lastTyping = Date.now()
        broadcast({ type: 'typing', userId, channelId }, channelId)
      } else if (event.type === 'voice' && channel.type !== 'text') {
        const entered = ws.voice?.voiceId !== channelId
        ws.voice = {
          voiceId: channelId,
          nodeId: store.fleet.assigned(channelId),
          streaming: !!event.streaming,
          muted: !!event.muted,
          deafened: !!event.deafened,
        }
        changed()
        if (entered && channel.serverId) announceEntrance(userId, channel.serverId, channelId, false)
      }
    })
  })

  const signingKey = readFileSync(config.TLS_KEY)
  let cached
  function directory() {
    const { nodes } = store.fleet.directory()
    const issued = Math.floor(Date.now() / 86400000) * 86400000
    const raw = JSON.stringify({ issued, nodes })
    if (cached?.raw !== raw)
      cached = {
        raw,
        value: {
          issued,
          nodes,
          signature: sign('sha256', Buffer.from('lucid-routes-v1\n' + raw), signingKey).toString('base64'),
        },
      }
    return cached.value
  }
  const server = createServer(
    {
      cert: readFileSync(config.TLS_CERT),
      key: readFileSync(config.TLS_KEY),
      maxHeaderSize: 65536,
      requestTimeout: 2 * 60 * 60 * 1000,
    },
    async (req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type,x-drift-meta')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      try {
        const path = req.url.split('?')[0]
        if (req.method === 'OPTIONS') return res.writeHead(204).end()
        if (req.method === 'GET' || req.method === 'HEAD') {
          if (path === '/health') return json(res, { ok: true })
          if (path === '/routes') return json(res, directory())
          const update =
            /^\/updates\/((?:admin-|linux-)?latest\.json|[A-Za-z0-9._-]+\.(?:exe|AppImage|deb))$/.exec(path)
          if (update) return await serveUpdate(req, res, config.UPDATES, update[1])
          if (/^\/rtc(?:\/v1)?(?:\/validate)?$/.test(path)) return rtc.validate(req, res)
        }
        const action = /^\/api\/([a-zA-Z]+)$/.exec(path)?.[1]
        if (!action || req.method !== 'POST') throw new RequestError('Unknown route.', 404)
        if (action === 'register' || action === 'login' || action === 'adminLogin') {
          const ip = relay.address(req.socket)
          let record = attempts.get(ip)
          if (!record || record.until <= Date.now()) {
            record = { count: 0, until: Date.now() + 60000 }
            attempts.set(ip, record)
          }
          if (++record.count > 30)
            throw new RequestError('Too many login attempts. Try again in one minute.', 429)
          return json(
            res,
            await store.login(await readJson(req, 16384), action === 'register', action === 'adminLogin'),
          )
        }
        const bearer = /^Bearer (\S+)$/i.exec(req.headers.authorization)?.[1]
        const session = store.authenticate(bearer)
        if (!session) throw new RequestError('Please sign in again.', 401)
        if (action === 'upload') {
          const size = Number(req.headers['content-length'])
          if (!Number.isSafeInteger(size) || size <= 8388608 || size > 1_000_000_000)
            throw new RequestError('Large files must be over 8 MiB and up to 1 GB.', 413)
          let meta
          try {
            meta = JSON.parse(Buffer.from(req.headers['x-drift-meta'], 'base64').toString('utf8'))
          } catch {
            throw new RequestError('Invalid upload.')
          }
          if (!Number.isSafeInteger(meta?.channelId)) throw new RequestError('Conversation unavailable.', 403)
          // Access, blocks, the member quota and free space are checked before any byte is stored.
          const release = await store.reserveUpload(session.userId, meta.channelId, size)
          const storageKey = randomUUID()
          const path = join(store.storage, storageKey)
          let result
          try {
            const out = createWriteStream(path, { flags: 'wx', mode: 0o600 })
            await pipeline(req, out)
            if (out.bytesWritten !== size) throw new RequestError('Upload incomplete.')
            if (!store.authenticate(bearer)) throw new RequestError('Please sign in again.', 401)
            result = store.send(
              session.userId,
              {
                channelId: meta.channelId,
                text: meta.text,
                replyTo: meta.replyTo,
                file: { name: meta.name },
              },
              { storageKey, size },
            )
          } catch (e) {
            await unlink(path).catch(() => {})
            throw e
          } finally {
            release()
          }
          return json(res, result)
        }
        const body = await readJson(
          req,
          action === 'send' || action === 'uploadPicture'
            ? MAX_BODY
            : action === 'diagReport'
              ? 131072
              : 65536,
        )
        // A slow upload can finish after the sender has signed out.
        if (!store.authenticate(bearer)) throw new RequestError('Please sign in again.', 401)
        if (action === 'download') {
          const file = store.download(session.userId, body.messageId)
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': file.size })
          await pipeline(createReadStream(file.path), res)
          return
        }
        return json(res, await store.api(session, action, body, relay.node(req.socket)))
      } catch (error) {
        if (res.headersSent) return res.destroy()
        if (error instanceof RequestError) json(res, { error: error.message }, error.status)
        else {
          console.error('Request failed.', error.code || error.name)
          json(res, { error: 'Server error. Try again.' }, 500)
        }
      }
    },
  )
  const relay = ingress(server, store.fleet)
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    const path = req.url.split('?')[0]
    if (req.url === '/ingress') return relay.accept(req, socket, head)
    if (path === '/node') {
      const secret = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization)?.[1]
      if (!secret) return socket.destroy()
      agents.handleUpgrade(req, socket, head, (ws) => {
        ws.on('error', () => ws.terminate())
        store.fleet.attach(ws, secret, access)
      })
    } else if (path === '/ws') wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws))
    else if (/^\/rtc(?:\/v1)?$/.test(path)) rtc.upgrade(req, socket, head).catch(() => socket.destroy())
    else socket.destroy()
  })
  server.on('close', () => {
    for (const ws of agents.clients) ws.terminate()
    clearInterval(heartbeat)
    clearTimeout(stateTimer)
    stateTimer = null
    stateDirty = false
    store.close()
  })
  return server.listen(Number(config.PORT ?? 443), config.HOST || '0.0.0.0')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = start(process.env)
  app.once('listening', () => console.log('Driftcall listening on port', app.address().port))
}
