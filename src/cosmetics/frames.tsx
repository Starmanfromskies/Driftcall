import type { ReactNode } from 'react'
import {
  Pair,
  Repeat,
  Spark,
  arc,
  at,
  band,
  circle,
  line,
  noise,
  poly,
  ring,
  round,
  sprite,
  sweep,
  timing,
  turn,
  xy,
  type Point,
} from './framesKit'
import './frames.css'

// Gaming frames added in 1.0.7. Every design draws on the shared 100-unit face from AvatarFrame and only
// animates transform and opacity. `.af-fine` marks details that are hidden at voice-list size (36 px and
// below), and `.af-band` marks dense rings that fade further while the member is speaking.
export type Ink = { paint: string; bright: string; mid: string; low: string; uid: string }

const outside = (cx: number, cy: number) => Math.hypot(cx - 50, cy - 50) >= 53
const url = (k: Ink, name: string) => 'url(#' + k.uid + name + ')'

// ---------- Arcade ----------

const coinRing = (() => {
  const out = { hi: '', mid: '', lo: '' }
  for (let gx = -14; gx < 14; gx++)
    for (let gy = -14; gy < 14; gy++) {
      const cx = 50 + (gx + 0.5) * 5
      const cy = 50 + (gy + 0.5) * 5
      const d = Math.hypot(cx - 50, cy - 50)
      if (d < 54 || d > 60.5) continue
      const light = (100 - cx - cy) / (d * Math.SQRT2)
      out[light > 0.45 ? 'hi' : light < -0.45 ? 'lo' : 'mid'] +=
        'M' + (cx - 2.5) + ' ' + (cy - 2.5) + 'h5v5h-5Z'
    }
  return out
})()
const coinArt = ['..aaa..', '.adbba.', 'adbcbba', 'abbcbba', 'abbcbba', '.abbba.', '..aaa..']
const coins = (
  [
    [16, 2],
    [46, 2.5],
    [76, 2],
  ] as const
).map(([a, s]) => {
  const [x, y] = at(67, a)
  return sprite(coinArt, s, x - 3.5 * s, y - 3.5 * s)
})
const plusArt = ['..a..', '..a..', 'aabaa', '..a..', '..a..']
const coinSparks = [-38, -72, 132].map((a) => {
  const [x, y] = at(66, a)
  return sprite(plusArt, 1.8, x - 4.5, y - 4.5)
})

const gauge = Array.from({ length: 16 }, (_, i) => band(55, 61.5, 216 + i * 18, 229.5 + i * 18))
const powerPlus = sprite(plusArt, 1.6, 16, 100)

const buttons = [
  [118, '#ff3d5a', '#a3122c'],
  [143, '#ffd23d', '#a87a00'],
  [168, '#3dc8ff', '#0b6f9a'],
  [193, '#3ddc84', '#11804a'],
] as const

// Two hand-drawn sprite frames for the side flames: r is the outer red, o orange, y the hot core.
const flameA = [
  '..r.....',
  '..r..r..',
  '.rr..r..',
  '.ror.rr.',
  'rooo.ror',
  'royorroo',
  '.royooyo',
  '.royyyyy',
  'rooyyyyy',
  'royyyyyy',
  'rroyyyyy',
  '.royyyyy',
  '.rooyyyy',
  'rroyyyyy',
  '.rooyyyy',
  '..rooyyy',
  '..rrooyy',
  '...rrooy',
  '....rroo',
]
const flameB = [
  '........',
  '.r...r..',
  '.r..rr..',
  'rr..ror.',
  'ror.roo.',
  'roorroyo',
  'royoyyor',
  '.royyyoo',
  '.royyyyy',
  'rooyyyyy',
  'royyyyyy',
  'rroyyyyy',
  '.rooyyyy',
  '.royyyyy',
  'rrooyyyy',
  '.rrooyyy',
  '...rooyy',
  '..rrrooy',
  '....rroo',
]
function flameBed(phase: number) {
  const out = { r: '', o: '', y: '' }
  for (let gx = -9; gx <= 8; gx++)
    for (let gy = 9; gy < 17; gy++) {
      const cx = 52 + gx * 4
      const cy = 52 + gy * 4
      const d = Math.hypot(cx - 50, cy - 50)
      const edge = 59.5 + 2.4 * Math.sin(cx * 0.55 + phase)
      if (d < 53 || d > edge) continue
      const depth = edge - d
      out[depth < 2.5 ? 'r' : depth < 5 ? 'o' : 'y'] += 'M' + (cx - 2) + ' ' + (cy - 2) + 'h4v4h-4Z'
    }
  return out
}
const blaze = [
  { side: sprite(flameA, 4, -17, 22, outside), bed: flameBed(0) },
  { side: sprite(flameB, 4, -17, 22, outside), bed: flameBed(2.4) },
]

const chevron = sprite(['...a...', '..aba..', '.abbba.', 'abb.bba', 'bb...bb'], 2.4, -16.4, 64)
const arrowArt = [
  '....a....',
  '...aab...',
  '..aaabb..',
  '.aaaabbb.',
  'aaaaabbbb',
  '..aaabb..',
  '..aaabb..',
  '..aaabb..',
]
const arrow = sprite(arrowArt, 2.4, 39.2, -20)
const arrowShade = sprite(
  arrowArt.map((row) => row.replace(/[ab]/g, 's')),
  2.4,
  40.4,
  -18.8,
)

const sunStripes = (() => {
  const R = 28
  const cy = 8
  const half = (y: number) => round(Math.sqrt(Math.max(0, R * R - (y - cy) ** 2)))
  return (
    [
      [-20, -9.6],
      [-8.2, -4.6],
      [-3.2, -0.6],
      [0.8, 2.6],
      [3.8, 5.2],
    ] as const
  )
    .map(([y1, y2]) => {
      const a = half(y1)
      const b = half(y2)
      const arc = (x: number, y: number) => 'A' + R + ' ' + R + ' 0 0 0 ' + x + ' ' + y
      return 'M' + (50 - a) + ' ' + y1 + arc(50 - b, y2) + 'H' + (50 + b) + arc(50 + a, y1) + 'Z'
    })
    .join('')
})()
const floor = 'M-7.7 86H11.8A52.5 52.5 0 0 0 88.2 86H107.7A68 68 0 0 1 -7.7 86Z'
const gridFan = Array.from(
  { length: 13 },
  (_, i) => 'M' + (50 + (i - 6) * 3) + ' 80L' + (50 + (i - 6) * 17) + ' 126',
).join('')
const gridRows = Array.from({ length: 9 }, (_, i) => 'M-20 ' + (80 + i * 6) + 'H120').join('')

// ---------- Cyber ----------

const lockTicks = Array.from({ length: 36 }, (_, i) =>
  line([at(i % 3 ? 59 : 56.5, i * 10), at(62.5, i * 10)]),
).join('')

const traceShapes: Point[][] = [
  [
    [50, -2],
    [50, -8],
    [56, -14],
    [56, -18],
  ],
  [
    [50, -2],
    [50, -5],
    [44, -11],
    [39, -11],
  ],
  [
    [50, -2],
    [50, -13],
  ],
  [
    [50, -2],
    [50, -6],
    [54, -10],
    [54, -15],
    [57, -18],
  ],
]
const traceEnds: Point[] = [
  [56, -20.4],
  [36.6, -11],
  [50, -15.4],
  [58.7, -19.7],
]
const traces = [
  [14, 0],
  [42, 2],
  [68, 1],
  [96, 3],
  [160, 0],
  [206, 2],
  [234, 1],
  [262, 3],
  [298, 0],
  [330, 2],
] as const
const tracePath = traces.map(([a, t]) => line(traceShapes[t].map((p) => turn(p, a)))).join('')
const tracePads = traces.map(([a, t]) => ({ at: turn(traceEnds[t], a), ring: t === 0 || t === 3 }))

