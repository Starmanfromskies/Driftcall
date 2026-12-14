// A media node has no chat DB, owner password or signing key.
import { createServer } from 'node:https'
import { readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { pathToFileURL } from 'node:url'
import { WebSocket } from 'ws'
import { livekit } from './livekit.mjs'
import { serveUpdate } from './index.mjs'
import { usage } from './fleet.mjs'

export function startNode(config) {
  const pending = new Map()
  let serial = 0,
    ws,
    retry,
    closed = false,
    ready = false
  const rtc = livekit(config, {
    voiceAccess(uid, cid) {
      if (ws?.readyState !== 1 || !ready) return false
      const request = ++serial
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pending.delete(request)
          resolve(false)
        }, 5000)
        pending.set(request, (allowed) => {
          clearTimeout(timer)
          pending.delete(request)
          resolve(allowed)
        })
        ws.send(JSON.stringify({ type: 'access', uid, cid, request }))
      })
    },
  })
  function link() {
    const socket = (ws = new WebSocket('wss://' + config.CORE + '/node', {
      ca: readFileSync(config.CORE_CERT),
      headers: { Authorization: 'Bearer ' + config.LK_SECRET },
      handshakeTimeout: 8000,
      maxPayload: 4096,
    }))
    let last = Date.now(),
      timer
    function report() {
      if (last < Date.now() - 25000) return socket.terminate()
      const probe = connect(Number(config.LK_PORT || 7880), '127.0.0.1')
      const send = (ok) => {
        probe.destroy()
        if (socket.readyState === 1)
          socket.send(JSON.stringify({ type: 'report', ready: ok, stats: usage(config.UPDATES) }))
        ready = ok
      }
      probe
        .setTimeout(2000, () => send(false))
        .once('error', () => send(false))
        .once('connect', () => send(true))
    }
    socket.on('open', () => {
      report()
      timer = setInterval(report, 8000)
    })
    socket.on('message', (raw) => {
      try {
        const m = JSON.parse(raw)
        if (m.type === 'ack') last = Date.now()
        else if (m.type === 'kick') rtc.kick(m.uid, [m.cid])
        else if (m.type === 'close') rtc.closeRoom(m.cid)
        else pending.get(m.request)?.(m.allowed === true)
      } catch {
        socket.terminate()
      }
    })
    socket.on('error', () => socket.terminate())
    socket.on('close', () => {
      clearInterval(timer)
      ready = false
      for (const finish of pending.values()) finish(false)
      if (!closed) retry = setTimeout(link, 4000)
    })
  }
  const server = createServer(
    { key: readFileSync(config.TLS_KEY), cert: readFileSync(config.TLS_CERT) },
    async (req, res) => {
      const path = req.url.split('?')[0]
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Cache-Control', 'no-store')
      try {
        if (['GET', 'HEAD'].includes(req.method)) {
          if (path === '/health') return res.writeHead(ready ? 200 : 503).end(JSON.stringify({ ok: ready }))
          if (/^\/rtc(?:\/v1)?(?:\/validate)?$/.test(path)) return rtc.validate(req, res)
          const update = /^\/updates\/((?:admin-)?latest\.json|[A-Za-z0-9._-]+\.exe)$/.exec(path)
          if (update) return await serveUpdate(req, res, config.UPDATES, update[1])
        }
      } catch {
        if (res.headersSent) return res.destroy()
      }
      res.writeHead(404).end()
    },
  )
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    if (/^\/rtc(?:\/v1)?$/.test(req.url.split('?')[0]))
      rtc.upgrade(req, socket, head).catch(() => socket.destroy())
    else socket.destroy()
  })
  server.on('close', () => {
    closed = true
    clearTimeout(retry)
    ws?.terminate()
  })
  link()
  return server.listen(Number(config.PORT ?? 443), config.HOST || '0.0.0.0')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) startNode(process.env)
