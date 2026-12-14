const { ipcMain, session, WebContentsView } = require('electron')
const path = require('node:path')
const { searchURL, tenorPage, gifURL, selectedGif } = require('./tenor-media.cjs')

// A separate top-level browser surface keeps Tenor in its own session. The
// search field lives in the app. Tenor still renders and scrolls the results.
const theme = `
html{color-scheme:dark;scrollbar-width:thin;overflow-x:hidden}
body,.BaseApp,.container,.TopBar,.page,.NavBar{background-color:#1d1e24!important;color:#e3e5e9!important}
.container{box-sizing:border-box!important;width:100%!important;max-width:100%!important;padding-left:6px!important;padding-right:6px!important}
.TopBarComponent.TopSearchBar{display:none!important}
.SearchPage{padding-top:56px!important;margin-top:0!important}
.gallery-container{display:flex!important;flex-direction:column}
.gallery-container>.search{order:-1;min-width:0;width:100%}
.search .RelatedTag{padding:5px 9px!important;margin:3px!important;font-size:13px!important;height:auto!important;line-height:20px!important;border-radius:8px!important;background:#383942!important;color:#edeef2!important}
.UniversalSearchFormatToggle{margin:8px 0!important}
.UniversalGifList{margin-top:0!important;padding-top:0!important}
.UniversalGifListItem{border-radius:11px!important;overflow:hidden}
.UniversalGifListItem:hover{outline:2px solid #b5f369;outline-offset:-2px;cursor:pointer}
a{color:#82d8ff} h1,h2{color:#e0e0e8!important}
.NavBar .navicon{filter:invert(1)}
`
module.exports = function tenor(win) {
  const ses = session.fromPartition('tenor-picker')
  ses.setPermissionCheckHandler(() => false)
  ses.setPermissionRequestHandler((_contents, _permission, done) => done(false))
  ses.on('will-download', (e) => e.preventDefault())
  let picker
  const current = (p) => p && p === picker && !win.isDestroyed()
  const send = (p, status, extra = {}) => {
    if (current(p)) win.webContents.send('tenor:event', { id: p.id, status, ...extra })
  }
  const hide = () => {
    if (!picker) return
    const { view, abort, timer } = picker
    picker = undefined
    clearTimeout(timer)
    abort?.abort()
    if (!win.isDestroyed()) win.contentView.removeChildView(view)
    if (!view.webContents.isDestroyed()) view.webContents.close()
  }
  const position = (p, bounds) => {
    const scale = win.webContents.getZoomFactor()
    const { width: w, height: h } = win.getContentBounds()
    const x = Math.max(0, Math.round(bounds.x * scale)),
      y = Math.max(0, Math.round(bounds.y * scale))
    const width = Math.min(w - x, Math.round(bounds.width * scale))
    const height = Math.min(h - y, Math.round(bounds.height * scale))
    if (width > 0 && height > 0) p.view.setBounds({ x, y, width, height })
  }
  function start(id, query, bounds) {
    hide()
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        preload: path.join(__dirname, 'tenor-pick.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        disableDialogs: true,
        spellcheck: false,
        backgroundThrottling: true,
      },
    })
    const p = (picker = { id, view, query })
    const wc = view.webContents
    view.setBackgroundColor('#1d1e24')
    view.setBorderRadius(10)
    view.setVisible(false)
    win.contentView.addChildView(view)
    position(p, bounds)
    wc.setAudioMuted(true)
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    const navigate = (e, url) => {
      if (!tenorPage(e.url || url)) e.preventDefault()
    }
    wc.on('will-navigate', navigate)
    wc.on('will-redirect', navigate)
    wc.on('before-input-event', (e, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        e.preventDefault()
        send(p, 'close')
      }
    })
    const fail = () => {
      if (!current(p)) return
      clearTimeout(p.timer)
      view.setVisible(false)
      send(p, 'error', { message: 'Tenor could not load. Check your connection, retry or use My GIFs.' })
    }
    wc.on('render-process-gone', fail)
    wc.on('did-fail-load', (_, code, _desc, _url, main) => {
      if (main && code !== -3) fail()
    })
    wc.on('dom-ready', async () => {
      if (!current(p) || !tenorPage(wc.getURL())) return
      clearTimeout(p.timer)
      wc.setZoomFactor(0.78)
      await wc.insertCSS(theme).catch(() => {})
      if (!current(p) || p.chosen) return
      view.setVisible(true)
      send(p, 'ready')
    })
    p.timer = setTimeout(() => {
      if (current(p)) {
        wc.stop()
        fail()
      }
    }, 22000)
    wc.loadURL(searchURL(query)).catch((e) => {
      if (e.code !== 'ERR_ABORTED') fail()
    })
  }
  async function choose(p, src, link) {
    if (!current(p) || p.abort || !gifURL(src) || !tenorPage(link)) return
    p.chosen = { src, link }
    p.view.setVisible(false)
    win.webContents.focus()
    send(p, 'loading')
    const abort = (p.abort = new AbortController())
    const timeout = setTimeout(() => abort.abort(), 20000)
    try {
      const bytes = await selectedGif(ses.fetch.bind(ses), src, abort.signal)
      if (p.abort === abort) send(p, 'preview', { bytes, link, name: new URL(src).pathname.split('/').pop() })
    } catch (e) {
      if (p.abort === abort)
        send(p, 'failed', {
          message: e.message.startsWith('This result')
            ? e.message
            : 'Could not load this GIF. Try again or select another.',
        })
    } finally {
      clearTimeout(timeout)
      if (p.abort === abort) p.abort = undefined
    }
  }
  ipcMain.on('tenor:choose', (event, src, link) => {
    const p = picker
    if (
      p &&
      !p.chosen &&
      event.sender === p.view.webContents &&
      event.senderFrame === event.sender.mainFrame &&
      tenorPage(event.sender.getURL())
    )
      void choose(p, src, link)
  })
  ipcMain.on('tenor:control', (event, command) => {
    // Check the sender before reading the message so other frames cannot throw in the main process.
    if (win.isDestroyed() || event.senderFrame !== win.webContents.mainFrame) return
    if (!command || typeof command !== 'object') return
    const { id, action, query, bounds } = command
    if (action === 'open') return start(id, query, bounds)
    const p = picker
    if (!p || id !== p.id) return
    if (action === 'hide') hide()
    if (action === 'resize') position(p, bounds)
    if (action === 'retry' && p.chosen) void choose(p, p.chosen.src, p.chosen.link)
    if (action === 'back') {
      const job = p.abort
      p.abort = undefined
      job?.abort()
      p.chosen = undefined
      p.view.setVisible(true)
      send(p, 'ready')
    }
  })
  win.webContents.on('did-start-loading', hide)
  win.webContents.on('render-process-gone', hide)
  win.on('closed', hide)
}
