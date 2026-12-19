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
import { X509Certificate } from 'node:crypto'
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
const {
  host: coreHost,
  pin: corePin,
  port: corePort = 443,
} = JSON.parse(readFileSync(join(hostDir, 'host.json'), 'utf8'))
const core = {
  host: coreHost,
  port: corePort,
  ca: readFileSync(join(hostDir, 'server.crt'), 'utf8'),
  pin: corePin,
}

if (!existsSync(join(root, 'index.html'))) {
  console.error('No web build in ' + root + '. Run npm run build:web first.')
  process.exit(1)
}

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

// Media gateways come from the core's directory. Mirrors parse() in desktop/network.cjs.
let nodes = [],
  fetched = 0,
  pending
function parse(list) {
  if (!Array.isArray(list) || list.length > 24) throw Error('Invalid server list')
  return list.map(({ host, cert }) => {
    if (!/^[a-z0-9][a-z0-9.-]{0,252}$/.test(host) || host === core.host || typeof cert !== 'string')
      throw Error('Invalid server')
    const ca = new X509Certificate(cert)
    if (!(isIP(host) ? ca.checkIP(host) : ca.checkHost(host))) throw Error('Wrong server certificate')
    const uri = ca.subjectAltName?.split(', ').find((s) => s.startsWith('URI:https://' + host + ':'))
    const port = uri ? Number(uri.slice(uri.lastIndexOf(':') + 1)) : 443
    if (!Number.isInteger(port) || (port !== 443 && (port < 18000 || port >= 30000)))
      throw Error('Invalid gateway port')
    return { host, port, ca: ca.toString(), pin: ca.fingerprint256 }
  })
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
function refresh(force = false) {
  if (pending) return pending
  if (!force && Date.now() - fetched < 60000) return Promise.resolve()
  if (force && Date.now() - fetched < 5000) return Promise.resolve()
  pending = getJson(core, '/routes', 5000)
    .then((directory) => {
      nodes = parse(directory.nodes)
      fetched = Date.now()
    })
    .catch((error) => console.warn('Could not refresh the media directory:', error.message))
    .finally(() => (pending = undefined))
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
    [core, ...nodes].map(async (endpoint) => {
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
const corePaths = /^\/(?:api\/[A-Za-z]+|health|routes|ws|rtc(?:\/v1)?(?:\/validate)?)$/
const mediaPaths = /^\/media\/([a-z0-9][a-z0-9.-]{0,252})(\/(?:rtc(?:\/v1)?(?:\/validate)?|health))$/
async function upstream(url) {
  const parsed = new URL(url, 'http://gateway')
  if (corePaths.test(parsed.pathname)) return { endpoint: core, path: parsed.pathname + parsed.search }
  const media = mediaPaths.exec(parsed.pathname)
  if (!media) return
  const endpoint = media[1] === core.host ? core : await node(media[1])
  return endpoint && { endpoint, path: media[2] + parsed.search }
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
function proxy(req, res, { endpoint, path }) {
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
      const headers = {}
      for (const [name, value] of Object.entries(reply.headers))
        if (!hopByHop.has(name) && name !== 'set-cookie' && !name.startsWith('access-control-'))
          headers[name] = value
      res.writeHead(reply.statusCode ?? 502, { ...headers, ...security })
      reply.pipe(res)
      reply.on('error', () => res.destroy())
    },
  )
  // Uploads can take as long as the core allows. Abandon the upstream if the browser leaves.
  out.setTimeout(2 * 60 * 60 * 1000, () => out.destroy(Error('Upstream timeout')))
  out.on('error', () => unavailable(res))
  res.on('close', () => {
    if (!res.writableFinished) out.destroy()
  })
  req.pipe(out)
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
    if (target) return proxy(req, res, target)
    return await serveStatic(req, res)
  } catch {
    unavailable(res, 500)
  }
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
  const { endpoint, path } = target
  const remote = tlsConnect({
    host: endpoint.host,
    port: endpoint.port,
    ca: endpoint.ca,
    servername: isIP(endpoint.host) ? undefined : endpoint.host,
    checkServerIdentity: pinned(endpoint),
    ALPNProtocols: ['http/1.1'],
  })
  let connected = false
  remote.on('error', () => {
    if (connected || socket.destroyed) socket.destroy()
    else socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
    remote.destroy()
  })
  socket.on('close', () => remote.destroy())
  remote.on('close', () => connected && socket.destroy())
  remote.once('secureConnect', () => {
    connected = true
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
  })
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
