// Lucid web gateway: serves the browser build and forwards its requests to the Lucid hosts.
//
// Local preview:  npm run web            -> http://localhost:4380
// Serve only:     node web/server.mjs    (after npm run build:web)
//
// Browsers cannot pin the self-signed core certificate the desktop app trusts, so the page
// talks only to this origin. The gateway checks the exact certificate fingerprint of the core
// (desktop/host.json and desktop/server.crt) and of each media gateway from the core's /routes
// directory, as desktop/network.cjs does. It holds no accounts, tokens or chat data.
//
// Environment:
//   PORT, HOST          Listen address. Default 127.0.0.1:4380, loopback only.
//   TLS_CERT, TLS_KEY   Serve HTTPS directly. Otherwise put a TLS proxy in front for
//                       anything but localhost, because browsers allow microphones only
//                       on secure origins.
//   LUCID_WEB_ROOT      Folder with the web build. Default dist-web/ next to web/.
//   LUCID_HOST_DIR      Folder with host.json and server.crt. Default desktop/ next to web/.
//                       A "port" in that host.json points at a core off 443, for local tests.
import { createServer as createHttp } from 'node:http'
import { createServer as createHttps, request as httpsRequest, Agent } from 'node:https'
import { connect as tlsConnect, checkServerIdentity } from 'node:tls'
import { verify, X509Certificate } from 'node:crypto'
import { isIP } from 'node:net'
import { readFile, stat } from 'node:fs/promises'
import { readFileSync, existsSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const root = join(normalize(process.env.LUCID_WEB_ROOT || here('../dist-web/')), sep)
const hostDir = process.env.LUCID_HOST_DIR || here('../desktop/')
const port = Number(process.env.PORT) || 4380
const listenHost = process.env.HOST || '127.0.0.1'
const hostConfig = JSON.parse(readFileSync(join(hostDir, 'host.json'), 'utf8'))
const core = {
  host: hostConfig.host,
  port: Number.isInteger(hostConfig.port) && hostConfig.port >= 1 && hostConfig.port <= 65535 ? hostConfig.port : 443,
  ca: readFileSync(join(hostDir, 'server.crt'), 'utf8'),
  pin: hostConfig.pin,
  name: typeof hostConfig.name === 'string' && hostConfig.name ? hostConfig.name : 'Primary Core',
  priority: 0,
  primary: true,
}

if (!existsSync(join(root, 'index.html'))) {
  console.error('No web build in ' + root + '. Run npm run build:web first.')
  process.exit(1)
}

const HOST_RE = /^[a-z0-9][a-z0-9.-]{0,252}$/
const sameEndpoint = (a, b) => !!a && !!b && a.host === b.host && (a.port || 443) === (b.port || 443)
const endpointKey = (ep) => ep.host + ':' + (ep.port || 443)

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.opus': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
}
// The page's own meta CSP limits scripts and connections. Headers add what a meta tag cannot.
const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self), fullscreen=(self)',
}
const hopByHop = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'cookie',
  'referer',
])

// Accept only the exact pinned certificate, like the desktop certificate verifier.
function pinned(endpoint) {
  return (name, cert) =>
    checkServerIdentity(name, cert) ??
    (cert.fingerprint256 === endpoint.pin ? undefined : Error('Certificate pin mismatch for ' + name))
}
const agents = new Map()
function agentFor(endpoint) {
  const key = endpoint.host + ':' + endpoint.port + '|' + endpoint.pin
  let agent = agents.get(key)
  if (!agent) {
    agent = new Agent({
      keepAlive: true,
      maxSockets: 64,
      ca: endpoint.ca,
      checkServerIdentity: pinned(endpoint),
    })
    agents.set(key, agent)
  }
  return agent
}
function authority(endpoint) {
  return endpoint.port === 443 ? endpoint.host : endpoint.host + ':' + endpoint.port
}

