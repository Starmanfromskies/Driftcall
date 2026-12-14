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

// Rasterize one seamless second once per icon selection, never on a voice event.
export function trayIcons(color: string, endColor: string) {
  const frames = Array.from({ length: 24 }, (_, frame) => {
    const phase = (frame / 24) * Math.PI * 2
    const heights = bars.map((_, i) => 31 + 18 * Math.sin(2 * phase - i * 1.6) + 7 * Math.sin(3 * phase + i))
    return iconImage(color, 32, heights, endColor)
  })
  return { frames, muted: iconImage('#ff454e', 32, [0, 0, 0, 0]) }
}
