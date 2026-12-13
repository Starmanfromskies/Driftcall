const crypto = require('node:crypto')
const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')
const { pipeline } = require('node:stream/promises')
const { host, publicKey } = require('./host.json')
const ca = fs.readFileSync(path.join(__dirname, 'server.crt'))
function download(name) {
  return new Promise((resolve, reject) => {
    const req = https.get({ hostname: host, path: '/updates/' + name, ca, timeout: 30000 }, (res) => {
      if (res.statusCode === 200) return resolve(res)
      res.resume()
      reject(Error('Update service returned ' + res.statusCode))
    })
    req.on('timeout', () => req.destroy(Error('Update timed out')))
    req.on('error', reject)
  })
}
function verify(info, current) {
  const { version, sha256, size, signature } = info
  if (
    !/^\d+\.\d+\.\d+$/.test(version) ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    !crypto.verify(
      null,
      Buffer.from([version, sha256, size].join('\n')),
      publicKey,
      Buffer.from(signature, 'base64'),
    )
  )
    throw Error('Invalid release signature')
  const before = current.split('.').map(Number)
  return (
    version
      .split('.')
      .map((n, i) => +n - before[i])
      .find((n) => n !== 0) > 0
  )
}
async function check(current) {
  const res = await download('latest.json')
  let text = ''
  for await (const part of res) {
    text += part
    if (text.length > 16384) throw Error('Invalid release information')
  }
  const info = JSON.parse(text)
  return verify(info, current) ? info : null
}
async function install(info, dir, onProgress) {
  const target = path.join(dir, 'Driftcall-Setup-' + info.version + '-' + crypto.randomUUID() + '.exe')
  const res = await download('Driftcall-Setup-' + info.version + '.exe')
  const hash = crypto.createHash('sha256')
  let n = 0,
    last = 0
  res.on('data', (chunk) => {
    hash.update(chunk)
    n += chunk.length
    if (n > info.size) res.destroy(Error('Unexpected download size'))
    const progress = Math.floor((n * 100) / info.size)
    if (progress !== last) onProgress((last = progress))
  })
  try {
    await pipeline(res, fs.createWriteStream(target, { flags: 'wx' }))
    if (n !== info.size || hash.digest('hex') !== info.sha256) throw Error('Incorrect download checksum')
    return target
  } catch (e) {
    await fs.promises.rm(target, { force: true })
    throw e
  }
}
module.exports = { check, install, verify }
