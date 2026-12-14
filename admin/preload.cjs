const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('panel', {
  run: (name, body) => ipcRenderer.invoke('action', name, body),
  status: (fn) => ipcRenderer.on('status', (_, text) => fn(text)),
})