const glitchBars = [
  [-15, 30, 22, 2.6, 0],
  [-9, 61, 15, 2, 1],
  [95, 40, 21, 2.6, 1],
  [92, 73, 14, 2, 0],
  [30, 105, 24, 2.2, 0],
  [57, -7, 18, 2, 1],
] as const

const zigzag = line(Array.from({ length: 11 }, (_, i) => at(i % 2 ? 61.5 : 55.5, 114 + i * 9)))
const neonStar = poly(
  Array.from({ length: 10 }, (_, i): Point => {
    const [cx, cy] = at(60, 42)
    const r = i % 2 ? 3.3 : 7.6
    const a = (i * 36 * Math.PI) / 180
    return [round(cx + r * Math.sin(a)), round(cy - r * Math.cos(a))]
  }),
)
const neonMounts = [236, 300, 352, 84].map((a) => band(55.2, 60.8, a - 1.4, a + 1.4)).join('')

const scanPanel = 'M-14 36L-6 28H1.5A52.5 52.5 0 0 0 1.5 72H-6L-14 64Z'
const scanLines = (() => {
  let d = ''
  for (let y = 31; y <= 69; y += 3) {
    const left = y < 36 ? -6 - (y - 28) : y > 64 ? -14 + (y - 64) : -14
    const right = 50 - Math.sqrt(52.5 ** 2 - (y - 50) ** 2) - 1.4
    d += 'M' + (left + 1.4) + ' ' + y + 'H' + round(right)
  }
  return d
})()
const scanTicks = [-24, -12, 0, 12, 24].map((a) => line([at(62.5, a), at(65.5, a)])).join('')

const hexCell = (r: number, a: number, size: number) =>
  poly(
    [0, 60, 120, 180, 240, 300].map((v) => {
      const t = (v * Math.PI) / 180
      return turn([50 + size * Math.sin(t), 50 - r - size * Math.cos(t)], a)
    }),
  )
const hexInner = Array.from({ length: 24 }, (_, i) => hexCell(57, i * 15, 5.3))
const hexOuter = Array.from({ length: 24 }, (_, i) => hexCell(65.4, i * 15 + 7.5, 5.3)).join('')

// ---------- Ranks ----------

const studs = [236, 270, 304].map((a) => {
  const [x, y] = at(57.5, a)
  return 'M' + x + ' ' + (y - 3.2) + 'l2.4 3.2l-2.4 3.2l-2.4 -3.2Z'
})
const silverWings =
  sweep(194, 238, 57, 62, 3.4, 0.2) + sweep(198, 262, 60.5, 65, 3, 0.2) + sweep(202, 284, 64, 66, 2.4, 0.2)
const goldLeaves = [208, 230, 252, 274, 296].map((a) =>
  poly([turn([45, -7.8], a), turn([49, -13.6], a), turn([58, -14], a), turn([52, -8.6], a)]),
)
const goldVeins = [208, 230, 252, 274, 296]
  .map((a) => line([turn([46.5, -8.6], a), turn([56, -13.4], a)]))
  .join('')
const goldStar = poly(
  Array.from({ length: 10 }, (_, i): Point => {
    const r = i % 2 ? 3.9 : 9.2
    const a = (i * 36 * Math.PI) / 180
    return [round(50 + r * Math.sin(a)), round(-9 - r * Math.cos(a))]
  }),
)
const shard = (a: number, len: number, w: number) => {
  const base = at(53, a)
  const tip = at(53 + len, a - 9)
  const left = at(53 + len * 0.55, a - 9 - w)
  const right = at(53 + len * 0.5, a - 9 + w * 0.6)
  return { light: poly([base, left, tip]), dark: poly([base, tip, right]) }
}
const diamondShards = [shard(312, 20, 6), shard(326, 26, 5), shard(340, 17, 5)]
const rarity = ['#aeb6c4', '#4ade80', '#4aa8ff', '#b36bff', '#ffa53a']
const legendWings =
  sweep(342, 290, 59, 62, 3.6, 0.3) + sweep(338, 300, 64.5, 69, 2.8, 0.3) + sweep(347, 312, 54, 54, 2.2, 0.3)
const legendRays = [-60, -30, 0, 30, 60]
  .map((a) => {
    const t = (a * Math.PI) / 180
    const tip: Point = [round(50 + 22 * Math.sin(t)), round(-8 - 22 * Math.cos(t))]
    const l: Point = [round(50 + 3 * Math.cos(t)), round(-8 + 3 * Math.sin(t))]
    const r: Point = [round(50 - 3 * Math.cos(t)), round(-8 - 3 * Math.sin(t))]
    return poly([l, tip, r])
  })
  .join('')
const confetti = [
  [10, -4, '#ffd75e', 20],
  [24, -14, '#4ad3ff', -30],
  [39, -19, '#ff5a8a', 45],
  [60, -18, '#7dff8a', -15],
  [75, -13, '#ffd75e', 60],
  [90, -3, '#ff5a8a', -40],
  [102, 10, '#4ad3ff', 25],
  [-2, 10, '#7dff8a', -55],
] as const

// ---------- Mythic ----------

// Invented glyphs: strokes inside a 4.8 x 6.8 box centred on the origin.
const glyphs: Point[][][] = [
  [
    [
      [0, 3.4],
      [0, -3.4],
    ],
    [
      [0, -0.6],
      [2.4, -2.8],
    ],
    [
      [0, 1.8],
      [2.4, -0.4],
    ],
  ],
  [
    [
      [-2.2, 3.4],
      [0, -3.4],
      [2.2, 3.4],
    ],
    [
      [-1.1, 0.6],
      [1.1, 0.6],
    ],
  ],
  [
    [
      [-1.8, -3.4],
      [-1.8, 3.4],
    ],
    [
      [-1.8, -3.4],
      [2, -1.2],
      [-1.8, 1],
    ],
  ],
  [
    [
      [-2.2, -3.4],
      [2.2, 3.4],
    ],
    [
      [2.2, -3.4],
      [-2.2, 3.4],
    ],
  ],
  [
    [
      [0, -3.4],
      [2.2, 0],
      [0, 3.4],
      [-2.2, 0],
      [0, -3.4],
    ],
  ],
  [
    [
      [0, 3.4],
      [0, -0.6],
    ],
    [
      [-2.4, -3.4],
      [0, -0.6],
      [2.4, -3.4],
    ],
  ],
]
const runeGlyphs = Array.from({ length: 12 }, (_, i) =>
  glyphs[i % 6]
    .map((stroke) => line(stroke.map(([x, y]) => turn([50 + x, -11.5 + y], 15 + i * 30))))
    .join(''),
).join('')
const runeNodes = [0, 90, 180, 270]
  .map((a) => poly([at(68.5, a), at(61.5, a + 4), at(54.5, a), at(61.5, a - 4)]))
  .join('')

const scale = (a: number, base: number, h: number, w: number) => {
  const p = (x: number, y: number) => xy(turn([x, y], a))
  const y = 50 - base
  return (
    'M' +
    p(50 - w, y) +
    'Q' +
    p(50 - w, y - h * 0.7) +
    ' ' +
    p(50, y - h) +
    'Q' +
    p(50 + w, y - h * 0.7) +
    ' ' +
    p(50 + w, y) +
    'Z'
  )
}
const scaleGlint = (a: number, base: number, h: number, w: number) => {
  const p = (x: number, y: number) => xy(turn([x, y], a))
  const y = 50 - base
  return 'M' + p(50 - w + 1.8, y - 1.2) + 'Q' + p(50 - w + 1.8, y - h * 0.6) + ' ' + p(50 - 1, y - h + 2.2)
}
const scaleRows = [
  { angles: Array.from({ length: 20 }, (_, i) => 66 + i * 12), base: 57.5, h: 9.5 },
  { angles: Array.from({ length: 19 }, (_, i) => 72 + i * 12), base: 52, h: 8 },
].map(({ angles, base, h }) => ({
  body: angles.map((a) => scale(a, base, h, 5.2)).join(''),
  glints: [0, 1, 2, 3, 4].map((g) =>
    angles
      .filter((_, i) => Math.floor((i * 5) / angles.length) === g)
      .map((a) => scaleGlint(a, base, h, 5.2))
      .join(''),
  ),
}))
const spine = (a: number, h: number, lean: number) => {
  const p = (x: number, y: number) => xy(turn([x, y], a))
  return (
    'M' +
    p(45.5, -1) +
    'Q' +
    p(49 + lean * 0.4, -1 - h * 0.6) +
    ' ' +
    p(50 + lean, -1 - h) +
    'Q' +
    p(51.5, -1 - h * 0.45) +
    ' ' +
    p(54.5, -1) +
    'Z'
  )
}