function parseCores(list) {
  if (!Array.isArray(list) || list.length > 24) throw Error('Invalid core list')
  return list.map(({ host, port: cPort, cert, pin, name, region, priority, updates, primary }) => {
    if (!HOST_RE.test(host) || typeof cert !== 'string') throw Error('Invalid core server')
    const ca = new X509Certificate(cert)
    if (!(isIP(host) ? ca.checkIP(host) : ca.checkHost(host))) throw Error('Wrong core certificate')
    if (pin && pin !== ca.fingerprint256) throw Error('Core certificate pin mismatch')
    let resolvedPort = cPort
    if (!Number.isInteger(resolvedPort) || resolvedPort < 1 || resolvedPort > 65535) {
      const uri = ca.subjectAltName?.split(', ').find((s) => s.startsWith('URI:https://' + host + ':'))
      resolvedPort = uri ? Number(uri.slice(uri.lastIndexOf(':') + 1)) : 443
    }
    if (!Number.isInteger(resolvedPort) || resolvedPort < 1 || resolvedPort > 65535)
      throw Error('Invalid core port')
    return {
      host,
      port: resolvedPort,
      ca: ca.toString(),
      pin: ca.fingerprint256,
      name: typeof name === 'string' ? name : '',
      region: typeof region === 'string' ? region : '',
      priority: Number.isFinite(Number(priority)) ? Number(priority) : 10,
      updates: !!updates,
      primary: !!primary,
    }
  })
}

let staticCores = []
try {
  if (Array.isArray(hostConfig.cores)) {
    staticCores = parseCores(hostConfig.cores).filter((c) => !sameEndpoint(c, core))
  }
} catch {}

// Media gateways and failover cores come from the core's directory. Mirrors desktop/network.cjs.
let nodes = [],
  secondaryCores = [...staticCores],
  activeCore = core,
  updateOrigin = null,
  trafficPriority = 'preferred-first',
  fetched = 0,
  pending,
  failoverPromise

function allCores() {
  const seen = new Set([endpointKey(core)])
  const list = [core]
  const sorted = secondaryCores.slice().sort((a, b) => (a.priority ?? 10) - (b.priority ?? 10))
  for (const c of sorted) {
    const key = endpointKey(c)
    if (seen.has(key)) continue
    seen.add(key)
    list.push(c)
  }
  if (activeCore && !seen.has(endpointKey(activeCore))) {
    seen.add(endpointKey(activeCore))
    list.push(activeCore)
  }
  return list
}

function mergeCores(parsedList) {
  const byKey = new Map()
  for (const c of staticCores) byKey.set(endpointKey(c), { ...c })
  for (const c of parsedList) {
    if (sameEndpoint(c, core)) continue
    byKey.set(endpointKey(c), { ...c, primary: false })
  }
  secondaryCores = Array.from(byKey.values()).sort((a, b) => (a.priority ?? 10) - (b.priority ?? 10))
  if (!sameEndpoint(activeCore, core)) {
    const updated = secondaryCores.find((c) => sameEndpoint(c, activeCore))
    if (updated) activeCore = updated
  }
}

function parse(list) {
  if (!Array.isArray(list) || list.length > 24) throw Error('Invalid server list')
  return list.map(({ host, cert }) => {
    if (!HOST_RE.test(host) || typeof cert !== 'string') throw Error('Invalid server')
    const ca = new X509Certificate(cert)
    if (!(isIP(host) ? ca.checkIP(host) : ca.checkHost(host))) throw Error('Wrong server certificate')
    const uri = ca.subjectAltName?.split(', ').find((s) => s.startsWith('URI:https://' + host + ':'))
    const port = uri ? Number(uri.slice(uri.lastIndexOf(':') + 1)) : 443
    if (!Number.isInteger(port) || (port !== 443 && (port < 18000 || port >= 30000)))
      throw Error('Invalid gateway port')
    if (host === core.host && port === core.port) throw Error('Invalid server')
    return { host, port, ca: ca.toString(), pin: ca.fingerprint256 }
  })
}

