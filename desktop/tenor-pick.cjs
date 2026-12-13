// Sandbox preload for the live Tenor website. No Node or Driftcall API is
// exposed to the page. Only the user's chosen image crosses to the picker.
const { ipcRenderer } = require('electron')
if (process.isMainFrame) {
  window.addEventListener(
    'click',
    (event) => {
      if (
        !event.isTrusted ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return
      const link = event.target.closest?.('a[href*="/view/"]')
      const img = link?.querySelector('img')
      if (!img || !img.src) return
      const u = new URL(img.src)
      if (!/^media\d*\.tenor\.com$/i.test(u.hostname) || !/\.gif$/i.test(u.pathname)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      ipcRenderer.send('tenor:choose', img.src, link.href)
    },
    true,
  )
}
