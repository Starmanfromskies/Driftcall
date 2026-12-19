// Read executable links for this user only. Never read or transmit command lines.
const fs = require('node:fs/promises')
const path = require('node:path').posix
const { detect, normalizeCustom } = require('./games.cjs')

async function executables(proc, uid) {
  const files = new Set()
  const entries = await fs.readdir(proc)
  for (const pid of entries) {
    if (!/^\d+$/.test(pid)) continue
    const base = path.join(proc, pid)
    try {
      if ((await fs.stat(base)).uid !== uid) continue
      files.add(await fs.readlink(path.join(base, 'exe')))
    } catch {
      // A process can exit or deny access between samples.
    }
  }
  return [...files]
}

// Derive library locations from recognized Steam paths, including external drives.
async function libraries(files) {
  const dirs = new Map()
  const roots = new Set()
  for (const file of files) {
    const index = file.lastIndexOf('/steamapps/common/')
    if (index >= 0) roots.add(file.slice(0, index) + '/steamapps')
  }
  for (const root of roots) {
    const entries = await fs.readdir(root).catch(() => [])
    for (const entry of entries) {
      if (!/^appmanifest_\d+\.acf$/i.test(entry)) continue
      const data = await fs.readFile(path.join(root, entry), 'utf8').catch(() => '')
      const dir = data.match(/"installdir"\s+"([^"/]+)"/i)?.[1]
      const title = data
        .match(/"name"\s+"([^"]+)"/i)?.[1]
        ?.trim()
        .slice(0, 100)
      if (
        dir &&
        dir !== '.' &&
        dir !== '..' &&
        title &&
        !/Steam Linux Runtime|Proton \d|Steamworks Common/i.test(title)
      )
        dirs.set(path.join(root, 'common', dir).toLowerCase(), title)
    }
  }
  return dirs
}

function observe(custom, emit) {
  const normalized = normalizeCustom(custom)
  let timer,
    stopped = false,
    previous = '',
    dirs = new Map(),
    expires = 0
  async function sample() {
    try {
      const files = await executables('/proc', process.getuid())
      const current = files
        .filter((f) => f.includes('/steamapps/common/'))
        .sort()
        .join('\n')
      if (previous !== current || Date.now() >= expires) {
        dirs = await libraries(files)
        previous = current
        expires = Date.now() + 600000
      }
      if (!stopped) emit(detect(files, dirs, normalized, path))
    } catch {
      if (!stopped) emit(null)
    }
    if (!stopped) timer = setTimeout(sample, 12000)
  }
  void sample()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
module.exports = { observe, executables, libraries }
