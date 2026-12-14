const fs = require('node:fs/promises')
const { createWriteStream } = require('node:fs')
const { pipeline } = require('node:stream/promises')
const path = require('node:path')
const { createHash, verify } = require('node:crypto')
const { spawn, execFile } = require('node:child_process')
const { publicKey } = require('./host.json')
const { promisify } = require('node:util')

const formats = ['x86_64.AppImage', 'amd64.deb']
const name = (version, format) => 'Lucid-' + version + '-linux-' + format
const payload = ({ file, size, sha256 }) => Buffer.from(['lucid-linux-v1', file, size, sha256].join('\n'))
function validate(item, file, key = publicKey) {
  if (
    !item ||
    item.file !== file ||
    !Number.isSafeInteger(item.size) ||
    item.size <= 0 ||
    item.size > 1024 ** 3 ||
    !/^[a-f0-9]{64}$/.test(item.sha256) ||
    !verify(null, payload(item), key, Buffer.from(item.signature, 'base64'))
  )
    throw Error('Invalid Linux update signature')
  return item
}
async function download(response, item, dest, progress) {
  let size = 0,
    last = -1
  const hash = createHash('sha256')
  await pipeline(
    response.body,
    async function* (chunks) {
      for await (const chunk of chunks) {
        size += chunk.length
        if (size > item.size) throw Error('Unexpected package length')
        hash.update(chunk)
        const n = Math.floor((99 * size) / item.size)
        if (n !== last) progress((last = n))
        yield chunk
      }
    },
    createWriteStream(dest, { flags: 'wx', mode: 0o700 }),
  )
  if (size !== item.size || hash.digest('hex') !== item.sha256) throw Error('Corrupt package')
}
async function restart(target) {
  const env = { ...process.env }
  for (const k of ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD', 'LD_LIBRARY_PATH', 'LD_PRELOAD']) delete env[k]
  const child = spawn(
    '/bin/sh',
    [
      '-c',
      'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; exec "$2"',
      'lucid',
      String(process.pid),
      target,
    ],
    { env, cwd: '/', detached: true, stdio: 'ignore' },
  )
  await new Promise((ok, no) => {
    child.once('spawn', ok)
    child.once('error', no)
  })
  child.unref()
}
async function replaceImage(file, target, relaunch = restart) {
  const backup = file + '.old'
  await fs.link(target, backup)
  await fs.rename(file, target)
  try {
    await relaunch(target)
  } catch (e) {
    await fs.rename(backup, target)
    throw e
  }
}
async function install({ version }, progress) {
  if (!/^\d+\.\d+\.\d+$/.test(version) || process.arch !== 'x64') throw Error('Unsupported release')
  const image = process.env.APPIMAGE
  const target = await fs.realpath(image || process.execPath)
  if (!image && !/^\/opt\/(Lucid|lucid)\/lucid$/.test(target)) throw Error('Use an installed Linux package.')
  const file = name(version, formats[image ? 0 : 1])
  const get = async (asset, ms) => {
    const res = await fetch(
      'https://github.com/Starmanfromskies/Lucid/releases/download/v' + version + '/' + asset,
      { signal: AbortSignal.timeout(ms) },
    )
    if (!res.ok) throw Error('Linux download unavailable')
    return res
  }
  const list = await (await get(name(version, 'update.json'), 15000)).json()
  const item = validate(
    list.find((x) => x.file === file),
    file,
  )
  const dir = await fs.mkdtemp(
    path.join(image ? path.dirname(target) : require('node:os').tmpdir(), '.lucid-update-'),
  )
  const dest = path.join(dir, file)
  try {
    await download(await get(file, 600000), item, dest, progress)
    if (image) await replaceImage(dest, target)
    else {
      await promisify(execFile)('/usr/bin/pkexec', ['/usr/bin/dpkg', '--install', dest])
      await restart(target)
    }
    progress(100)
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
module.exports = { install, name, payload, formats, validate, download, replaceImage }
