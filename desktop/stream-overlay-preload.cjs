const { contextBridge, ipcRenderer: ipc } = require('electron')

contextBridge.exposeInMainWorld('streamOverlay', {
  ready() {
    ipc.send('stream-overlay:ready')
  },
  onSync(cb) {
    if (typeof cb !== 'function') return () => {}
    const listener = (_event, payload) => cb(payload)
    ipc.on('stream-overlay:sync', listener)
    return () => ipc.off('stream-overlay:sync', listener)
  },
})
