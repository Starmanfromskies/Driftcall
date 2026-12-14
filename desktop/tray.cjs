// Only state changes cross IPC. Keep the clock in Electron so it also runs with the window hidden.
function trayAnimator(tray, reducedMotion) {
  let images, state, timer
  function stop() {
    clearInterval(timer)
    timer = undefined
  }
  function paint() {
    stop()
    if (!images) return
    const { idle, muted, frames } = images
    if (state !== 'speaking') {
      tray.setImage(state === 'muted' ? muted : idle)
      return
    }
    let frame = 0
    const next = () => tray.setImage(frames[frame++ % frames.length])
    next()
    if (!reducedMotion()) timer = setInterval(next, 1000 / frames.length)
  }
  return {
    icons(next) {
      images = next
      paint()
    },
    update({ signedIn, inCall, muted, deafened, speaking, manualMute }) {
      const next = !signedIn
        ? 'idle'
        : manualMute || deafened || (inCall && muted)
          ? 'muted'
          : inCall && speaking
            ? 'speaking'
            : 'idle'
      if (state === next) return
      state = next
      paint()
    },
    stop,
  }
}

function trayMenu(state, icons, open, send, quit) {
  const { signedIn, inCall, online, connected, channelName, serverName, manualMute, deafened, sharing } =
    state
  const clean = (value) =>
    String(value ?? '')
      .replace(/[\r\n]/g, ' ')
      .slice(0, 60)
  const item = (label, icon, click) => ({
    label: label.replaceAll('&', '&&'),
    icon: icons[icon],
    click,
    enabled: !!click,
  })
  const connection = !signedIn ? 'Signed out' : online ? 'Connected' : 'Reconnecting…'
  const server = clean(serverName)
  const status = ['Lucid', connection]
  const items = [
    item('Open Lucid', 'idle', open),
    item(
      'Server · ' + connection + (server ? ' · ' + server : ''),
      !signedIn ? 'offline' : online ? 'online' : 'pending',
    ),
  ]
  const sep = () => ({ type: 'separator' })
  if (signedIn) {
    items.push(sep())
    if (inCall) {
      const channel = clean(channelName)
      status.push(channel)
      items.push(
        item(
          (connected ? 'Show call · ' : 'Connecting · ') + channel,
          connected ? 'call' : 'pending',
          send('show-call'),
        ),
      )
    }
    const micOff = manualMute || deafened
    status.push(
      deafened
        ? 'Speakers & mic muted'
        : manualMute
          ? 'Mic muted'
          : inCall
            ? state.muted
              ? 'Mic inactive'
              : 'Mic on'
            : 'No active call',
    )
    items.push(
      item(micOff ? 'Unmute microphone' : 'Mute microphone', micOff ? 'muted' : 'idle', send('mute')),
      item(
        deafened ? 'Unmute speakers' : 'Mute speakers and mic',
        deafened ? 'silent' : 'speaker',
        send('deafen'),
      ),
    )
    if (inCall) {
      if (sharing) {
        status.push('Sharing screen')
        items.push(item('Stop sharing', 'stop', send('stop-share')))
      }
      items.push(item('Leave call', 'leave', send('leave')))
    }
    items.push(sep(), item('Voice and video settings', 'settings', send('settings')))
  }
  items.push(sep(), item('Quit Lucid', 'quit', quit))
  return { items, tooltip: status.join(' · ') }
}
module.exports = { trayAnimator, trayMenu }