const horn = 'M3 26C-12 14 -15 -4 -3 -19C-6 -5 6 -1 27 5A52 52 0 0 0 3 26Z'
const hornRidges = 'M-7.5 6Q1 7 9 1M-9.5 -3Q-2 0 4 -3.5M-8 -11Q-3 -9 0 -12'
const collar = [150, 165, 180, 195, 210]
  .map((a, i) => poly([at(53, a - 5), at(i % 2 ? 61 : 64.5, a), at(53, a + 5)]))
  .join('')

const wisps = [
  { r: 58, start: 0, time: 4 },
  { r: 63, start: 130, time: 6 },
  { r: 54.5, start: 250, time: 5 },
]
const motes = [
  [8, 14],
  [96, 30],
  [104, 74],
  [-4, 64],
  [72, 112],
  [30, 108],
] as const

const pageLines = 'M30 99Q39 97 47 101M30 103Q39 101 47 105M30 107Q39 105 47 109'

// ---------- Elemental ----------

const wave = (lobes: number, phase: number) =>
  poly(ring((a) => 58 + 3.2 * Math.sin((a * lobes * Math.PI) / 180 + phase), 0, 358, 2))
const plasmaA = wave(7, 0)
const plasmaB = wave(9, 1.3)

const magmaRocks = (() => {
  const rnd = noise(11)
  let rocks = ''
  let cracks = ''
  let a = 0
  while (a < 360) {
    const span = Math.min(360 - a, 26 + rnd() * 18)
    const a0 = a + 1.4
    const a1 = a + span - 1.4
    const outerPts: Point[] = []
    const steps = Math.max(3, Math.round(span / 7))
    for (let i = 0; i <= steps; i++) outerPts.push(at(62.5 + rnd() * 3.5, a0 + ((a1 - a0) * i) / steps))
    const innerPts = [at(53.2, a1), at(53.2, (a0 + a1) / 2), at(53.2, a0)]
    const sideA = at(58, a0 + (rnd() - 0.5) * 2.4)
    const sideB = at(58, a1 + (rnd() - 0.5) * 2.4)
    rocks += poly([...outerPts, sideB, ...innerPts, sideA])
    if (span > 30) {
      const m = (a0 + a1) / 2 + (rnd() - 0.5) * 8
      cracks += line([at(64, m), at(60, m + 2.5), at(57.5, m - 1.5)])
    }
    a += span
  }
  return { rocks, cracks }
})()

const snowCap = (() => {
  const outer = ring(
    (a) => {
      const t = (a - 292) / 136
      const taper = Math.min(1, t * 6, (1 - t) * 6)
      return 51 + taper * (5.2 + 2.6 * Math.abs(Math.cos(((a - 292) * Math.PI) / 17)))
    },
    292,
    428,
    2,
  )
  const inner = ring(() => 49.5, 292, 428, 4).reverse()
  return poly([...outer, ...inner])
})()
const icicles = (() => {
  const rnd = noise(5)
  let body = ''
  let light = ''
  const tips: Point[] = []
  for (let a = 112; a <= 248; a += 10) {
    const [x, y] = at(56.5, a)
    const long = 5 + rnd() * 9 + (Math.abs(a - 180) < 40 ? 4 : 0)
    body += poly([
      [round(x - 2.3), y],
      [round(x + 2.3), y],
      [round(x + 0.3), round(y + long)],
    ])
    light += poly([
      [round(x - 2.3), y],
      [round(x - 0.5), y],
      [round(x + 0.3), round(y + long)],
    ])
    tips.push([round(x + 0.3), round(y + long)])
  }
  const sorted = [...tips].sort((p, q) => q[1] - p[1])
  return { body, light, drops: [sorted[0], sorted[2]] }
})()

const cycloneArms = [0, 90, 180, 270].map((a) => sweep(a, a + 82, 54, 64.5, 3.6, 0.2)).join('')
const cycloneCores = [0, 90, 180, 270].map((a) => sweep(a + 4, a + 50, 54.3, 59.5, 1, 0.15)).join('')
const cycloneGusts = [40, 160, 280].map((a) => sweep(a, a + 58, 61, 69, 1.7, 0.15)).join('')

const voidFilaments = [0, 60, 120, 180, 240, 300].map((a) => sweep(a, a + 72, 66, 53, 0.15, 1.5)).join('')
const rift = 'M15 3L9 -1L11 -6L4 -9L6 -14L-1 -18'

const gooTop = (() => {
  const outer = ring(
    (a) => {
      const t = (a - 246) / 228
      const taper = Math.min(1, t * 7, (1 - t) * 7)
      return 50.5 + taper * (6.2 + 2.4 * Math.sin(((a - 246) * Math.PI) / 19))
    },
    246,
    474,
    2,
  )
  const inner = ring(() => 49.5, 246, 474, 4).reverse()
  return poly([...outer, ...inner])
})()
const gooPool = (() => {
  const outer = ring(
    (a) => {
      const t = (a - 146) / 68
      const taper = Math.min(1, t * 4, (1 - t) * 4)
      return 50.5 + taper * (5.4 + 1.8 * Math.sin(((a - 146) * Math.PI) / 11))
    },
    146,
    214,
    2,
  )
  const inner = ring(() => 49.5, 146, 214, 4).reverse()
  return poly([...outer, ...inner])
})()
const drip = ([x, y]: Point, len: number) =>
  'M' +
  (x - 2.6) +
  ' ' +
  y +
  'C' +
  round(x - 2.6) +
  ' ' +
  round(y + len * 0.5) +
  ' ' +
  round(x - 1) +
  ' ' +
  round(y + len * 0.55) +
  ' ' +
  round(x - 2.4) +
  ' ' +
  round(y + len) +
  'A2.4 2.4 0 1 0 ' +
  round(x + 2.4) +
  ' ' +
  round(y + len) +
  'C' +
  round(x + 1) +
  ' ' +
  round(y + len * 0.55) +
  ' ' +
  round(x + 2.6) +
  ' ' +
  round(y + len * 0.5) +
  ' ' +
  round(x + 2.6) +
  ' ' +
  y +
  'Z'
const toxicDrips = (
  [
    [292, 9],
    [264, 13],
    [70, 11],
    [96, 15],
  ] as const
).map(([a, len]) => {
  const [x, y] = at(56, a)
  return { d: drip([x, y], len), drop: [x, round(y + len + 6)] as Point }
})

