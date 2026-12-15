const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')
const { X509Certificate } = require('node:crypto')
const { host, pin } = require('./host.json')
const transport = require('./transport.cjs')
const core = { host, pin, ca: fs.readFileSync(path.join(__dirname, 'server.crt')) }
let nodes = [],
  cache,
  pending,
  last = 0
function parse(list) {
  if (!Array.isArray(list) || list.length > 24) throw Error('Invalid server list')
  return list.map(({ host, cert, updates }) => {
    if (!/^[a-z0-9][a-z0-9.-]{0,252}$/.test(host) || host === core.host || typeof cert !== 'string')
      throw Error('Invalid server')
    const ca = new X509Certificate(cert)
    if (!(require('node:net').isIP(host) ? ca.checkIP(host) : ca.checkHost(host)))
      throw Error('Wrong server certificate')
    // The existing core already distributes the exact certificate. Old nodes lack a URI SAN.
    const uri = ca.subjectAltName?.split(', ').find((s) => s.startsWith('URI:https://' + host + ':'))
    const port = uri ? Number(uri.slice(uri.lastIndexOf(':') + 1)) : 443
    if (!Number.isInteger(port) || (port !== 443 && (port < 18000 || port >= 30000)))
      throw Error('Invalid gateway port')
    return { host, port, ca: ca.toString(), pin: ca.fingerprint256, updates: !!updates }
  })
}
function init(folder) {
  cache = path.join(folder, 'media-nodes.json')
  try {
    nodes = parse(JSON.parse(fs.readFileSync(cache, 'utf8')))
  } catch {}
}
function request(endpoint, resource, body, token, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined
    const req = https.request(
      {
        hostname: endpoint.host,
        port: endpoint.port ?? 443,
        ca: endpoint.ca,
        agent: endpoint.agent ?? false,
        path: resource,
        method: data ? 'POST' : 'GET',
        signal: AbortSignal.timeout(timeout),
        headers: data
          ? { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }
          : {},
      },
      (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          raw += chunk
          if (raw.length > 16 * 1024 * 1024) res.destroy(Error('Response too large'))
        })
        res.on('error', reject)
        res.on('end', () => {
          try {
            const value = JSON.parse(raw)
            if (res.statusCode !== 200) throw Error(value.error || 'Server unavailable')
            resolve(value)
          } catch (e) {
            reject(e)
          }
        })
      },
    )
    req.on('error', reject)
    req.end(data)
  })
}
let edge,
  checking,
  misses = 0,
  listener,
  notify = () => {},
  sample = {},
  checked = 0,
  verified = false,
  lastWritten = '',
  lastStatus = ''
