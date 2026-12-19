const { createWriteStream, promises: fs } = require('node:fs')
const { request } = require('node:https')
const tls = require('node:tls')
const { randomUUID } = require('node:crypto')
const { pipeline } = require('node:stream/promises')

// Only the desktop process handles the chosen path. Keep file bytes out of IPC.
module.exports = async function download(messageId, destination, token, progress) {
  const network = require('./network.cjs')
  const target = network.routed()
  const tmp = destination + '.' + randomUUID() + '.part'
  const stream = await new Promise((resolve, reject) => {
    const opts = {
      hostname: target.host,
      port: target.port || 443,
      agent: target.agent ?? false,
      ca: target.ca,
      path: '/api/download',
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      timeout: 60000,
    }
    if (target.pin && !target.agent) {
      opts.checkServerIdentity = (servername, cert) => {
        const err = tls.checkServerIdentity(servername, cert)
        if (err) return err
        return cert.fingerprint256 === target.pin ? undefined : Error('Certificate pin mismatch')
      }
    }
    const req = request(opts, (res) => {
      if (target.pin && res.socket?.getPeerCertificate) {
        const peer = res.socket.getPeerCertificate()
        if (peer?.fingerprint256 && peer.fingerprint256 !== target.pin) {
          res.destroy()
          return reject(Error('Certificate pin mismatch'))
        }
      }
      resolve(res)
    })
    req.on('timeout', () => req.destroy(Error('Download timed out.')))
    req.on('error', reject)
    req.end(JSON.stringify({ messageId }))
  })
  if (stream.statusCode !== 200) {
    stream.resume()
    throw Error('Could not download the attachment.')
  }
  const size = Number(stream.headers['content-length'])
  if (!Number.isSafeInteger(size) || size <= 0) {
    stream.resume()
    throw Error('Invalid attachment size.')
  }
  let count = 0,
    last = -1
  try {
    stream.on('data', (chunk) => {
      count += chunk.length
      if (count > size) return stream.destroy(Error('Unexpected download size.'))
      const n = Math.floor((100 * count) / size)
      if (n !== last) {
        last = n
        progress(n)
      }
    })
    await pipeline(stream, createWriteStream(tmp, { flags: 'wx' }))
    if (count !== size) throw Error('Download incomplete.')
    if (process.platform === 'win32')
      await fs.writeFile(tmp + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n').catch(() => {})
    await fs.rename(tmp, destination)
  } catch (e) {
    await fs.unlink(tmp).catch(() => {})
    throw e
  }
}
