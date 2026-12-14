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
    update({ signedIn, inCall, muted, deafened, speaking }) {
      const next =
        !signedIn || !inCall ? 'idle' : muted || deafened ? 'muted' : speaking ? 'speaking' : 'idle'
      if (state === next) return
      state = next
      paint()
    },
    stop,
  }
}
module.exports = { trayAnimator }