function verifyDirectorySignature(directory, now = Date.now()) {
  if (!directory || typeof directory !== 'object') throw Error('Invalid route directory')
  const certs = allCores().map((c) => new X509Certificate(c.ca))
  if (typeof directory.signatureV2 === 'string') {
    const { issued, cores, nodes: dirNodes, updateOrigin: uo, trafficPriority: tp, signatureV2 } = directory
    if (!Number.isSafeInteger(issued) || issued > now + 300000 || issued < now - 7 * 86400000)
      throw Error('Stale route directory')
    const payload = Buffer.from(
      'lucid-routes-v2\n' +
        JSON.stringify({ issued, cores, nodes: dirNodes, updateOrigin: uo, trafficPriority: tp }),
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
  } else if (typeof directory.signature === 'string') {
    const { issued, nodes: dirNodes, signature } = directory
    if (!Number.isSafeInteger(issued) || issued > now + 300000 || issued < now - 7 * 86400000)
      throw Error('Stale route directory')
    const payload = Buffer.from('lucid-routes-v1\n' + JSON.stringify({ issued, nodes: dirNodes }))
    const sig = Buffer.from(signature, 'base64')
    const ok = certs.some((cert) => {
      try {
        return verify('sha256', payload, cert.publicKey, sig)
      } catch {
        return false
      }
    })
    if (!ok) throw Error('Untrusted route directory')
  }
}

function applyDirectory(directory) {
  verifyDirectorySignature(directory)
  if (Array.isArray(directory.nodes)) nodes = parse(directory.nodes)
  if (Array.isArray(directory.cores)) {
    try {
      const parsed = parseCores(directory.cores)
      if (parsed.length) mergeCores(parsed)
    } catch {}
  }
  if ('updateOrigin' in directory) updateOrigin = directory.updateOrigin ?? null
  if (typeof directory.trafficPriority === 'string') trafficPriority = directory.trafficPriority
  fetched = Date.now()
}

function getJson(endpoint, path, timeout) {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        hostname: endpoint.host,
        port: endpoint.port,
        path,
        agent: agentFor(endpoint),
        signal: AbortSignal.timeout(timeout),
      },
      (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          raw += chunk
          if (raw.length > 4 * 1024 * 1024) res.destroy(Error('Response too large'))
        })
        res.on('error', reject)
        res.on('end', () => {
          try {
            if (res.statusCode !== 200) throw Error('HTTP ' + res.statusCode)
            resolve(JSON.parse(raw))
          } catch (error) {
            reject(error)
          }
        })
      },
    )
    req.on('error', reject)
    req.end()
  })
}

async function failoverCore(failedEndpoint) {
  if (failoverPromise) return failoverPromise
  failoverPromise = (async () => {
    const candidates = allCores().filter((c) => !sameEndpoint(c, failedEndpoint))
    if (!candidates.length) return null
    const healthy = []
    await Promise.all(
      candidates.map(async (c) => {
        const start = performance.now()
        try {
          const health = await getJson(c, '/health', 2500)
          if (health?.ok) healthy.push({ core: c, ms: Math.max(1, Math.round(performance.now() - start)) })
        } catch {}
      }),
    )
    if (!healthy.length) return null
    healthy.sort((a, b) => (a.core.priority ?? 10) - (b.core.priority ?? 10) || a.ms - b.ms)
    const winner = healthy[0].core
    activeCore = winner
    console.warn('Lucid web gateway switched active core to ' + authority(winner))
    try {
      applyDirectory(await getJson(winner, '/routes', 3500))
    } catch {}
    return activeCore
  })().finally(() => {
    failoverPromise = undefined
  })
  return failoverPromise
}

function refresh(force = false) {
  if (pending) return pending
  if (!force && Date.now() - fetched < 60000) return Promise.resolve()
  if (force && Date.now() - fetched < 5000) return Promise.resolve()
  pending = (async () => {
    const tried = new Set()
    const order = [activeCore, ...allCores().filter((c) => !sameEndpoint(c, activeCore))]
    let lastError
    for (const candidate of order) {
      const key = endpointKey(candidate)
      if (tried.has(key)) continue
      tried.add(key)
      try {
        const directory = await getJson(candidate, '/routes', 5000)
        applyDirectory(directory)
        if (!sameEndpoint(candidate, activeCore)) activeCore = candidate
        return
      } catch (error) {
        lastError = error
      }
    }
    if (lastError) console.warn('Could not refresh the media directory:', lastError.message)
  })().finally(() => (pending = undefined))
  return pending
}

async function node(host) {
  await refresh()
  let found = nodes.find((n) => n.host === host)
  if (!found) {
    await refresh(true)
    found = nodes.find((n) => n.host === host)
  }
  return found
}

async function probe() {
  await refresh()
  const readings = {}
  await Promise.all(
    [...allCores(), ...nodes].map(async (endpoint) => {
      const start = performance.now()
      try {
        const health = await getJson(endpoint, '/health', 2400)
        if (health.ok || health.relay)
          readings[endpoint.host] = Math.max(1, Math.round(performance.now() - start))
      } catch {}
    }),
  )
  return readings
}

// Maps a request path to an upstream endpoint, or undefined for the static site.
const corePaths =
  /^\/(?:api\/[A-Za-z]+|health|routes|ws|rtc(?:\/v1)?(?:\/validate)?|portal\/manifest|portal\/asset\/[A-Za-z0-9_-]+)$/
