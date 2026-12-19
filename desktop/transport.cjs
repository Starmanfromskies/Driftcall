const https = require('node:https')
const http = require('node:http')
const tls = require('node:tls')
const net = require('node:net')
const { once } = require('node:events')
const { verify, X509Certificate } = require('node:crypto')

function signedDirectory(value, ca, now = Date.now()) {
  if (!value || typeof value !== 'object') throw Error('Untrusted route directory')
  const { issued, nodes, signature } = value
  if (
    !Number.isSafeInteger(issued) ||
    issued > now + 300000 ||
    issued < now - 7 * 86400000 ||
    !Array.isArray(nodes) ||
    typeof signature !== 'string' ||
    !verify(
      'sha256',
      Buffer.from('lucid-routes-v1\n' + JSON.stringify({ issued, nodes })),
      new X509Certificate(ca).publicKey,
      Buffer.from(signature, 'base64'),
    )
  )
    throw Error('Untrusted route directory')
  return nodes
}

function normalizeCas(trustedCas) {
  const list = Array.isArray(trustedCas) ? trustedCas : [trustedCas]
  const certs = []
  for (const item of list) {
    if (!item) continue
    try {
      certs.push(item instanceof X509Certificate ? item : new X509Certificate(item))
    } catch {}
  }
  return certs
}

function signedDirectoryV2(value, trustedCas, now = Date.now()) {
  if (!value || typeof value !== 'object') throw Error('Untrusted route directory')
  const { issued, nodes, cores, updateOrigin, trafficPriority, signatureV2 } = value
  if (!Number.isSafeInteger(issued) || issued > now + 300000 || issued < now - 7 * 86400000)
    throw Error('Untrusted route directory')
  const certs = normalizeCas(trustedCas)
  if (!certs.length) throw Error('Untrusted route directory')
  if (typeof signatureV2 === 'string') {
    if (!Array.isArray(nodes) || (cores !== undefined && !Array.isArray(cores)))
      throw Error('Untrusted route directory')
    const payload = Buffer.from(
      'lucid-routes-v2\n' +
        JSON.stringify({ issued, cores, nodes, updateOrigin, trafficPriority }),
    )
    const sig = Buffer.from(signatureV2, 'base64')
    const ok = certs.some((cert) => {
      try {
        return verify('sha256', payload, cert.publicKey, sig)
      } catch {
        return false
      }
    })
    if (!ok) throw Error('Untrusted route directory')
    return {
      nodes,
      cores: Array.isArray(cores) ? cores : [],
      updateOrigin: updateOrigin ?? null,
      trafficPriority: typeof trafficPriority === 'string' ? trafficPriority : 'preferred-first',
    }
  }
  for (const cert of certs) {
    try {
      const verifiedNodes = signedDirectory(value, cert.toString(), now)
      return {
        nodes: verifiedNodes,
        cores: [],
        updateOrigin: null,
        trafficPriority: 'preferred-first',
      }
    } catch {}
  }
  throw Error('Untrusted route directory')
}

function tunnel(edge, timeout = 4200) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: edge.host,
      port: edge.port || 443,
      ca: edge.ca,
      agent: edge.agent ?? false,
      path: '/relay',
      headers: { Connection: 'Upgrade', Upgrade: 'lucid-tls' },
    })
    const timer = setTimeout(() => req.destroy(Error('Gateway timeout')), timeout)
    req.once('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    req.once('response', (res) => {
      clearTimeout(timer)
      res.destroy()
      reject(Error('Gateway unavailable'))
    })
    req.once('upgrade', (res, socket, head) => {
      clearTimeout(timer)
      if (res.statusCode !== 101 || head.length || res.headers.upgrade !== 'lucid-tls') {
        socket.destroy()
        return reject(Error('Gateway rejected tunnel'))
      }
      socket.on('error', () => socket.destroy())
      socket.setNoDelay(true)
      socket.setKeepAlive(true, 15000)
      socket.setTimeout(0)
      resolve(socket)
    })
    req.end()
  })
}

// For main-process transfers, TLS is authenticated against the original
// service certificate inside the tunnel. Never forward a bearer to the edge.
function agent(target, edge) {
  const pool = new https.Agent({ keepAlive: false, maxCachedSessions: 0 })
  pool.createConnection = (_options, cb) => {
    tunnel(edge).then((socket) => {
      const s = tls.connect({
        socket,
        host: target.host,
        port: target.port || 443,
        ca: target.ca,
        ...(net.isIP(target.host) ? {} : { servername: target.host }),
      })
      const fail = (err) => {
        s.destroy()
        cb(err)
      }
      s.once('error', fail)
      s.setTimeout(6000, () => s.destroy(Error('Core handshake timeout')))
      s.once('secureConnect', () => {
        s.setTimeout(0)
        s.off('error', fail)
        if (s.getPeerCertificate().fingerprint256 !== target.pin) return fail(Error('Wrong core certificate'))
        cb(null, s)
      })
    }, cb)
  }
  return pool
}

// Only the app's Electron session uses this ephemeral loopback listener.
// Chromium still validates the pinned core certificate for HTTPS and WSS,
// while open() may dial either the primary core, a relay, or a failover core.
async function bridge(core, open) {
  const server = http.createServer({ headersTimeout: 5000 }, (_req, res) => res.writeHead(403).end())
  server.maxConnections = 96
  server.on('connect', async (req, client, head) => {
    client.on('error', () => client.destroy())
    client.setNoDelay(true)
    client.setKeepAlive(true, 15000)
    if (req.url !== core.host + ':' + (core.port || 443)) return client.destroy()
    try {
      const peer = await open(req.url)
      if (client.destroyed) return peer.destroy()
      peer.on('error', () => client.destroy())
      peer.on('close', () => client.destroy())
      client.on('close', () => peer.destroy())
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) peer.write(head)
      peer.pipe(client).pipe(peer)
    } catch {
      client.destroy()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  server.unref()
  return server
}

function rank(samples, current) {
  // Keep the current path through ordinary jitter. Direct wins a close tie.
  const cost = (s) => s.ms + (s.edge ? 12 : 0) - (s.host === current ? 20 : 0)
  return samples.filter((s) => Number.isFinite(s.ms) && s.ms > 0).sort((a, b) => cost(a) - cost(b))
}
function direct(endpoint) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(endpoint.port || 443, endpoint.host)
    socket.on('error', reject)
    socket.setTimeout(4200, () => socket.destroy(Error('Core timeout')))
    socket.once('connect', () => {
      socket.setNoDelay(true)
      socket.setKeepAlive(true, 15000)
      socket.setTimeout(0)
      resolve(socket)
    })
  })
}
function misses(active, current, selected, count, failed) {
  if (!active || current === selected || failed === current) return 0
  return count + 1
}
module.exports = { direct, misses, signedDirectory, signedDirectoryV2, agent, tunnel, bridge, rank }
