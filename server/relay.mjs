// An edge carries opaque TLS records to exactly one core. The outer TLS
// connection authenticates the gateway, the inner one belongs to the client.
import { request } from 'node:https'
import { isIP } from 'node:net'
import { readFileSync } from 'node:fs'
import { createHmac, randomBytes } from 'node:crypto'

const accepted = 'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: lucid-tls\r\n\r\n'
const valid = (req) => req.method === 'GET' && req.headers.upgrade === 'lucid-tls'
export function edgeTransport(config, available, getCore, onTraffic) {
  const defaultCa = readFileSync(config.CORE_CERT)
  const defaultTarget = 'https://' + config.CORE + '/ingress'
  const counts = new Map(),
    active = new Set()
  function stop() {
    for (const s of active) s.destroy()
  }
  function forward(req, client, head) {
    const ip = client.remoteAddress
    if (
      !available() ||
      !valid(req) ||
      head.length ||
      !isIP(ip) ||
      active.size >= 4096 ||
      (counts.get(ip) || 0) >= 96
    )
      return client.destroy()
    active.add(client)
    counts.set(ip, (counts.get(ip) || 0) + 1)
    const activeCore = typeof getCore === 'function' ? getCore() : null
    const target = new URL(activeCore?.target ? 'https://' + activeCore.target + '/ingress' : defaultTarget)
    const ca = activeCore?.ca || defaultCa
    const upstream = request(target, {
      ca,
      agent: false,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'lucid-tls',
        Authorization: 'Bearer ' + config.LK_SECRET,
        'X-Lucid-Peer': ip,
      },
    })
    let link
    const timeout = setTimeout(() => client.destroy(), 6500)
    client.once('close', () => {
      clearTimeout(timeout)
      active.delete(client)
      if (counts.get(ip) === 1) counts.delete(ip)
      else counts.set(ip, counts.get(ip) - 1)
      if (link) link.destroy()
      else upstream.destroy()
    })
    upstream.on('error', () => client.destroy())
    upstream.on('response', (res) => {
      res.destroy()
      client.destroy()
    })
    upstream.on('upgrade', (res, peer, extra) => {
      clearTimeout(timeout)
      link = peer
      peer.on('error', () => client.destroy())
      peer.on('close', () => client.destroy())
      if (client.destroyed || res.statusCode !== 101 || res.headers.upgrade !== 'lucid-tls') {
        client.destroy()
        return peer.destroy()
      }
      client.write(accepted)
      if (extra.length) {
        client.write(extra)
        onTraffic?.(0, extra.length)
      }
      client.pipe(peer).pipe(client)
      if (onTraffic) {
        client.on('data', (d) => onTraffic(d.length, 0))
        peer.on('data', (d) => onTraffic(0, d.length))
      }
    })
    upstream.end()
  }
  return { forward, stop }
}

export function ingress(server, fleet) {
  const inner = new WeakMap()
  const forwarded = new WeakMap()
  server.prependListener('secureConnection', (socket) => {
    const info = forwarded.get(socket._parent)
    if (info) inner.set(socket, info)
  })
  return {
    accept(req, socket, head) {
      const secret = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization)?.[1]
      const ip = req.headers['x-lucid-peer']
      if (!valid(req) || head.length || inner.has(socket) || !isIP(ip) || !secret) return socket.destroy()
      // Keep the original address for account rate limits. Never accept a client
      // supplied forwarding header on the ordinary HTTPS endpoint.
      const node = fleet.acceptRelay(secret, socket)
      if (!node) return socket.destroy()
      forwarded.set(socket, { ip, node })
      socket.write(accepted)
      server.emit('connection', socket)
    },
    address(socket) {
      return inner.get(socket)?.ip || socket.remoteAddress
    },
    node(socket) {
      return inner.get(socket)?.node
    },
  }
}

export function turnAccess(node, uid, cid) {
  const username = [Math.floor(Date.now() / 1000) + 3600, uid, cid, randomBytes(8).toString('hex')].join(':')
  const key = createHmac('sha256', node.secret).update('lucid-turn-v1').digest()
  const credential = createHmac('sha256', key).update(username).digest('base64')
  return { username, credential, port: node.port, host: node.host }
}
