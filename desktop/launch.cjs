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

function splashOptions(bounds) {
  return {
    ...bounds,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    thickFrame: false,
    hasShadow: false,
    resizable: false,
    maximizable: false,
  }
}

module.exports = { normal, minimum, destination, splashOptions }
