// Clearwave uses a 100 × 100 grid. Heights exclude the two round caps.
export const bars = [48, 24, 38, 14]
export const center = (i: number) => 27 + 15 * i

export function iconImage(color: string, size: number, heights = bars, endColor = color) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.scale(size / 100, size / 100)
  const fill = ctx.createLinearGradient(0, 0, 100, 100)
  fill.addColorStop(0, color)
  fill.addColorStop(1, endColor)
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(0, 0, 100, 100, 23.4375)
  ctx.fill()
  ctx.fillStyle = '#101114'
  heights.forEach((height, i) => {
    ctx.beginPath()
    ctx.roundRect(center(i) - 5, 45 - height / 2, 10, height + 10, 5)
    ctx.fill()
  })
  return canvas.toDataURL()
}

// Draw at 6x with spacing sized for the smallest Windows taskbar slot.
function smallWave(color: string, end: string, heights: number[]) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const c = canvas.getContext('2d')!
  c.scale(6, 6)
  const gradient = c.createLinearGradient(0, 0, 16, 16)
  gradient.addColorStop(0, color)
  gradient.addColorStop(1, end)
  c.fillStyle = gradient
  c.beginPath()
  c.roundRect(0, 0, 16, 16, 4)
  c.fill()
  c.fillStyle = '#101114'
  heights.forEach((h, i) => {
    const height = h === 0 ? 2 : 2 + h / 6
    c.beginPath()
    c.roundRect([2, 5, 9, 12][i], 8 - height / 2, 2, height, 1)
    c.fill()
  })
  return canvas.toDataURL()
}
function glyph(path: string, color: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const c = canvas.getContext('2d')!
  c.scale(4, 4)
  c.lineWidth = 2.4
  c.lineJoin = c.lineCap = 'round'
  c.strokeStyle = color
  c.stroke(new Path2D(path))
  return canvas.toDataURL()
}
function menuIcons() {
  const sound = 'M3 9H7L12 5V19L7 15H3Z'
  const signal = 'M4 19V16 M9 19V12 M14 19V8 M19 19V4'
  const blue = '#5095ef',
    green = '#33bd82',
    red = '#ef5560'
  return {
    online: glyph(signal, green),
    offline: glyph(signal, red),
    pending: glyph(signal, '#e5a436'),
    speaker: glyph(sound + ' M16 9Q19 12 16 15 M19 6Q25 12 19 18', blue),
    silent: glyph(sound + ' M16 10L21 15 M21 10L16 15', red),
    call: glyph('M5 14V11A7 7 0 0 1 19 11V14 M5 13H8V19H5Z M19 13H16V19H19Z', green),
    stop: glyph('M3 4H21V17H3Z M9 21H15 M10 9L14 13 M14 9L10 13', red),
    leave: glyph('M3 15Q12 6 21 15L19 19L15 17V14H9V17L5 19Z', red),
    settings: glyph('M3 6H7 M11 6H21 M3 12H14 M18 12H21 M3 18H7 M11 18H21 M8 4V8 M16 10V14 M8 16V20', blue),
    quit: glyph('M12 3V11 M6 6A9 9 0 1 0 18 6', red),
  }
}
// Rasterize one seamless second once per icon selection, never on a voice event.
export function trayIcons(color: string, endColor: string) {
  const frames = Array.from({ length: 24 }, (_, frame) => {
    const phase = (frame / 24) * Math.PI * 2
    const heights = bars.map((_, i) => 31 + 18 * Math.sin(2 * phase - i * 1.6) + 7 * Math.sin(3 * phase + i))
    return smallWave(color, endColor, heights)
  })
  return {
    frames,
    idle: smallWave(color, endColor, bars),
    muted: smallWave('#ff454e', '#ff454e', [0, 0, 0, 0]),
    menu: menuIcons(),
  }
}
