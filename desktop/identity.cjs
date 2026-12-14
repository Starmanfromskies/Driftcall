const path = require('node:path')
const appId = 'app.driftcall.desktop'

function taskbarDetails({ packaged, resources, root, exe, exists }) {
  const icon = packaged ? path.join(resources, 'lucid.ico') : path.join(root, 'build', 'icon.ico')
  return {
    appId: packaged ? appId : appId + '.dev',
    appIconPath: packaged && !exists(icon) ? exe : icon,
    appIconIndex: 0,
    relaunchCommand: packaged ? '"' + exe + '"' : '"' + exe + '" "' + root + '"',
    relaunchDisplayName: 'Lucid',
  }
}

function brandWindow(window, details, icon) {
  const apply = () => {
    if (window.isDestroyed()) return
    const image = icon()
    if (!image.isEmpty()) window.setIcon(image)
    window.setAppDetails?.(details)
  }
  apply()
  window.on('show', apply)
  window.on('restore', apply)
}

// Older development launches let Windows register Electron under the installed app ID.
function separateDevShortcut(shell, programs) {
  const file = path.join(programs, 'Electron.lnk')
  try {
    const old = shell.readShortcutLink(file)
    if (
      old.appUserModelId !== appId ||
      !/[\\/](driftcall|lucid)[\\/]node_modules[\\/]electron[\\/]dist[\\/]electron\.exe$/i.test(old.target)
    )
      return false
    return shell.writeShortcutLink(file, 'update', { appUserModelId: appId + '.dev' })
  } catch {
    return false
  }
}
module.exports = { appId, taskbarDetails, brandWindow, separateDevShortcut }
