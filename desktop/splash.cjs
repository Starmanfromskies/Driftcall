const { contextBridge, ipcRenderer: ipc } = require('electron')
contextBridge.exposeInMainWorld('drift', {
  waitForScreen: () => ipc.invoke('intro-ready'),
  expand: () => ipc.invoke('intro-expand'),
  chrome: (action) => ipc.invoke('intro-control', action),
})
