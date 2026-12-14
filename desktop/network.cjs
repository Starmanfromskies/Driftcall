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
  session,
  listener,
  notify = () => {},
  sample = {},
  checked = 0,
  verified = false
function routed() {
  return edge ? { ...core, agent: transport.agent(core, edge) } : core
}
function remember(list) {
  nodes = parse(list)
  last = Date.now()
  if (cache)
    try {
      fs.writeFileSync(cache, JSON.stringify(list))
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
async function choose(force = false, avoid) {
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
        const health = await request(n, '/health', null, null, 2400)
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
          if (!dir.nodes.some((n) => n.host === candidate.host && n.cert.trim() === candidate.edge.ca.trim()))
            continue
          remember(dir.nodes)
        } catch {
          continue
        }
      }
      selected = candidate
      break
    }
    const old = edge
    if (selected) edge = selected.edge
    verified = !!selected
    checked = Date.now()
    sample = readings
    if (session && (initial || old?.pin !== edge?.pin)) {
      await session.setProxy(
        edge
          ? {
              mode: 'fixed_servers',
              proxyRules: '127.0.0.1:' + listener.address().port,
              proxyBypassRules: nodes.map((n) => n.host).join(';'),
            }
          : { mode: 'direct' },
      )
      if (!initial) await session.closeAllConnections()
    }
    notify(status())
    return sample
  })().finally(() => {
    checking = null
  })
  return checking
}
async function boot(ses, changed) {
  session = ses
  notify = changed
  listener = await transport.bridge(core, async () => {
    try {
      return await transport.tunnel(edge)
    } catch {
      await choose(true, edge?.host)
      if (!edge || !verified) throw Error('Reconnect')
      return transport.tunnel(edge)
    }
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
