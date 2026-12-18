const { contextBridge, ipcRenderer: ipc } = require('electron')

contextBridge.exposeInMainWorld('lucidNotify', {
  onItems(cb) {
    const listener = (_event, items) => cb(items)
    ipc.on('notify-overlay:items', listener)
    return () => ipc.off('notify-overlay:items', listener)
  },
  ready() {
    ipc.send('notify-overlay:ready')
  },
  resize(height) {
    ipc.send('notify-overlay:resize', Number(height) || 0)
  },
  action(id, action) {
    ipc.send('notify-overlay:action', { id, action })
  },
  hover(id, hovered) {
    ipc.send('notify-overlay:hover', { id, hovered: !!hovered })
  },
})
