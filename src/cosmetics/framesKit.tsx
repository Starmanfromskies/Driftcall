import type { CSSProperties, ReactNode } from 'react'

// Shared drawing helpers for avatar frames. Artwork uses a 100-unit face centred on (50, 50) with a
// 20-unit margin. Animate groups inside statically positioned parents so mirrored pairs keep their pivots.
export function Pair({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <g transform="translate(100 0) scale(-1 1)">{children}</g>
    </>
  )
}
export function Repeat({ n, children, start = 0 }: { n: number; children: ReactNode; start?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <g key={i} transform={'rotate(' + (start + (360 * i) / n) + ' 50 50)'}>
          {children}
        </g>
      ))}
    </>
  )
}
export function Spark({
  x,
  y,
  r = 8,
  color = '#fff9d9',
  late = false,
}: {
  x: number
  y: number
  r?: number
  color?: string
  late?: boolean
}) {
  return (
    <g transform={'translate(' + x + ' ' + y + ') scale(' + r / 10 + ')'}>
      <path
        className={late ? 'af-glint af-late' : 'af-glint'}
        fill={color}
        d="M0 -11Q1 -1 9 0Q1 1 0 11Q-1 1 -9 0Q-1 -1 0 -11"
      />
    </g>
  )
}

export type Point = [number, number]
export const round = (n: number) => Math.round(n * 100) / 100

// Polar point around the face centre: 0 degrees is the top and angles run clockwise.
export function at(r: number, deg: number): Point {
  const a = ((deg - 90) * Math.PI) / 180
  return [round(50 + r * Math.cos(a)), round(50 + r * Math.sin(a))]
}
// Rotate a point around the face centre.
export function turn([x, y]: Point, deg: number): Point {
  const a = (deg * Math.PI) / 180
  const dx = x - 50
  const dy = y - 50
  return [round(50 + dx * Math.cos(a) - dy * Math.sin(a)), round(50 + dx * Math.sin(a) + dy * Math.cos(a))]
}
export const xy = ([x, y]: Point) => x + ' ' + y
export const line = (points: Point[]) => 'M' + points.map(xy).join('L')
export const poly = (points: Point[]) => line(points) + 'Z'

// Clockwise arc from a0 to a1 degrees.
export function arc(r: number, a0: number, a1: number) {
  const large = a1 - a0 > 180 ? 1 : 0
  return 'M' + xy(at(r, a0)) + 'A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + xy(at(r, a1))
}
// Ring segment between two radii.
export function band(r0: number, r1: number, a0: number, a1: number) {
  const large = a1 - a0 > 180 ? 1 : 0
  return (
    arc(r1, a0, a1) +
    'L' +
    xy(at(r0, a1)) +
    'A' +
    r0 +
    ' ' +
    r0 +
    ' 0 ' +
    large +
    ' 0 ' +
    xy(at(r0, a0)) +
    'Z'
  )
}
// Tapered ribbon whose centre line runs from (r0, a0) to (r1, a1) while its half width goes from w0 to w1.
// Used for blades, feathers, wind streaks and spiral arms.
export function sweep(a0: number, a1: number, r0: number, r1: number, w0: number, w1: number) {
  const steps = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 3))
  const outer: Point[] = []
  const inner: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const a = a0 + (a1 - a0) * t
    const r = r0 + (r1 - r0) * t
    const w = w0 + (w1 - w0) * t
    outer.push(at(r + w, a))
    inner.push(at(r - w, a))
  }
  return poly([...outer, ...inner.reverse()])
}
// Closed ring whose radius follows any function of the angle (waves, lumps, jagged rock).
export function ring(radius: (deg: number) => number, a0 = 0, a1 = 360, step = 2) {
  const points: Point[] = []
  for (let a = a0; a <= a1 + 1e-6; a += step) points.push(at(radius(a), a))
  return points
}
export const circle = (r: number, cx = 50, cy = 50) =>
  'M' +
  (cx - r) +
  ' ' +
  cy +
  'a' +
  r +
  ' ' +
  r +
  ' 0 1 0 ' +
  2 * r +
  ' 0a' +
  r +
  ' ' +
  r +
  ' 0 1 0 ' +
  -2 * r +
  ' 0'

// Pixel sprite: rows of characters, '.' is empty. Returns one path per character so each colour is one node.
// `keep` receives each cell centre and can drop cells, for example the ones that would cover the face.
export function sprite(
  rows: string[],
  size: number,
  x: number,
  y: number,
  keep?: (cx: number, cy: number) => boolean,
) {
  const out: Record<string, string> = {}
  rows.forEach((row, j) =>
    Array.from(row).forEach((c, i) => {
      if (c === '.' || c === ' ') return
      if (keep && !keep(x + (i + 0.5) * size, y + (j + 0.5) * size)) return
      out[c] =
        (out[c] ?? '') +
        'M' +
        round(x + i * size) +
        ' ' +
        round(y + j * size) +
        'h' +
        size +
        'v' +
        size +
        'h' +
        -size +
        'Z'
    }),
  )
  return out
}

// Inline animation timing. Only durations and delays go here: the animation itself is enabled in
// frames.css behind prefers-reduced-motion, so reduced motion keeps every frame still.
export function timing(duration?: number, delay?: number): CSSProperties {
  return {
    animationDuration: duration === undefined ? undefined : duration + 's',
    animationDelay: delay === undefined ? undefined : delay + 's',
  }
}

// A small deterministic noise source so generated shapes look hand-placed but never change between renders.
export function noise(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}