export const gameDesigns: Record<string, (k: Ink) => ReactNode> = {
  // Arcade
  coinrush: (k) => (
    <>
      <g className="af-band">
        <path fill={k.low} d={coinRing.lo} />
        <path fill={k.mid} d={coinRing.mid} />
        <path fill={k.bright} d={coinRing.hi} />
      </g>
      {coins.map((c, i) => (
        <g key={i} className={i === 1 ? 'af-coin' : 'af-coin af-fine'} style={timing(undefined, -i * 0.5)}>
          <path fill="#7c3a00" d={c.a} />
          <path fill={k.mid} d={c.b} />
          <path fill="#c97c0c" d={c.c} />
          <path fill={k.bright} d={c.d} />
        </g>
      ))}
      {coinSparks.map((s, i) => (
        <g key={i} className="af-blink af-fine" style={timing(undefined, -i * 0.7)}>
          <path fill={k.bright} d={s.a} />
          <path fill="#fff" d={s.b} />
        </g>
      ))}
    </>
  ),
  powerup: (k) => (
    <>
      <path className="af-band" d={gauge.join('')} fill="#0b2612" stroke={k.low} strokeWidth="1.2" />
      {gauge.map((d, i) => (
        <path
          key={i}
          className="af-chase"
          d={d}
          fill={i > 12 ? k.bright : k.mid}
          style={timing(undefined, (i - 16) * 0.15)}
        />
      ))}
      <circle cx="50" cy="109" r="10.5" fill="#0b2612" stroke={k.paint} strokeWidth="2.6" />
      <g className="af-throb">
        <path fill={k.bright} d="M52.6 100.6L44.2 110.6H49.4L47.4 117.6L55.8 107.4H50.6Z" />
      </g>
      <Pair>
        <g className="af-rise af-fine">
          <path fill={k.bright} d={powerPlus.a} />
          <path fill="#fff" d={powerPlus.b} />
        </g>
      </Pair>
    </>
  ),
  buttonmash: (k) => (
    <>
      <path
        className="af-band"
        d={band(55, 69, 100, 260)}
        fill={k.paint}
        stroke={k.low}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        className="af-fine"
        d={arc(67, 104, 256)}
        fill="none"
        stroke={k.bright}
        strokeWidth="1"
        opacity=".5"
      />
      {buttons.map(([a, top, base], i) => {
        const [x, y] = at(62, a)
        return (
          <g key={a}>
            <ellipse cx={x} cy={y + 1.4} rx="5.6" ry="5.1" fill={base} />
            <g className="af-press" style={timing(undefined, -i * 0.6)}>
              <circle cx={x} cy={y} r="4.7" fill={top} />
              <ellipse
                className="af-fine"
                cx={x - 1.5}
                cy={y - 1.7}
                rx="1.8"
                ry="1.1"
                fill="#fff"
                opacity=".75"
              />
            </g>
          </g>
        )
      })}
      <ellipse cx="-2" cy="85.5" rx="7" ry="3.4" fill="#1a1433" stroke={k.low} strokeWidth="1" />
      <g className="af-stick">
        <rect x="-3.2" y="72" width="2.4" height="13.5" rx="1.2" fill="#d5d3e6" />
        <circle cx="-2" cy="70" r="5.4" fill="#ff3d5a" />
        <circle className="af-fine" cx="-3.7" cy="68.2" r="1.7" fill="#fff" opacity=".8" />
      </g>
      <circle className="af-blink" cx={at(62, 222)[0]} cy={at(62, 222)[1]} r="1.6" fill={k.bright} />
      <circle
        className="af-blink"
        style={timing(undefined, -0.6)}
        cx={at(62, 105)[0]}
        cy={at(62, 105)[1]}
        r="1.6"
        fill={k.bright}
      />
    </>
  ),
  pixelblaze: (k) => (
    <>
      {blaze.map(({ side, bed }, i) => (
        <g key={i} className={i ? 'af-flick-b' : 'af-flick-a'}>
          <Pair>
            <path fill="#d4230f" d={side.r} />
            <path fill={k.mid} d={side.o} />
            <path fill={k.bright} d={side.y} />
          </Pair>
          <path fill="#d4230f" d={bed.r} />
          <path fill={k.mid} d={bed.o} />
          <path fill={k.bright} d={bed.y} />
        </g>
      ))}
      <Pair>
        <rect className="af-ember af-fine" x="-9" y="15" width="2.6" height="2.6" fill={k.bright} />
        <rect
          className="af-ember af-fine"
          style={timing(undefined, -1)}
          x="-15"
          y="40"
          width="2"
          height="2"
          fill={k.mid}
        />
      </Pair>
    </>
  ),
  levelup: (k) => (
    <>
      <Pair>
        {[0, 1, 2].map((i) => (
          <g key={i} className={i ? 'af-climb af-fine' : 'af-climb'} style={timing(undefined, -i * 0.8)}>
            <path fill={k.mid} d={chevron.b} />
            <path fill={k.bright} d={chevron.a} />
          </g>
        ))}
      </Pair>
      <g className="af-bob">
        <path fill={k.low} d={arrowShade.s} />
        <path fill={k.mid} d={arrow.b} />
        <path fill={k.bright} d={arrow.a} />
      </g>
      <rect x="25" y="103" width="50" height="8" fill="#081a33" stroke={k.bright} strokeWidth="1.3" />
      <rect className="af-fill" x="27" y="105" width="46" height="4" fill={k.mid} />
      <path className="af-fine" d="M34.5 105v4M42 105v4M49.5 105v4M57 105v4M64.5 105v4" stroke="#081a33" />
    </>
  ),
  retrosun: (k) => (
    <>
      <defs>
        <clipPath id={k.uid + 'sky'}>
          <path clipRule="evenodd" d={'M-30 -30H130V130H-30Z' + circle(52.5)} />
        </clipPath>
        <clipPath id={k.uid + 'floor'}>
          <path d={floor} />
        </clipPath>
        <linearGradient id={k.uid + 'sun'} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={k.bright} />
          <stop offset=".55" stopColor="#ff8a5c" />
          <stop offset="1" stopColor={k.mid} />
        </linearGradient>
      </defs>
      <g clipPath={url(k, 'sky')}>
        <g opacity=".22">
          <path className="af-glow" d={circle(33, 50, 8)} fill={k.mid} />
        </g>
        <path d={sunStripes} fill={url(k, 'sun')} />
        <Pair>
          <path
            d="M-16 86L-9 73L-5 78L1 64L8 75L14 86Z"
            fill="#2a0b4d"
            stroke={k.mid}
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </Pair>
      </g>
      <path d={floor} fill="#1b0636" />
      <g clipPath={url(k, 'floor')} fill="none" stroke={k.mid} strokeWidth=".9">
        <path d={gridFan} />
        <path className="af-scroll" d={gridRows} />
      </g>
      <path d="M-7.7 86H11.8M88.2 86H107.7" stroke={k.bright} strokeWidth="1.6" strokeLinecap="round" />
      <g className="af-fine" fill="#fff">
        <circle className="af-blink" cx="-6" cy="22" r="1" />
        <circle className="af-blink" style={timing(undefined, -0.5)} cx="104" cy="30" r="1.2" />
        <circle className="af-blink" style={timing(undefined, -0.9)} cx="12" cy="-10" r=".9" />
      </g>
    </>
  ),

  // Cyber
  targetlock: (k) => (
    <>
      <g className="af-spin af-fine" style={timing(8)} fill="none" stroke={k.mid}>
        <circle cx="50" cy="50" r="60.5" strokeWidth=".8" />
        <path d={lockTicks} strokeWidth="1.3" />
      </g>
      <path
        className="af-spin af-ccw"
        style={timing(5)}
        d={arc(55.5, 20, 66) + arc(55.5, 140, 186) + arc(55.5, 260, 306)}
        fill="none"
        stroke={k.bright}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <g className="af-lock">
        <Repeat n={4}>
          <path d="M84.5 3.5H96.5V15.5" fill="none" stroke={k.low} strokeWidth="5.4" />
          <path d="M84.5 3.5H96.5V15.5" fill="none" stroke={k.mid} strokeWidth="2.8" />
          <path d="M50 -9.5L45.5 -16.5H54.5Z" fill={k.bright} />
        </Repeat>
      </g>
      <circle className="af-blink" cx="106" cy="-4" r="2.2" fill={k.mid} />
    </>
  ),
  circuit: (k) => (
    <>
      <circle
        className="af-spin af-fine"
        style={timing(8)}
        cx="50"
        cy="50"
        r="54.6"
        fill="none"
        stroke={k.mid}
        strokeWidth=".9"
        strokeDasharray="7 2.5 1.5 2.5"
      />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={tracePath} stroke="#052016" strokeWidth="3.6" />
        <path d={tracePath} stroke={k.mid} strokeWidth="1.7" />
      </g>
      <g transform="rotate(128 50 50)">
        <path
          d="M45 -19v-3M48.5 -19v-3M52 -19v-3M55.5 -19v-3M45 -9v2.4M48.5 -9v2.4M52 -9v2.4M55.5 -9v2.4"
          stroke={k.bright}
          strokeWidth="1.1"
        />
        <rect
          x="43"
          y="-19"
          width="14"
          height="10"
          rx="1.2"
          fill="#0a2a1d"
          stroke={k.mid}
          strokeWidth="1.2"
        />
        <circle cx="46" cy="-16" r="1" fill={k.bright} />
      </g>
      {tracePads.map(({ at: [x, y], ring }, i) => (
        <circle
          key={i}
          className="af-chase"
          style={timing(undefined, -i * 0.24)}
          cx={x}
          cy={y}
          r={ring ? 2.3 : 2}
          fill={ring ? '#06281a' : k.bright}
          stroke={ring ? k.bright : 'none'}
          strokeWidth="1.2"
        />
      ))}
      {[42, 206, 330].map((a, i) => (
        <g key={a} transform={'rotate(' + a + ' 50 50)'}>
          <rect
            className="af-out af-fine"
            style={timing(undefined, -i * 0.7)}
            x="48.9"
            y="-4"
            width="2.2"
            height="2.2"
            fill="#fff"
          />
        </g>
      ))}
    </>
  ),
  glitch: (k) => (
    <>
      <g className="af-jitter" fill="none" strokeWidth="3">
        <path d={arc(56, -70, 60)} transform="translate(-2 0)" stroke={k.bright} opacity=".7" />
        <path d={arc(56, 115, 250)} transform="translate(2 0)" stroke={k.mid} opacity=".7" />
        <path d={arc(56, -70, 60)} stroke={k.mid} />
        <path d={arc(56, 115, 250)} stroke={k.bright} />
        <path d={arc(63, 72, 98)} stroke={k.mid} strokeWidth="2.2" />
        <path d={arc(62.5, 262, 284)} stroke={k.bright} strokeWidth="2.2" />
        <path className="af-fine" d={arc(65, 298, 312) + arc(64, 160, 172)} stroke="#fff" strokeWidth="1.5" />
      </g>
      {glitchBars.map(([x, y, w, h, c], i) => (
        <rect
          key={i}
          className="af-ghost af-glitchbar"
          style={timing(undefined, -i * 0.55)}
          x={x}
          y={y}
          width={w}
          height={h}
          fill={c ? k.bright : k.mid}
        />
      ))}
      <g className="af-fine">
        <rect className="af-blink" x="2" y="12" width="2.4" height="2.4" fill={k.mid} />
        <rect
          className="af-blink"
          style={timing(undefined, -0.4)}
          x="101"
          y="58"
          width="2.4"
          height="2.4"
          fill={k.bright}
        />
        <rect
          className="af-blink"
          style={timing(undefined, -0.8)}
          x="84"
          y="104"
          width="2.4"
          height="2.4"
          fill="#fff"
        />
      </g>
    </>
  ),
  neontube: (k) => (
    <>
      <path className="af-fine" d={neonMounts} fill="#2a1030" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g stroke={k.mid}>
          <path d={arc(58, 205, 382) + arc(58, 62, 108)} strokeWidth="7" opacity=".22" />
          <path d={arc(58, 205, 382) + arc(58, 62, 108)} strokeWidth="3.2" />
        </g>
        <path d={arc(58, 205, 382) + arc(58, 62, 108)} stroke="#fff" strokeWidth="1.1" opacity=".85" />
        <g className="af-flicker" style={timing(undefined, -1.6)}>
          <path d={zigzag} stroke="#46f0ff" strokeWidth="6.5" opacity=".22" />
          <path d={zigzag} stroke="#46f0ff" strokeWidth="3" />
          <path d={zigzag} stroke="#fff" strokeWidth="1" opacity=".85" />
        </g>
        <g className="af-flicker">
          <path d={neonStar} stroke={k.bright} strokeWidth="6" opacity=".25" />
          <path d={neonStar} stroke={k.mid} strokeWidth="2.6" />
          <path d={neonStar} stroke="#fff" strokeWidth=".9" />
        </g>
      </g>
    </>
  ),
  scanline: (k) => (
    <>
      <defs>
        <clipPath id={k.uid + 'scan'}>
          <path clipRule="evenodd" d={circle(68) + circle(52.5)} />
        </clipPath>
      </defs>
      <Pair>
        <path d={scanPanel} fill="#071a30" stroke={k.mid} strokeWidth="1.2" strokeLinejoin="round" />
        <path className="af-fine" d={scanLines} stroke={k.mid} strokeWidth=".8" opacity=".55" />
        <rect className="af-blink" x="-11" y="66" width="3" height="2" fill={k.bright} />
      </Pair>
      <g fill="none" stroke={k.mid} strokeWidth="1.4">
        <path d={arc(60, 334, 386) + arc(60, 154, 206)} />
        <path className="af-fine" d={scanTicks} strokeWidth="1" />
      </g>
      <path d="M50 116L46.5 121H53.5ZM50 -16L46.5 -21H53.5Z" fill={k.bright} />
      <g className="af-fine" fill={k.mid}>
        <rect x="6" y="-5" width="10" height="1.5" />
        <rect className="af-blink" x="6" y="-1.8" width="6" height="1.5" />
        <rect x="84" y="-5" width="10" height="1.5" />
      </g>
      <g clipPath={url(k, 'scan')}>
        <g className="af-sweep">
          <rect x="-20" y="-31" width="140" height="7" fill={k.mid} opacity=".3" />
          <rect x="-20" y="-24.5" width="140" height="2.4" fill={k.bright} />
        </g>
      </g>
    </>
  ),
  hexshield: (k) => (
    <>
      <path className="af-fine" d={hexOuter} fill="#0a2238" stroke={k.mid} strokeWidth="1" opacity=".8" />
      <path className="af-band" d={hexInner.join('')} fill="#0b2a44" stroke={k.mid} strokeWidth="1.1" />
      {hexInner.map((d, i) => (
        <path key={i} className="af-chase" style={timing(undefined, -i * 0.1)} d={d} fill={k.bright} />
      ))}
    </>
  ),

  // Ranks
  bronze: (k) => (
    <>
      <path d={arc(57.5, 205, 515)} fill="none" stroke={k.low} strokeWidth="1.6" />
      <Pair>
        {studs.map((d, i) => (
          <path key={i} d={d} fill={k.mid} stroke={k.low} strokeWidth=".8" />
        ))}
      </Pair>
      <g className="af-shimmer">
        <path
          fill={k.paint}
          stroke={k.low}
          strokeWidth="1.6"
          d="M37 94H63V105Q63 113 50 119Q37 113 37 105Z"
        />
        <path fill={k.low} d="M42 111L50 103.5L58 111V115.5L50 108L42 115.5Z" />
        <path fill={k.bright} d="M42 109L50 101.5L58 109V113.5L50 106L42 113.5Z" />
      </g>
      <Spark x={59} y={97} r={6} />
    </>
  ),
  silver: (k) => (
    <>
      <Pair>
        <g className="af-flutter" style={{ transformOrigin: '50px 104px' }}>
          <path d={silverWings} fill={k.paint} stroke={k.low} strokeWidth=".9" strokeLinejoin="round" />
        </g>
      </Pair>
      <path fill={k.paint} stroke={k.low} strokeWidth="1.6" d="M50 90L62.1 97V111L50 118L37.9 111V97Z" />
      <path
        fill="none"
        stroke={k.bright}
        strokeWidth=".9"
        d="M50 92.6L59.8 98.3V109.7L50 115.4L40.2 109.7V98.3Z"
      />
      <path className="af-chase" fill={k.low} d="M44.5 110L50 105L55.5 110V114L50 109L44.5 114Z" />
      <path
        className="af-chase"
        style={timing(undefined, -1.8)}
        fill={k.low}
        d="M44.5 102.5L50 97.5L55.5 102.5V106.5L50 101.5L44.5 106.5Z"
      />
      <Spark x={50} y={-5} r={8} color={k.bright} />
      <Spark x={8} y={82} r={5} late />
    </>
  ),
  gold: (k) => (
    <>
      <path d={arc(57, 204, 300) + arc(57, 60, 156)} fill="none" stroke={k.mid} strokeWidth="1.4" />
      <Pair>
        <path className="af-fine" d={goldVeins} fill="none" stroke={k.bright} strokeWidth=".8" />
        {goldLeaves.map((d, i) => (
          <path
            key={i}
            className="af-chase"
            style={timing(undefined, -(4 - i) * 0.3)}
            d={d}
            fill={i % 2 ? k.mid : k.bright}
            stroke={k.low}
            strokeWidth=".7"
          />
        ))}
      </Pair>
      <path
        fill={k.mid}
        stroke={k.low}
        strokeWidth=".8"
        d="M20 99Q35 95 50 99Q65 95 80 99L79 106Q65 102 50 106Q35 102 21 106ZM20 99L9 98L14 102.5L9 107L21 106ZM80 99L91 98L86 102.5L91 107L79 106Z"
      />
      <path fill={k.paint} stroke={k.low} strokeWidth="1.6" d="M36 92H64V104Q64 114 50 121Q36 114 36 104Z" />
      <path
        fill={k.low}
        d="M44 102L50 97L56 102V105L50 100L44 105ZM44 108L50 103L56 108V111L50 106L44 111Z"
      />
      <path fill={k.bright} d="M44 114L50 109L56 114V116L50 117.5L44 116Z" />
      <g className="af-throb">
        <path d={goldStar} fill={k.paint} stroke={k.low} strokeWidth="1" strokeLinejoin="round" />
      </g>
      <Spark x={60} y={-15} r={7} />
    </>
  ),
  diamond: (k) => (
    <>
      <Pair>
        {diamondShards.map((s, i) => (
          <g key={i} className={i === 1 ? 'af-shimmer' : 'af-shimmer af-fine'}>
            <path d={s.light} fill={k.bright} />
            <path d={s.dark} fill={k.mid} stroke={k.low} strokeWidth=".6" />
          </g>
        ))}
      </Pair>
      <g className="af-bob">
        <path
          d="M36 -10L44 -17H56L64 -10L50 6Z"
          fill={k.low}
          stroke={k.low}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M36 -10L44 -17L47 -10Z" fill={k.bright} />
        <path d="M44 -17H56L53 -10H47Z" fill="#fff" />
        <path d="M56 -17L64 -10H53Z" fill={k.mid} />
        <path d="M36 -10H47L50 6Z" fill={k.mid} />
        <path d="M47 -10H53L50 6Z" fill={k.bright} />
        <path d="M53 -10H64L50 6Z" fill={k.low} />
      </g>
      <path d="M50 101L56 108L50 117L44 108Z" fill={k.mid} stroke={k.low} strokeWidth="1" />
      <path d="M50 101L56 108H44Z" fill={k.bright} />
      <Spark x={41} y={-16} r={8} color="#fff" />
      <Spark x={50} y={108} r={5} late />
    </>
  ),
  champion: (k) => (
    <>
      <Pair>
        <g className="af-flutter" style={{ transformOrigin: '38px 106px' }}>
          <path
            d="M38 103Q20 104 6 84L-4 86L1 91L-3 97Q18 114 38 110Z"
            fill={k.paint}
            stroke={k.low}
            strokeWidth=".9"
            strokeLinejoin="round"
          />
          <path className="af-fine" d="M36 106Q20 106 4 89" fill="none" stroke={k.bright} strokeWidth=".8" />
        </g>
      </Pair>
      <Pair>
        <path d="M37.5 99.5Q30 99 30 104Q30 109 39 107.5" fill="none" stroke="#b87a0a" strokeWidth="2.6" />
      </Pair>
      <path d="M37 96H63Q63 110 50 111Q37 110 37 96Z" fill="#ffcf3d" stroke="#b87a0a" strokeWidth="1" />
      <path d="M40 98H46Q45 106 50 109Q41 108 40 98Z" fill="#fff3b0" />
      <path d="M47.5 111H52.5L53.5 116H46.5Z" fill="#e0a426" />
      <rect x="41" y="116" width="18" height="4.5" rx="1" fill="#b87a0a" />
      <path
        d="M50 99.5L51.2 102.2L54 102.4L51.8 104.2L52.6 107L50 105.4L47.4 107L48.2 104.2L46 102.4L48.8 102.2Z"
        fill={k.mid}
      />
      {confetti.map(([x, y, c, a], i) => (
        <g key={i} transform={'rotate(' + a + ' ' + x + ' ' + y + ')'}>
          <rect
            className="af-confetti af-fine"
            style={timing(undefined, -i * 0.4)}
            x={x - 1.3}
            y={y - 2.1}
            width="2.6"
            height="4.2"
            fill={c}
          />
        </g>
      ))}
      <Spark x={50} y={-8} r={9} color="#ffe58a" />
    </>
  ),
  legendary: (k) => (
    <>
      <g opacity=".3">
        <circle className="af-glow" cx="50" cy="50" r="58" fill="none" stroke={k.mid} strokeWidth="9" />
      </g>
      <g className="af-spin" style={timing(8)} fill="none" strokeWidth="3.4" strokeLinecap="round">
        {rarity.map((c, i) => (
          <path key={c} d={arc(58, i * 72 + 5, i * 72 + 67)} stroke={c} />
        ))}
      </g>
      <g className="af-glow af-fine" style={timing(undefined, -0.9)}>
        <path d={legendRays} fill={k.bright} opacity=".6" />
      </g>
      <Pair>
        <path d={legendWings} fill={k.paint} stroke={k.low} strokeWidth=".9" strokeLinejoin="round" />
      </Pair>
      <g className="af-bob">
        <path
          d="M50 -21L58.5 -8L50 5L41.5 -8Z"
          fill={k.paint}
          stroke={k.low}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="M50 -16L54.5 -8L50 -1L45.5 -8Z" fill={k.low} />
        <path d="M50 -16L54.5 -8H45.5Z" fill="#fff" opacity=".85" />
      </g>
      <path d="M50 104L54 110L50 117L46 110Z" fill={k.mid} stroke={k.low} strokeWidth=".9" />
      <Spark x={64} y={-14} r={8} color="#fff" />
      <Spark x={22} y={104} r={6} late />
    </>
  ),

  // Mythic
  runes: (k) => (
    <>
      <g opacity=".2">
        <circle className="af-glow" cx="50" cy="50" r="61.5" fill="none" stroke={k.mid} strokeWidth="11" />
      </g>
      <g className="af-spin" style={timing(8)}>
        <g fill="none" stroke={k.mid} strokeWidth="1.3">
          <circle cx="50" cy="50" r="55.6" />
          <circle cx="50" cy="50" r="67.4" />
        </g>
        <path
          className="af-fine"
          d={runeGlyphs}
          fill="none"
          stroke={k.bright}
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d={runeNodes} fill={k.bright} stroke={k.low} strokeWidth=".7" />
      </g>
      <circle
        className="af-spin af-ccw af-fine"
        style={timing(6)}
        cx="50"
        cy="50"
        r="53.4"
        fill="none"
        stroke={k.bright}
        strokeWidth="1.1"
        strokeDasharray="1 3.2"
      />
    </>
  ),
  dragonscale: (k) => (
    <>
      <Pair>
        <path d={spine(-34, 9, -2)} fill={k.mid} stroke="#05301b" strokeWidth=".9" />
        <path d={spine(-17, 12.5, -2.5)} fill={k.paint} stroke="#05301b" strokeWidth=".9" />
      </Pair>
      <path d={spine(0, 15, 0)} fill={k.paint} stroke="#05301b" strokeWidth=".9" />
      {scaleRows.map((row, r) => (
        <g key={r}>
          <path
            className="af-band"
            d={row.body}
            fill={r ? k.paint : k.mid}
            stroke="#05301b"
            strokeWidth=".9"
          />
          {row.glints.map((d, i) => (
            <path
              key={i}
              className="af-chase af-fine"
              style={timing(3, -(4 - i) * 0.6 - r * 0.3)}
              d={d}
              fill="none"
              stroke={k.bright}
              strokeWidth="1.1"
              strokeLinecap="round"
            />
          ))}
        </g>
      ))}
      <Spark x={86} y={0} r={6} late />
    </>
  ),
  crossblades: (k) => (
    <>
      <defs>
        <clipPath id={k.uid + 'blade'}>
          <path d="M50 -28L53.6 -20V-1.5H46.4V-20Z" />
        </clipPath>
      </defs>
      <Pair>
        <g transform="rotate(45 50 50)">
          <path d="M50 -28L46.4 -20V-1.5H50Z" fill={k.bright} />
          <path d="M50 -28L53.6 -20V-1.5H50Z" fill={k.mid} />
          <path d="M50 -28L53.6 -20V-1.5H46.4V-20Z" fill="none" stroke={k.low} strokeWidth=".8" />
          <path className="af-fine" d="M50 -19V-2" stroke={k.low} strokeWidth=".9" opacity=".6" />
          <g clipPath={url(k, 'blade')}>
            <rect className="af-ghost af-sheen" x="45" y="-3.5" width="10" height="2.2" fill="#fff" />
          </g>
          <path d="M46.4 101.5H53.6V105H46.4Z" fill={k.mid} stroke={k.low} strokeWidth=".7" />
          <path
            d="M37 105H63V109H37ZM37 107m-2.4 0a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0 -4.8 0M63 107m-2.4 0a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0 -4.8 0"
            fill="#e0a42a"
            stroke="#7a4a08"
            strokeWidth=".8"
          />
          <rect x="47.5" y="109" width="5" height="11" fill="#4a2a14" />
          <path
            className="af-fine"
            d="M47.5 111.5L52.5 113M47.5 115L52.5 116.5M47.5 118.5L52.5 120"
            stroke="#8a5a2a"
            strokeWidth=".9"
          />
          <circle cx="50" cy="122.5" r="3.6" fill="#e0a42a" stroke="#7a4a08" strokeWidth=".8" />
          <circle className="af-glow" cx="50" cy="122.5" r="1.7" fill="#ff3d5a" />
        </g>
      </Pair>
      <Spark x={104} y={-4} r={8} color="#fff" />
      <Spark x={-4} y={-4} r={6} late />
    </>
  ),
  fiendhorns: (k) => (
    <>
      <defs>
        <linearGradient id={k.uid + 'horn'} gradientUnits="userSpaceOnUse" x1="14" y1="16" x2="-4" y2="-18">
          <stop offset="0" stopColor={k.low} />
          <stop offset=".45" stopColor={k.mid} />
          <stop offset="1" stopColor={k.bright} />
        </linearGradient>
      </defs>
      <Pair>
        <path d={horn} fill={url(k, 'horn')} stroke="#1e0409" strokeWidth="1.1" strokeLinejoin="round" />
        <path className="af-fine" d={hornRidges} fill="none" stroke="#1e0409" strokeWidth="1" opacity=".7" />
        <path className="af-glow" d="M-4 14Q0 8 -1 2L3 -2" fill="none" stroke={k.bright} strokeWidth="1" />
        <path className="af-ember af-fine" fill={k.bright} d="M-3 -21L-1.6 -18.6L-3 -16.2L-4.4 -18.6Z" />
        <path
          className="af-ember af-fine"
          style={timing(undefined, -1)}
          fill={k.mid}
          d="M2 -14L3.2 -12L2 -10L0.8 -12Z"
        />
      </Pair>
      <path d={collar} fill={k.paint} stroke="#1e0409" strokeWidth=".9" strokeLinejoin="round" />
      <g className="af-glow" style={timing(undefined, -0.8)}>
        <circle cx="50" cy="108" r="2.2" fill={k.bright} />
      </g>
    </>
  ),
  wisps: (k) => (
    <>
      <circle
        className="af-fine"
        cx="50"
        cy="50"
        r="58"
        fill="none"
        stroke={k.mid}
        strokeWidth=".9"
        strokeDasharray=".6 4"
        opacity=".6"
      />
      {wisps.map(({ r, start, time }, i) => (
        <g key={i} className={i === 1 ? 'af-spin af-fine' : 'af-spin'} style={timing(time)}>
          <g transform={'rotate(' + start + ' 50 50)'}>
            <path d={sweep(-58, 0, r, r, 0.1, 3.4)} fill={k.mid} opacity=".7" />
            <path d={sweep(-34, 0, r, r, 0.1, 1.5)} fill={k.bright} />
            <circle cx="50" cy={50 - r} r="6.6" fill={k.mid} opacity=".35" />
            <circle cx="50" cy={50 - r} r="3.6" fill={k.bright} />
          </g>
        </g>
      ))}
      <g className="af-fine" fill={k.bright}>
        {motes.map(([x, y], i) => (
          <circle key={i} className="af-blink" style={timing(undefined, -i * 0.45)} cx={x} cy={y} r="1.1" />
        ))}
      </g>
    </>
  ),
  spellbook: (k) => (
    <>
      <Pair>
        <path
          className="af-shimmer"
          d="M26 97Q4 88 3 62"
          fill="none"
          stroke={k.bright}
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeDasharray="5 3 1 3"
        />
        {[
          [16, 102],
          [9, 95],
          [21, 108],
        ].map(([x, y], i) => (
          <path
            key={i}
            className={i ? 'af-float af-fine' : 'af-float'}
            style={timing(undefined, -i * 0.9)}
            d={'M' + x + ' ' + (y - 2.6) + 'l1.9 2.6l-1.9 2.6l-1.9 -2.6Z'}
            fill={k.bright}
          />
        ))}
      </Pair>
      <g opacity=".35">
        <ellipse className="af-glow" cx="50" cy="97" rx="21" ry="6" fill={k.bright} />
      </g>
      <path d="M50 100Q38 94 23 97L21 113Q36 110 50 117Q64 110 79 113L77 97Q62 94 50 100Z" fill={k.low} />
      <path d="M50 99Q39 93 26 95.5L25 110Q37 107 50 113Q63 107 75 110L74 95.5Q61 93 50 99Z" fill="#e8cf9a" />
      <path
        d="M50 98Q39 92 27 94L26.5 108Q38 105.5 50 111.5Q62 105.5 73.5 108L73 94Q61 92 50 98Z"
        fill="#fff1d0"
      />
      <path className="af-fine" d={pageLines} fill="none" stroke="#c9a970" strokeWidth=".7" />
      <g className="af-fine" transform="translate(100 0) scale(-1 1)">
        <path d={pageLines} fill="none" stroke="#c9a970" strokeWidth=".7" />
      </g>
      <path d="M50 98V111.5" stroke={k.mid} strokeWidth="1" />
      <path d="M53 111L53 121L55 119L57 121V110.4Z" fill="#d2304a" />
      <g className="af-bob">
        <circle cx="50" cy="-10" r="6" fill="none" stroke={k.bright} strokeWidth="1.2" />
        <path d="M50 -15L53 -10L50 -5L47 -10Z" fill={k.bright} />
      </g>
      <Spark x={18} y={-2} r={6} late color={k.bright} />
    </>
  ),

  // Elemental
  plasma: (k) => (
    <>
      <g className="af-spin" style={timing(7)} fill="none" strokeLinejoin="round">
        <path className="af-fine" d={plasmaA} stroke={k.mid} strokeWidth="6.5" opacity=".2" />
        <path d={plasmaA} stroke={k.mid} strokeWidth="2.2" />
        <path className="af-fine" d={plasmaA} stroke="#fff" strokeWidth=".8" opacity=".8" />
      </g>
      <path
        className="af-spin af-ccw"
        style={timing(5)}
        d={plasmaB}
        fill="none"
        stroke={k.bright}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {[45, 135, 225, 315].map((a, i) => {
        const [x, y] = at(58, a)
        return (
          <g key={a} className="af-throb af-fine" style={timing(undefined, -i * 0.35)}>
            <circle cx={x} cy={y} r="5" fill={k.mid} opacity=".35" />
            <circle cx={x} cy={y} r="2.4" fill="#fff" />
          </g>
        )
      })}
    </>
  ),
  magma: (k) => (
    <>
      <defs>
        <radialGradient id={k.uid + 'lava'} gradientUnits="userSpaceOnUse" cx="50" cy="50" r="66">
          <stop offset=".78" stopColor="#fff3a0" />
          <stop offset=".86" stopColor={k.bright} />
          <stop offset=".93" stopColor={k.mid} />
          <stop offset="1" stopColor="#b01a06" />
        </radialGradient>
      </defs>
      <g opacity=".22">
        <circle className="af-glow" cx="50" cy="50" r="62" fill="none" stroke={k.mid} strokeWidth="9" />
      </g>
      <path
        className="af-glow"
        style={timing(undefined, -0.9)}
        fillRule="evenodd"
        d={circle(65) + circle(52)}
        fill={url(k, 'lava')}
      />
      <path className="af-band" d={magmaRocks.rocks} fill="#2a1310" stroke="#120604" strokeWidth=".6" />
      <path
        className="af-glow af-fine"
        d={magmaRocks.cracks}
        fill="none"
        stroke={k.bright}
        strokeWidth=".9"
      />
      {[168, 194].map((a, i) => {
        const [x, y] = at(64, a)
        return (
          <path
            key={a}
            className={i ? 'af-drip af-fine' : 'af-drip'}
            style={timing(undefined, -i * 1.5)}
            d={
              'M' +
              x +
              ' ' +
              (y - 2) +
              'Q' +
              (x + 2.6) +
              ' ' +
              (y + 2) +
              ' ' +
              x +
              ' ' +
              (y + 4.2) +
              'Q' +
              (x - 2.6) +
              ' ' +
              (y + 2) +
              ' ' +
              x +
              ' ' +
              (y - 2) +
              'Z'
            }
            fill={k.mid}
          />
        )
      })}
      <Pair>
        <rect className="af-ember af-fine" x="2" y="0" width="2.2" height="2.2" fill={k.bright} />
      </Pair>
    </>
  ),
  glacier: (k) => (
    <>
      <path d={band(51, 57.5, 100, 260)} fill="#bfe9ff" stroke="#7fc3ef" strokeWidth=".8" opacity=".9" />
      <path d={icicles.body} fill="#a8e4ff" stroke={k.low} strokeWidth=".6" strokeLinejoin="round" />
      <path d={icicles.light} fill="#fff" opacity=".85" />
      <path d={snowCap} fill="#9fcbe8" transform="translate(0 1.6)" />
      <path d={snowCap} fill="#f4fdff" stroke="#cfeaff" strokeWidth=".6" />
      {icicles.drops.map(([x, y], i) => (
        <path
          key={i}
          className={i ? 'af-drip af-fine' : 'af-drip'}
          style={timing(undefined, -i * 1.4)}
          d={'M' + x + ' ' + (y + 0.6) + 'q1.6 2.4 0 3.6q-1.6 -1.2 0 -3.6Z'}
          fill={k.mid}
        />
      ))}
      <Spark x={30} y={-3} r={6} color="#fff" />
      <Spark x={78} y={4} r={5} late color="#fff" />
    </>
  ),
  cyclone: (k) => (
    <>
      <g opacity=".18">
        <circle cx="50" cy="50" r="57" fill="none" stroke={k.mid} strokeWidth="8" />
      </g>
      <g className="af-spin af-ccw" style={timing(3)}>
        <path d={cycloneArms} fill={k.mid} opacity=".9" />
        <path className="af-fine" d={cycloneCores} fill="#fff" />
      </g>
      <path className="af-spin af-ccw" style={timing(5)} d={cycloneGusts} fill={k.bright} opacity=".85" />
      <g className="af-spin af-ccw af-fine" style={timing(4)}>
        <ellipse
          cx={at(66, 70)[0]}
          cy={at(66, 70)[1]}
          rx="2.6"
          ry="1.3"
          fill="#9fe8a8"
          transform={'rotate(30 ' + xy(at(66, 70)) + ')'}
        />
        <ellipse cx={at(63, 200)[0]} cy={at(63, 200)[1]} rx="2.2" ry="1.1" fill="#e8f6ff" />
        <rect x={at(68, 318)[0]} y={at(68, 318)[1]} width="2" height="2" fill="#b9c7d4" />
      </g>
    </>
  ),
  voidrift: (k) => (
    <>
      <defs>
        <radialGradient id={k.uid + 'void'} gradientUnits="userSpaceOnUse" cx="50" cy="50" r="67">
          <stop offset=".77" stopColor={k.mid} />
          <stop offset=".86" stopColor="#2a0b5c" />
          <stop offset=".96" stopColor="#0c0420" />
          <stop offset="1" stopColor="#0c0420" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path className="af-band" fillRule="evenodd" d={circle(67) + circle(52)} fill={url(k, 'void')} />
      <path className="af-spin" style={timing(6)} d={voidFilaments} fill={k.bright} opacity=".8" />
      <circle className="af-glow" cx="50" cy="50" r="53.2" fill="none" stroke={k.bright} strokeWidth="1.2" />
      {[0, 180].map((a, i) => (
        <g key={a} transform={'rotate(' + a + ' 50 50)'}>
          <g className="af-glow" style={timing(undefined, -i * 0.9)} fill="none" strokeLinejoin="round">
            <path d={rift} stroke={k.mid} strokeWidth="4.2" opacity=".45" />
            <path d={rift} stroke={k.bright} strokeWidth="1.4" />
          </g>
        </g>
      ))}
      {[20, 80, 140, 200, 260, 320].map((a, i) => (
        <g key={a} transform={'rotate(' + a + ' 50 50)'}>
          <circle
            className="af-pull af-fine"
            style={timing(undefined, -i * 0.37)}
            cx="50"
            cy="-17"
            r="1.4"
            fill={k.bright}
          />
        </g>
      ))}
    </>
  ),
  toxic: (k) => (
    <>
      {toxicDrips.map(({ d }, i) => (
        <path
          key={i}
          className="af-stretch"
          style={timing(undefined, -i * 0.7)}
          d={d}
          fill={k.mid}
          stroke={k.low}
          strokeWidth="1"
        />
      ))}
      <path d={gooTop} fill={k.mid} stroke={k.low} strokeWidth="1.2" strokeLinejoin="round" />
      <path d={gooPool} fill={k.mid} stroke={k.low} strokeWidth="1.2" strokeLinejoin="round" />
      <path
        className="af-fine"
        d={arc(56, 300, 348)}
        fill="none"
        stroke={k.bright}
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      {toxicDrips.slice(1, 3).map(({ drop: [x, y] }, i) => (
        <circle
          key={i}
          className={i ? 'af-drip af-fine' : 'af-drip'}
          style={timing(undefined, -i * 1.3)}
          cx={x}
          cy={y}
          r="1.8"
          fill={k.mid}
        />
      ))}
      {[
        [328, 60.5, 2.2],
        [18, 61.5, 1.8],
        [52, 59.5, 2],
        [184, 59, 1.6],
      ].map(([a, r, size], i) => {
        const [x, y] = at(r, a)
        return (
          <circle
            key={i}
            className={i % 2 ? 'af-pop af-fine' : 'af-pop'}
            style={timing(undefined, -i * 0.75)}
            cx={x}
            cy={y}
            r={size}
            fill="none"
            stroke={k.bright}
            strokeWidth="1"
          />
        )
      })}
    </>
  ),
}