const mediaPaths = /^\/media\/([a-z0-9][a-z0-9.-]{0,252})(\/(?:rtc(?:\/v1)?(?:\/validate)?|health))$/
async function upstream(url) {
  const parsed = new URL(url, 'http://gateway')
  if (corePaths.test(parsed.pathname))
    return { endpoint: activeCore, path: parsed.pathname + parsed.search, isCore: true }
  const media = mediaPaths.exec(parsed.pathname)
  if (!media) return
  if (media[1] === core.host || media[1] === activeCore.host) {
    return { endpoint: activeCore, path: media[2] + parsed.search, isCore: true }
  }
  const matchedCore = allCores().find((c) => c.host === media[1])
  if (matchedCore) return { endpoint: matchedCore, path: media[2] + parsed.search, isCore: true }
  const endpoint = await node(media[1])
  return endpoint && { endpoint, path: media[2] + parsed.search, isCore: false }
}

function forwardHeaders(raw, endpoint) {
  const headers = {}
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i].toLowerCase()
    if (hopByHop.has(name)) continue
    headers[name] = headers[name] === undefined ? raw[i + 1] : headers[name] + ', ' + raw[i + 1]
  }
  headers.host = authority(endpoint)
  return headers
}
function unavailable(res, status = 502) {
  if (res.headersSent) return res.destroy()
  const body = JSON.stringify({ error: 'Could not reach Lucid from the web gateway. Try again shortly.' })
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...security,
  })
  res.end(body)
}

function readBufferedBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > limit) return reject(Error('Request body too large'))
      chunks.push(chunk)
    })
    req.on('error', reject)
    req.on('end', () => resolve(Buffer.concat(chunks)))
  })
}

function forwardRequest(req, res, endpoint, path, bodyBuffer, onFail) {
  let settled = false
  const out = httpsRequest(
    {
      hostname: endpoint.host,
      port: endpoint.port,
      method: req.method,
      path,
      agent: agentFor(endpoint),
      headers: forwardHeaders(req.rawHeaders, endpoint),
    },
    (reply) => {
      if (onFail && (reply.statusCode === 502 || reply.statusCode === 503 || reply.statusCode === 504)) {
        if (!settled) {
          settled = true
          reply.resume()
          onFail()
        }
        return
      }
      settled = true
      const headers = {}
      for (const [name, value] of Object.entries(reply.headers))
        if (!hopByHop.has(name) && name !== 'set-cookie' && !name.startsWith('access-control-'))
          headers[name] = value
      const upstreamCsp = headers['content-security-policy']
      delete headers['content-security-policy']
      const outHeaders = { ...headers, ...security }
      if (upstreamCsp) {
        outHeaders['Content-Security-Policy'] = upstreamCsp + '; ' + security['Content-Security-Policy']
      }
      res.writeHead(reply.statusCode ?? 502, outHeaders)
      reply.pipe(res)
      reply.on('error', () => res.destroy())
    },
  )
  // Uploads can take as long as the core allows. Abandon the upstream if the browser leaves.
  out.setTimeout(2 * 60 * 60 * 1000, () => out.destroy(Error('Upstream timeout')))
  out.on('error', () => {
    if (settled) return
    settled = true
    if (onFail) onFail()
    else unavailable(res)
  })
  res.on('close', () => {
    if (!res.writableFinished) out.destroy()
  })
  if (bodyBuffer !== undefined) out.end(bodyBuffer)
  else req.pipe(out)
}

async function proxy(req, res, { endpoint, path, isCore }) {
  const canFailover = isCore && allCores().length > 1
  const pathname = path.split('?')[0]
  const idempotent =
    req.method === 'GET' ||
    req.method === 'HEAD' ||
    pathname === '/health' ||
    pathname === '/routes' ||
    pathname.startsWith('/portal/') ||
    pathname === '/api/state' ||
    pathname === '/api/login'

  if (!canFailover || !idempotent) {
    forwardRequest(
      req,
      res,
      endpoint,
      path,
      undefined,
      canFailover
        ? () => {
            void failoverCore(endpoint)
            unavailable(res)
          }
        : undefined,
    )
    return
  }

  let bodyBuffer
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      bodyBuffer = await readBufferedBody(req)
    } catch {
      return unavailable(res, 413)
    }
  } else {
    bodyBuffer = Buffer.alloc(0)
  }

  forwardRequest(req, res, endpoint, path, bodyBuffer, async () => {
    const next = await failoverCore(endpoint)
    if (!next || res.headersSent || res.destroyed) return unavailable(res)
    forwardRequest(req, res, next, path, bodyBuffer)
  })
}

