// Pure Node zero-dependency PNG generator for Lucid's PWA and Apple Home Screen icons.
// Renders the 4-bar Clearwave waveform (matching src/Clearwave.tsx and src/wave.ts)
// with 4x4 supersampled SDF antialiasing onto Lucid lime (#b5f369).
import { deflateSync } from 'node:zlib'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

// Matches src/wave.ts (100 x 100 grid; heights exclude the two round caps).
const BARS = [48, 24, 38, 14]
const BAR_CENTERS = BARS.map((_, i) => 27 + 15 * i)
const BAR_RADIUS = 5
const GROUP_CENTER_X = (BAR_CENTERS[0] + BAR_CENTERS[BAR_CENTERS.length - 1]) / 2
const GROUP_CENTER_Y = 50
const CORNER_RADIUS = 23.4375

// Foreground Clearwave ink: #101114
const INK_R = 16
const INK_G = 17
const INK_B = 20

const SUB_OFFSETS = [0.125, 0.375, 0.625, 0.875]

const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const out = Buffer.allocUnsafe(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

function encodeRgbaPng(width, height, rgba) {
  const ihdr = Buffer.allocUnsafe(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // 8-bit per channel
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0 // Deflate compression
  ihdr[11] = 0 // Adaptive filtering
  ihdr[12] = 0 // Non-interlaced

  const srgb = Buffer.from([0]) // Perceptual sRGB rendering intent

  const stride = width * 4
  const scanlines = Buffer.allocUnsafe(height * (1 + stride))
  for (let y = 0; y < height; y++) {
    const dst = y * (1 + stride)
    const src = y * stride
    // Filter type 1 (Sub): compresses smooth backgrounds tightly while remaining trivial.
    scanlines[dst] = 1
    for (let x = 0; x < 4; x++) scanlines[dst + 1 + x] = rgba[src + x]
    for (let x = 4; x < stride; x++) {
      scanlines[dst + 1 + x] = (rgba[src + x] - rgba[src + x - 4]) & 0xff
    }
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('sRGB', srgb),
    pngChunk('IDAT', deflateSync(scanlines, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function capsuleSdf(gx, gy, bar) {
  const dx = gx - bar.cx
  const dy = Math.max(0, Math.abs(gy - bar.cy) - bar.halfH)
  return Math.hypot(dx, dy) - bar.r
}

function roundedSquareSdf(gx, gy, radius = CORNER_RADIUS) {
  const half = 50 - radius
  const qx = Math.abs(gx - 50) - half
  const qy = Math.abs(gy - 50) - half
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius
}

// Subtle overhead radial highlight on Lucid lime (#b5f369 -> rgb(181, 243, 105)).
function backgroundRgb(gx, gy) {
  const dx = (gx - 50) / 76
  const dy = (gy - 32) / 76
  const d2 = Math.min(1, dx * dx + dy * dy)
  const t = 1 - d2
  return [168 + 29 * t, 235 + 12 * t, 88 + 44 * t]
}

/**
 * Generate a crisp RGBA PNG buffer for Lucid's PWA / Apple Home Screen icon.
 * @param {number} size Square icon dimensions in pixels (e.g. 180, 192, 512)
 * @param {{ maskable?: boolean; opaque?: boolean }} [opts]
 * @returns {Buffer}
 */
export function generatePwaIcon(size, opts = {}) {
  if (!Number.isInteger(size) || size <= 0) {
    throw new RangeError(`Icon size must be a positive integer, got ${size}`)
  }

  const { maskable = false, opaque = true } = opts
  const fullBleed = maskable || opaque !== false

  // Maskable icons keep all 4 Clearwave bars centered strictly inside the 62% safe center zone
  // (max radial reach ~29.6% -> 59.1% diameter) so adaptive icon masks never clip any bar.
  const scale = maskable ? 0.78 : 1
  const bars = BARS.map((height, i) => {
    const cx = maskable ? 50 + (BAR_CENTERS[i] - GROUP_CENTER_X) * scale : BAR_CENTERS[i]
    const cy = GROUP_CENTER_Y
    const halfH = (height / 2) * scale
    const r = BAR_RADIUS * scale
    return { cx, cy, halfH, r, rSq: r * r }
  })

  const rgba = Buffer.allocUnsafe(size * size * 4)
  const step = 100 / size
  const margin = step * 0.75

  for (let py = 0; py < size; py++) {
    const cy = (py + 0.5) * step
    for (let px = 0; px < size; px++) {
      const cx = (px + 0.5) * step
      const idx = (py * size + px) * 4

      let bgAlpha = 1
      if (!fullBleed) {
        const dBg = roundedSquareSdf(cx, cy)
        if (dBg > margin) {
          bgAlpha = 0
        } else if (dBg > -margin) {
          let hits = 0
          for (let sy = 0; sy < 4; sy++) {
            const gy = (py + SUB_OFFSETS[sy]) * step
            for (let sx = 0; sx < 4; sx++) {
              const gx = (px + SUB_OFFSETS[sx]) * step
              if (roundedSquareSdf(gx, gy) <= 0) hits++
            }
          }
          bgAlpha = hits / 16
        }
      }

      if (bgAlpha === 0) {
        rgba[idx] = 0
        rgba[idx + 1] = 0
        rgba[idx + 2] = 0
        rgba[idx + 3] = 0
        continue
      }

      let minBarDist = Infinity
      for (let i = 0; i < bars.length; i++) {
        const d = capsuleSdf(cx, cy, bars[i])
        if (d < minBarDist) minBarDist = d
      }

      let barCov = 0
      if (minBarDist < -margin) {
        barCov = 1
      } else if (minBarDist <= margin) {
        let hits = 0
        for (let sy = 0; sy < 4; sy++) {
          const gy = (py + SUB_OFFSETS[sy]) * step
          for (let sx = 0; sx < 4; sx++) {
            const gx = (px + SUB_OFFSETS[sx]) * step
            for (let i = 0; i < bars.length; i++) {
              const b = bars[i]
              const dx = gx - b.cx
              const dy = Math.max(0, Math.abs(gy - b.cy) - b.halfH)
              if (dx * dx + dy * dy <= b.rSq) {
                hits++
                break
              }
            }
          }
        }
        barCov = hits / 16
      }

      const [bgR, bgG, bgB] = backgroundRgb(cx, cy)
      const inv = 1 - barCov
      rgba[idx] = Math.round(bgR * inv + INK_R * barCov)
      rgba[idx + 1] = Math.round(bgG * inv + INK_G * barCov)
      rgba[idx + 2] = Math.round(bgB * inv + INK_B * barCov)
      rgba[idx + 3] = Math.round(bgAlpha * 255)
    }
  }

  return encodeRgbaPng(size, size, rgba)
}
