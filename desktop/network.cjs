const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')
const { X509Certificate } = require('node:crypto')
const { host, pin } = require('./host.json')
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
function refresh(force = false) {
  if (pending) return pending
  if (!force && Date.now() - last < 20000) return Promise.resolve()
  pending = request(core, '/routes', null, null, 4500)
    .then(({ nodes: list }) => {
      nodes = parse(list)
      last = Date.now()
      if (cache) fs.writeFileSync(cache, JSON.stringify(list))
    })
    .catch(() => {})
    .finally(() => {
      pending = null
    })
  return pending
}
const lookup = (h) => (h === host ? core : nodes.find((n) => n.host === h))
function mediaUrl(h) {
  const endpoint = lookup(h)
  if (!endpoint) throw Error('Refresh the server list and retry the call.')
  return 'wss://' + endpoint.host + ((endpoint.port ?? 443) === 443 ? '' : ':' + endpoint.port)
}
function origins() {
  const target = nodes.find((n) => n.updates)
  return target ? [target, core] : [core]
}
async function probe() {
  await refresh(true)
  const results = {}
  await Promise.all(
    [core, ...nodes].map(async (n) => {
      try {
        const start = performance.now()
        const valid = await request(n, '/health', null, null, 3200)
        if (valid.ok) results[n.host] = Math.max(1, Math.round(performance.now() - start))
      } catch {}
    }),
  )
  return results
}
module.exports = { core, init, request, lookup, mediaUrl, origins, refresh, probe, parse }
