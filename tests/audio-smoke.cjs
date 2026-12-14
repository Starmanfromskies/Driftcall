// Run with electron tests/audio-smoke.cjs after vite build. No hardware or network required.
const { app, BrowserWindow, session, ipcMain } = require('electron')
const { join, resolve } = require('node:path')
const fs = require('node:fs')
app.setAppUserModelId('app.driftcall.audio.fixture')
app.setPath('userData', fs.mkdtempSync(join(app.getPath('temp'), 'lucid-audio-')))
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
const report = resolve('release/audio-smoke.json')
const root = process.argv.includes('--packaged')
  ? resolve('release/win-unpacked/resources/app.asar')
  : process.cwd()
async function exercise(url) {
  const { voiceChain } = await import(url)
  const audio = new AudioContext({ sampleRate: 48000 })
  await audio.resume()
  const results = []
  for (const noiseMode of ['off', 'system', 'rnnoise', 'gtcrn']) {
    for (const enhancement of ['off', 'clarity', 'studio']) {
      const source = audio.createBufferSource()
      const buffer = audio.createBuffer(1, 48000, 48000)
      const values = buffer.getChannelData(0)
      for (let i = 0; i < values.length; i++) {
        const t = i / 48000,
          phase = 2 * Math.PI * (125 * t + 14 * t * t)
        values[i] =
          0.11 *
          (1 + 0.5 * Math.sin(30 * t)) *
          (Math.sin(phase) + 0.6 * Math.sin(4 * phase) + 0.2 * Math.sin(13 * phase))
      }
      source.buffer = buffer
      source.loop = true
      const graph = await voiceChain(audio, source, { noiseMode, enhancement })
      const analyser = audio.createAnalyser()
      graph.output.connect(analyser).connect(audio.createMediaStreamDestination())
      source.start()
      await new Promise((resolve) => setTimeout(resolve, 450))
      const data = new Float32Array(analyser.fftSize)
      analyser.getFloatTimeDomainData(data)
      const peak = Math.max(...data.map((x) => Math.abs(x)))
      results.push({ noiseMode, enhancement, peak })
      source.stop()
      analyser.disconnect()
      graph.close()
    }
  }
  await audio.close()
  return results
}
app
  .whenReady()
  .then(async () => {
    session.defaultSession.webRequest.onBeforeRequest((d, cb) =>
      cb({ cancel: /^https?:|^wss?:/.test(d.url) }),
    )
    ipcMain.handle('intro-ready', () => new Promise(() => {}))
    const win = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      webPreferences: { backgroundThrottling: false, preload: join(root, 'desktop/splash.cjs') },
    })
    const errors = []
    win.webContents.on('console-message', (e) => {
      if (e.level === 'error' && !e.message.includes('intro-ready')) errors.push(e.message.slice(0, 200))
    })
    const chunk = fs.readdirSync(join(root, 'dist/assets')).find((name) => name.startsWith('audioEngine-'))
    await win.loadFile(join(root, 'dist/index.html'))
    const rows = await win.webContents.executeJavaScript(
      '(' + exercise.toString() + ')("./assets/' + chunk + '")',
    )
    fs.writeFileSync(report, JSON.stringify({ rows, errors }))
    app.exit(
      rows.length === 12 && rows.every((r) => r.peak > 0 && Number.isFinite(r.peak)) && !errors.length
        ? 0
        : 1,
    )
  })
  .catch((e) => {
    fs.writeFileSync(report, e.stack)
    app.exit(1)
  })
