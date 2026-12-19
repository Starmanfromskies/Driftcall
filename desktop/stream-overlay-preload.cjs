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
  onAnnotate(cb) {
    if (typeof cb !== 'function') return () => {}
    const listener = (_event, payload) => cb(payload)
    ipc.on('stream-overlay:annotate', listener)
    return () => ipc.off('stream-overlay:annotate', listener)
  },
  sendPacket(packet) {
    ipc.send('stream-overlay:packet', packet)
  },
  sendControl(action) {
    ipc.send('stream-overlay:control', action)
  },
  setMouseIgnore(ignore) {
    ipc.send('stream-overlay:mouse-ignore', Boolean(ignore))
  },
})
