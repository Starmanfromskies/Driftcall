// Run from the Linux checkout with a private test LiveKit process, the
// packaged relay and ephemeral credentials. No actual camera or mic access.
const { app, BrowserWindow } = require('electron')
const { readFileSync, mkdtempSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { AccessToken } = require('livekit-server-sdk')
const { pathToFileURL } = require('node:url')
const root = mkdtempSync(join(app.getPath('temp'), 'lucid-room-'))
app.setPath('userData', root)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
const { LK_SECRET, TURN_IP, TURN_PORT } = process.env
async function exercise(tokens, turn) {
  const { Room, RoomEvent, Track } = window.LivekitClient
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const rooms = [new Room(), new Room()]
  const results = [{}, {}]
  const pcs = []
  const PC = window.RTCPeerConnection
  window.RTCPeerConnection = class extends PC {
    constructor(config) {
      super(config)
      pcs.push(this)
    }
  }
  const audio = new AudioContext()
  const refs = []
  for (const [i, room] of rooms.entries()) {
    room.on(RoomEvent.TrackSubscribed, (track, pub) => {
      const element = track.attach()
      element.muted = true
      document.body.append(element)
      void element.play()
      refs.push(element)
    })
    const uri = 'turn:' + turn.host + ':' + turn.port
    const rtcConfig = i
      ? {
          iceTransportPolicy: 'relay',
          iceServers: [
            {
              urls: turn.tcp ? [uri + '?transport=tcp'] : [uri + '?transport=udp', uri + '?transport=tcp'],
              username: turn.username,
              credential: turn.credential,
            },
          ],
        }
      : { iceServers: [] }
    await room.connect('ws://127.0.0.1:17880', tokens[i], { rtcConfig })
    const signal = audio.createOscillator(),
      sink = audio.createMediaStreamDestination()
    signal.frequency.value = 300 + i * 100
    signal.connect(sink)
    signal.start()
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const context = canvas.getContext('2d')
    setInterval(() => {
      context.fillStyle = 'hsl(' + (Math.floor(performance.now() / 10) % 360) + ' 90% 50%)'
      context.fillRect(0, 0, 320, 180)
    }, 60)
    await room.localParticipant.publishTrack(sink.stream.getAudioTracks()[0], {
      source: Track.Source.Microphone,
    })
    await room.localParticipant.publishTrack(canvas.captureStream(12).getVideoTracks()[0], {
      source: Track.Source.ScreenShare,
    })
  }
  for (let n = 0; n < 40; n++) {
    await sleep(350)
    for (const [i, room] of rooms.entries()) {
      for (const p of room.remoteParticipants.values())
        for (const pub of p.trackPublications.values()) {
          const stats = await pub.track?.getRTCStatsReport()
          stats?.forEach((s) => {
            if (s.type === 'inbound-rtp') results[i][s.kind] = s.bytesReceived
          })
        }
    }
    if (results.every((r) => r.video > 2000 && r.audio > 2000)) break
  }
  const paths = []
  for (const pc of pcs)
    if (pc.getConfiguration().iceTransportPolicy === 'relay') {
      const stats = await pc.getStats()
      stats.forEach((s) => {
        if (s.type === 'transport' && s.selectedCandidatePairId) {
          const pair = stats.get(s.selectedCandidatePairId)
          const selected = stats.get(pair.localCandidateId)
          paths.push({ type: selected.candidateType, protocol: selected.relayProtocol })
        }
      })
    }
  for (const room of rooms) await room.disconnect()
  return { results, paths }
}
async function run() {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { backgroundThrottling: false, sandbox: true },
  })
  await win.loadURL('data:text/html,<html><body></body></html>')
  await win.webContents.executeJavaScript(
    readFileSync('node_modules/livekit-client/dist/livekit-client.umd.js', 'utf8') + '\n;void 0',
  )
  const { turnAccess } = await import(pathToFileURL(resolve('server/relay.mjs')))
  const turn = turnAccess({ host: TURN_IP, port: Number(TURN_PORT), secret: LK_SECRET }, 2, 1)
  turn.tcp = process.argv.includes('--tcp')
  const tokens = await Promise.all(
    [1, 2].map((n) => {
      const t = new AccessToken('lucidtest', LK_SECRET, { identity: String(n), ttl: '1m' })
      t.addGrant({ roomJoin: true, room: 'relay-smoke' })
      return t.toJwt()
    }),
  )
  const result = await win.webContents.executeJavaScript(
    '(' + exercise.toString() + ')(' + JSON.stringify(tokens) + ',' + JSON.stringify(turn) + ')',
  )
  console.log(JSON.stringify(result))
  const ok =
    result.results.every((r) => r.audio > 2000 && r.video > 2000) &&
    result.paths.length &&
    result.paths.every((p) => p.type === 'relay' && (!turn.tcp || p.protocol === 'tcp'))
  app.exit(ok ? 0 : 1)
}
setTimeout(() => app.exit(2), 50000)
app
  .whenReady()
  .then(run)
  .catch((e) => {
    console.error(e.message.slice(0, 160))
    app.exit(1)
  })
