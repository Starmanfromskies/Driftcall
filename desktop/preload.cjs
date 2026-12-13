const { contextBridge, ipcRenderer: ipc } = require('electron')
const invoke =
  (name) =>
  (...args) =>
    ipc.invoke(name, ...args)
contextBridge.exposeInMainWorld('drift', {
  ...Object.fromEntries(
    ['init', 'session', 'copy', 'sources', 'select', 'open', 'save', 'check', 'upgrade'].map((name) => [
      name,
      invoke(name),
    ]),
  ),
  chrome: (action) => ipc.send('chrome', action),
  trayState: (state) => ipc.send('tray-state', state),
  onTrayAction: (cb) => {
    const listener = (_, action) => cb(action)
    ipc.on('tray-action', listener)
    return () => ipc.off('tray-action', listener)
  },
  notify: (title, body) => ipc.send('notify', title, body),
  progress: (cb) => {
    const f = (_, n) => cb(n)
    ipc.on('progress', f)
    return () => ipc.off('progress', f)
  },
})
