const fs = require('node:fs')
const { spawn: defaultSpawn } = require('node:child_process')

const CARD_WIDTH = 420
const CARD_HEIGHT = 310
const COMPACT_MARKER = Buffer.from('LucidUpdateForm', 'ascii')
const HEAD_SCAN_BYTES = 256 * 1024
const TAIL_SCAN_BYTES = 512 * 1024

function cardOrigin(splashBounds) {
  if (!splashBounds || typeof splashBounds !== 'object') return null
  const { x, y, width, height } = splashBounds
  if (![x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  const offsetX = Math.max(0, Math.round((width - CARD_WIDTH) / 2))
  const offsetY = Math.max(0, Math.round((height - CARD_HEIGHT) / 2))
  return {
    x: Math.round(x + offsetX),
    y: Math.round(y + offsetY),
  }
}

// Compiled Update.cs binaries embed the CLR metadata class name "LucidUpdateForm"
// near the end of the image (after the delta resource). Scanning head + tail
// detects compact updaters in <1ms without reading large NSIS installers into RAM.
function isCompactUpdater(filePath) {
  if (typeof filePath !== 'string' || !filePath) return false
  let fd
  try {
    fd = fs.openSync(filePath, 'r')
    const { size } = fs.fstatSync(fd)
    if (size < COMPACT_MARKER.length) return false
    if (size <= HEAD_SCAN_BYTES + TAIL_SCAN_BYTES) {
      const buf = Buffer.allocUnsafe(size)
      const read = fs.readSync(fd, buf, 0, size, 0)
      return buf.subarray(0, read).includes(COMPACT_MARKER)
    }
    const tailOffset = Math.max(0, size - TAIL_SCAN_BYTES)
    const tail = Buffer.allocUnsafe(TAIL_SCAN_BYTES)
    const tailRead = fs.readSync(fd, tail, 0, TAIL_SCAN_BYTES, tailOffset)
    if (tail.subarray(0, tailRead).includes(COMPACT_MARKER)) return true
    const head = Buffer.allocUnsafe(HEAD_SCAN_BYTES)
    const headRead = fs.readSync(fd, head, 0, HEAD_SCAN_BYTES, 0)
    return head.subarray(0, headRead).includes(COMPACT_MARKER)
  } catch {
    return false
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd)
      } catch {}
    }
  }
}

function wait(ms) {
  if (!ms || ms <= 0) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function createLaunchUpdater({
  updates,
  app,
  spawn = defaultSpawn,
  isLinux = process.platform === 'linux',
  currentVersion,
  getTempDir,
  sendToSplash,
  getSplashBounds,
  quitApp,
  resetDelayMs = 420,
  handoffDelayMs = 250,
  detectCompactUpdater = isCompactUpdater,
  pid = process.pid,
} = {}) {
  const version = currentVersion ?? app?.getVersion?.()
  const tempDirOf = getTempDir ?? (() => app?.getPath?.('temp'))
  const quit = quitApp ?? (() => app?.quit?.())
  const emit = (status) => {
    try {
      sendToSplash?.(status)
    } catch {}
  }

  let running = false
  let cancelled = false

  function cancel() {
    cancelled = true
  }

  async function runStartupCheck({ timeoutMs = 3500, stallTimeoutMs = 20000 } = {}) {
    if (isLinux || running || cancelled) return { found: false }
    if (!updates || typeof updates.check !== 'function' || typeof updates.install !== 'function' || !version)
      return { found: false }

    running = true
    try {
      let timer
      let timedOut = false
      const checkPromise = Promise.resolve().then(() => updates.check(version))
      // Prevent unhandled rejections if the check rejects after the timeout wins.
      checkPromise.catch(() => {})
      let info = null
      try {
        info = await Promise.race([
          checkPromise,
          new Promise((resolve) => {
            timer = setTimeout(() => {
              timedOut = true
              resolve(null)
            }, timeoutMs)
            timer.unref?.()
          }),
        ])
      } catch {
        return { found: false }
      } finally {
        clearTimeout(timer)
      }

      if (timedOut || !info || typeof info.version !== 'string' || cancelled) {
        return { found: false }
      }

      try {
        let lastPercent = 0
        let stallTimer
        let stalled = false
        let triggerStall
        const armStall = () => {
          clearTimeout(stallTimer)
          if (!stallTimeoutMs || stallTimeoutMs <= 0) return
          stallTimer = setTimeout(() => {
            stalled = true
            triggerStall?.()
          }, stallTimeoutMs)
          stallTimer.unref?.()
        }
        emit({ stage: 'downloading', version: info.version, percent: 0 })
        const stallPromise = new Promise((_, reject) => {
          triggerStall = () => reject(new Error('Update download stalled'))
        })
        armStall()
        const installPromise = Promise.resolve().then(() =>
          updates.install(info, tempDirOf(), (percent) => {
            if (cancelled || stalled) return
            armStall()
            const clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)))
            lastPercent = clamped
            emit({ stage: 'downloading', version: info.version, percent: clamped })
          }),
        )
        installPromise.catch(() => {})
        let file
        try {
          file = await Promise.race([installPromise, stallPromise])
        } finally {
          clearTimeout(stallTimer)
        }
        if (cancelled) return { found: false }
        if (stalled) return { found: false, stalled: true }

        if (lastPercent < 100) {
          emit({ stage: 'downloading', version: info.version, percent: 100 })
        }

        emit({ stage: 'resetting', version: info.version, percent: 0 })
        await wait(resetDelayMs)
        if (cancelled) return { found: false }

        emit({ stage: 'installing', version: info.version, percent: 0 })

        const compact = Boolean(detectCompactUpdater(file))
        let args
        let spawnOpts
        if (compact) {
          args = ['--auto', '--wait-pid=' + pid]
          const origin = cardOrigin(typeof getSplashBounds === 'function' ? getSplashBounds() : null)
          if (origin) args.push('--x=' + origin.x, '--y=' + origin.y)
          spawnOpts = { detached: true, stdio: 'ignore', windowsHide: false }
        } else {
          args = ['/S', '--updated', '--force-run']
          spawnOpts = { detached: true, stdio: 'ignore', windowsHide: true }
        }

        const child = spawn(file, args, spawnOpts)
        await new Promise((resolve, reject) => {
          child.once('spawn', resolve)
          child.once('error', reject)
        })
        child.unref?.()

        await wait(handoffDelayMs)
        quit()
        return { found: true, handoff: true, version: info.version, file, compact }
      } catch (error) {
        emit({ stage: 'idle' })
        return error && error.message === 'Update download stalled'
          ? { found: false, stalled: true, error }
          : { found: false, error }
      }
    } finally {
      running = false
    }
  }

  return { runStartupCheck, cancel }
}

module.exports = {
  CARD_WIDTH,
  CARD_HEIGHT,
  cardOrigin,
  isCompactUpdater,
  createLaunchUpdater,
}