function cacheFor(path) {
  if (
    path === '/index.html' ||
    path === '/version.json' ||
    path === '/manifest.webmanifest' ||
    path === '/sw.js'
  )
    return 'no-cache'
  return path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'
}
async function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', ...security })
    return res.end()
  }
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://gateway').pathname)
    if (path.endsWith('/')) path += 'index.html'
    const file = normalize(join(root, path))
    if (
      !file.startsWith(root) ||
      file
        .slice(root.length)
        .split(sep)
        .some((part) => part.startsWith('.'))
    )
      throw Object.assign(Error(), { code: 'ENOENT' })
    const info = await stat(file)
    if (!info.isFile()) throw Object.assign(Error(), { code: 'ENOENT' })
    const headers = {
      'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': cacheFor(path),
      'Last-Modified': info.mtime.toUTCString(),
      ...security,
    }
    if (path === '/sw.js') headers['Service-Worker-Allowed'] = '/'
    res.writeHead(200, headers)
    res.end(req.method === 'HEAD' ? undefined : await readFile(file))
  } catch (error) {
    const missing = error.code === 'ENOENT' || error.code === 'ENOTDIR' || error instanceof URIError
    res.writeHead(missing ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8', ...security })
    res.end(missing ? 'Not found' : 'Server error')
  }
}

async function handle(req, res) {
  try {
    if (new URL(req.url, 'http://gateway').pathname === '/lucid-web/probe') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...security,
      })
      return res.end(JSON.stringify(await probe()))
    }
    const target = await upstream(req.url)
    if (target) return await proxy(req, res, target)
    return await serveStatic(req, res)
  } catch {
    unavailable(res, 500)
  }
}

function connectWs(endpoint, path, req, socket, head) {
  return new Promise((resolve, reject) => {
    const remote = tlsConnect({
      host: endpoint.host,
      port: endpoint.port,
      ca: endpoint.ca,
      servername: isIP(endpoint.host) ? undefined : endpoint.host,
      checkServerIdentity: pinned(endpoint),
      ALPNProtocols: ['http/1.1'],
    })
    let connected = false
    remote.setTimeout(5000, () => {
      if (!connected) remote.destroy(Error('Upstream WebSocket timeout'))
    })
    remote.on('error', (err) => {
      remote.destroy()
      if (connected || socket.destroyed) {
        socket.destroy()
      } else {
        reject(err)
      }
    })
    remote.once('secureConnect', () => {
      connected = true
      remote.setTimeout(0)
      socket.on('close', () => remote.destroy())
      remote.on('close', () => socket.destroy())
      const lines = ['GET ' + path + ' HTTP/1.1', 'Host: ' + authority(endpoint)]
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const name = req.rawHeaders[i].toLowerCase()
        if (name === 'host' || name === 'cookie' || name === 'referer') continue
        lines.push(req.rawHeaders[i] + ': ' + req.rawHeaders[i + 1])
      }
      remote.write(lines.join('\r\n') + '\r\n\r\n')
      if (head?.length) remote.write(head)
      socket.setNoDelay(true)
      remote.setNoDelay(true)
      socket.setKeepAlive(true, 30000)
      remote.setKeepAlive(true, 30000)
      socket.pipe(remote)
      remote.pipe(socket)
      resolve()
    })
  })
}

// WebSockets (/ws chat events and LiveKit /rtc signalling) go through as raw TLS tunnels.
async function upgrade(req, socket, head) {
  socket.on('error', () => socket.destroy())
  const target =
    req.headers.upgrade?.toLowerCase() === 'websocket'
      ? await upstream(req.url).catch(() => undefined)
      : undefined
  if (!target || !/^\/(?:ws|rtc(?:\/v1)?)$/.test(target.path.split('?')[0])) {
    socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
    return
  }
  const { endpoint, path, isCore } = target
  try {
    await connectWs(endpoint, path, req, socket, head)
  } catch {
    if (isCore && allCores().length > 1 && !socket.destroyed) {
      const next = await failoverCore(endpoint)
      if (next && !socket.destroyed) {
        try {
          await connectWs(next, path, req, socket, head)
          return
        } catch {}
      }
    }
    if (!socket.destroyed) socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
  }
}

const tls = process.env.TLS_CERT && process.env.TLS_KEY
const server = tls
  ? createHttps({ cert: readFileSync(process.env.TLS_CERT), key: readFileSync(process.env.TLS_KEY) }, handle)
  : createHttp(handle)
server.on('upgrade', (req, socket, head) => void upgrade(req, socket, head))
server.on('clientError', (_error, socket) => socket.destroy())
server.listen(port, listenHost, () => {
  const shown = listenHost === '127.0.0.1' || listenHost === '::1' ? 'localhost' : listenHost
  console.log('Lucid web on ' + (tls ? 'https' : 'http') + '://' + shown + ':' + port + ' -> ' + core.host)
  void refresh()
})
