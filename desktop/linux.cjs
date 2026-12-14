const fs = require('node:fs')
const path = require('node:path').posix

// A desktop entry is parsed twice (desktop-string escapes, then Exec quoting).
// AppImages launch from a temporary mount. Use the original file for login.
function loginEntry(executable, hidden) {
  if (!path.isAbsolute(executable) || /[\x00-\x1f]/.test(executable)) throw Error('Invalid launcher')
  const quoted = executable
    .replace(/["$\\`]/g, '\\$&')
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '%%')
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Lucid',
    'Icon=lucid',
    'Exec="' + quoted + '"' + (hidden ? ' --hidden' : ''),
    'X-Lucid-Autostart=true',
    '',
  ].join('\n')
}

function autostart(config, executable) {
  const folder = path.join(config, 'autostart')
  const file = path.join(folder, 'lucid-desktop.desktop')
  function read() {
    try {
      return fs.readFileSync(file, 'utf8')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return ''
    }
  }
  return {
    enabled() {
      const current = read()
      return current.includes('X-Lucid-Autostart=true') && !/^Hidden=true$/m.test(current)
    },
    save(settings) {
      const old = read()
      if (old && !old.includes('X-Lucid-Autostart=true'))
        throw Error('An existing login entry is managed outside Lucid.')
      if (!settings.openAtLogin) {
        if (old) fs.unlinkSync(file)
        return
      }
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
      const tmp = file + '.' + process.pid
      fs.writeFileSync(tmp, loginEntry(executable, settings.startHidden), { flag: 'wx', mode: 0o600 })
      try {
        fs.renameSync(tmp, file)
      } finally {
        fs.rmSync(tmp, { force: true })
      }
    },
  }
}

// Never fetch or execute a Windows installer on Linux. Only display newer
// releases with a Linux artifact. The browser opens a fixed GitHub URL.
function newerRelease(releases, current) {
  const local = current.split('.').map(Number)
  for (const item of releases) {
    if (item.draft || item.prerelease || !/^v\d+\.\d+\.\d+$/.test(item.tag_name)) continue
    const version = item.tag_name.slice(1)
    const difference = version
      .split('.')
      .map((part, i) => Number(part) - local[i])
      .find(Boolean)
    if (!difference || difference < 0) continue
    const asset = item.assets.find(
      (a) =>
        a.name === 'Lucid-' + version + '-linux-x86_64.AppImage' ||
        a.name === 'Lucid-' + version + '-linux-amd64.deb',
    )
    if (asset) return { version, size: asset.size }
  }
  return null
}

async function check(version) {
  const response = await fetch('https://api.github.com/repos/Starmanfromskies/Lucid/releases?per_page=20', {
    headers: { 'User-Agent': 'Lucid-Desktop' },
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw Error('Could not check Linux releases.')
  return newerRelease(await response.json(), version)
}

function canSaveSession(storage) {
  return (
    ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'].includes(storage.getSelectedStorageBackend()) &&
    storage.isEncryptionAvailable()
  )
}
module.exports = { autostart, loginEntry, newerRelease, check, canSaveSession }
