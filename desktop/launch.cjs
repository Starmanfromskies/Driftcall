const compact = { width: 420, height: 310 }
const normal = { width: 1260, height: 824 }
const minimum = { width: 1000, height: 660 }

function destination(from, area) {
  const bounds = {}
  for (const [axis, size] of [
    ['x', 'width'],
    ['y', 'height'],
  ]) {
    bounds[size] = Math.min(normal[size], area[size])
    const centered = from[axis] + Math.round((from[size] - bounds[size]) / 2)
    bounds[axis] = Math.max(area[axis], Math.min(centered, area[axis] + area[size] - bounds[size]))
  }
  return bounds
}

// Electron's animated setBounds is macOS-only. Interpolate in DIPs on Windows.
function expandWindow(win, screen, reduceMotion) {
  const from = win.getBounds()
  const to = destination(from, screen.getDisplayMatching(from).workArea)
  win.setResizable(true)
  const start = performance.now()
  return new Promise((resolve) => {
    const frame = () => {
      if (win.isDestroyed()) return resolve()
      const progress =
        reduceMotion || !win.isVisible() || win.isMinimized()
          ? 1
          : Math.min(1, (performance.now() - start) / 620)
      if (progress === 1) {
        win.setBounds(to)
        win.setMinimumSize(Math.min(minimum.width, to.width), Math.min(minimum.height, to.height))
        win.setMaximizable(true)
        resolve()
        return
      }
      const ease = progress < 0.5 ? 4 * progress ** 3 : 1 - 4 * (1 - progress) ** 3
      const bounds = {}
      for (const key of Object.keys(to)) bounds[key] = Math.round(from[key] + (to[key] - from[key]) * ease)
      win.setBounds(bounds)
      // Leave room for Windows to apply the bounds before the next display refresh.
      setTimeout(frame, 8)
    }
    frame()
  })
}

module.exports = { compact, normal, minimum, destination, expandWindow }