function routed() {
  return edge ? { ...core, agent: transport.agent(core, edge) } : core
}
function remember(list) {
  nodes = parse(list)
  last = Date.now()
  if (cache)
    try {
      const serialized = JSON.stringify(list)
      if (serialized !== lastWritten) {
        fs.writeFileSync(cache, serialized)
        lastWritten = serialized
      }
    } catch {}
}
async function discover() {
  try {
    const res = await request(routed(), '/routes', null, null, 2400)
    remember(res.nodes)
    return
  } catch {}
  // Only consult the public mirror if the authoritative path is unavailable.
  // A mirror cannot introduce a host without a fresh core signature.
  try {
    const res = await request(
      { host: 'raw.githubusercontent.com' },
      '/Starmanfromskies/Lucid/lucid-routes/routes.json',
      null,
      null,
      3000,
    )
    remember(transport.signedDirectory(res, core.ca))
  } catch {}
}
function refresh(force = false) {
  if (pending) return pending
  if (!force && Date.now() - last < 20000) return Promise.resolve()
  pending = discover().finally(() => {
    pending = null
  })
  return pending
}
function status() {
  return { via: edge?.host, ms: sample[edge?.host ?? host], reachable: verified }
}
async function choose(force = false, avoid, retry = false) {
  if (checking) return checking
  if (!force && verified && Date.now() - checked < 15000) return sample
  checking = (async () => {
    const initial = !checked
    const readings = {}
    const tested = new Set()
    const options = []
    async function measure(n) {
      const key = n.host + '|' + n.pin
      if (tested.has(key)) return
      tested.add(key)
      const start = performance.now()
      try {
        let health
        try {
          health = await request(n, '/health', null, null, 2400)
        } catch (error) {
          // A configured HTTPS proxy may reach a gateway even when the
          // direct TLS handshake resets. Keep the gateway CA and NO_PROXY.
          if (n === core || !(process.env.HTTPS_PROXY || process.env.https_proxy)) throw error
          n = { ...n, agent: new https.Agent({ proxyEnv: process.env, keepAlive: false }) }
          health = await request(n, '/health', null, null, 3500)
          if (health.relay !== true) return
        }
        const ms = Math.max(1, Math.round(performance.now() - start))
        if (health.ok || health.relay) readings[n.host] = ms
        if (n === core ? health.ok : health.relay === true)
          options.push({ host: n.host, ms, edge: n === core ? undefined : n })
      } catch {}
    }
    const seeds = initial && !nodes.length ? parse(require('./seeds.json')) : []
    const discovery = refresh()
    await Promise.all([measure(core), ...[...nodes, ...seeds].map(measure)])
    // A cached gateway can bootstrap without waiting on the mirror.
    if (!options.length || options.some((o) => !o.edge) || !initial) await discovery
    await Promise.all(nodes.map(measure))
    const permitted = options.filter(
      (o) => !o.edge || !last || nodes.some((n) => n.pin === o.edge.pin && n.host === o.host),
    )
    const sorted = transport.rank(permitted, verified ? (edge?.host ?? host) : undefined)
    const current = edge?.host ?? host
    if (verified) sorted.sort((a, b) => Number(b.host === current) - Number(a.host === current))
    if (avoid) sorted.sort((a, b) => Number(a.host === avoid) - Number(b.host === avoid))
    let selected
    for (const candidate of sorted.slice(0, 4)) {
      if (candidate.edge) {
        // A responding gateway alone is insufficient. Verify the inner TLS
        // handshake and a complete request to the authoritative service.
        try {
          const dir = await request(
            { ...core, agent: transport.agent(core, candidate.edge) },
            '/routes',
            null,
            null,
            4600,
          )
          if (
            !dir.nodes.some((n) => {
              if (n.host !== candidate.host || typeof n.cert !== 'string') return false
              try {
                return new crypto.X509Certificate(n.cert).fingerprint256 === candidate.edge.pin
              } catch {
                return false
              }
            })
          )
            continue
          remember(dir.nodes)
        } catch {
          continue
        }
      }
      selected = candidate
      break
    }
    const allowed = !edge || !last || nodes.some((n) => n.host === edge.host && n.pin === edge.pin)
    misses = transport.misses(verified && allowed, current, selected?.host, misses, retry ? current : avoid)
    if (!misses || misses >= 3) {
      if (selected || !allowed) edge = selected?.edge
      verified = !!selected
      misses = 0
    }
    checked = Date.now()
    sample = readings
    const next = status()
    const nextKey = JSON.stringify(next)
    if (nextKey !== lastStatus) {
      lastStatus = nextKey
      notify(next)
    }
    return sample
  })().finally(() => {
    checking = null
  })
  return checking
}
async function boot(ses, changed) {
  notify = changed
  listener = await transport.bridge(core, async () => {
    const original = edge
    const dial = (target) => (target ? transport.tunnel(target) : transport.direct(core))
    try {
      return await dial(original)
    } catch (error) {
      // CONNECT has not succeeded yet, so no client bytes have been sent.
      if (edge === original) await choose(true, original?.host ?? host)
      if (edge === original || !verified) throw error
      return dial(edge)
    }
  })
  // Install once. Chromium keeps its pools, chat WSS and media signalling
  // intact while only new core sockets consult the latest route.
  const pac =
    'function FindProxyForURL(url,host){return host===' +
    JSON.stringify(host) +
    '?"PROXY 127.0.0.1:' +
    listener.address().port +
    '":"DIRECT"}'
  await ses.setProxy({
    mode: 'pac_script',
    pacScript: 'data:application/x-ns-proxy-autoconfig;base64,' + Buffer.from(pac).toString('base64'),
  })
  await choose(true)
  const timer = setInterval(() => choose().catch(() => {}), 30000)
  timer.unref()
}
const lookup = (h) => (h === host ? core : nodes.find((n) => n.host === h))
function mediaUrl(h) {
  const endpoint = lookup(h)
  if (!endpoint) throw Error('Refresh the server list and retry the call.')
  return 'wss://' + endpoint.host + ((endpoint.port ?? 443) === 443 ? '' : ':' + endpoint.port)
}
function origins() {
  const target = nodes.find((n) => n.updates)
  return target ? [target, routed()] : [routed()]
}
async function probe() {
  return choose()
}
module.exports = {
  core,
  init,
  request,
  lookup,
  mediaUrl,
  origins,
  refresh,
  probe,
  parse,
  boot,
  choose,
  routed,
  status,
}
