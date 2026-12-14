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

// Keep the Chromium surface stationary. Windows clips drawing and hit testing together.
function openingRect({ width, height }, progress) {
  const ease = progress < 0.5 ? 4 * progress ** 3 : 1 - 4 * (1 - progress) ** 3
  const x = Math.max(0, Math.round(((width - compact.width) * (1 - ease)) / 2))
  const y = Math.max(0, Math.round(((height - compact.height) * (1 - ease)) / 2))
  return { x, y, width: width - 2 * x, height: height - 2 * y }
}

function expandWindow(win, screen, reduceMotion) {
  const from = win.getBounds()
  const to = destination(from, screen.getDisplayMatching(from).workArea)
  const start = performance.now()
  return new Promise((resolve) => {
    let previous
    const frame = () => {
      if (win.isDestroyed()) return resolve()
      const progress =
        reduceMotion || !win.isVisible() || win.isMinimized()
          ? 1
          : Math.min(1, (performance.now() - start) / 620)
      if (progress === 1) {
        win.setShape([])
        win.setResizable(true)
        if (Object.keys(to).some((key) => from[key] !== to[key])) win.setBounds(to)
        win.setMinimumSize(Math.min(minimum.width, to.width), Math.min(minimum.height, to.height))
        win.setMaximizable(true)
        resolve()
        return
      }
      const rect = openingRect(from, progress)
      if (rect.x !== previous?.x || rect.y !== previous?.y) win.setShape([rect])
      previous = rect
      setTimeout(frame, 12)
    }
    frame()
  })
}

module.exports = { normal, minimum, destination, openingRect, expandWindow }
