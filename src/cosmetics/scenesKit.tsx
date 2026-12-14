import type { CSSProperties, ReactNode } from 'react'

// Shared drawing helpers for the animated banner scenes. Every scene draws into an 800 by 250
// view box and tints itself with the profile palette through --pc-accent and --pc-base.
export const A = 'var(--pc-accent)'
export const B = 'var(--pc-base)'
export const mix = (a: string, pct: number, b: string) =>
  'color-mix(in srgb,' + a + ' ' + pct + '%,' + b + ')'
export const shade = (color: string, pct: number) => mix(color, pct, '#04050c')
export const tint = (color: string, pct: number) => mix(color, pct, '#ffffff')
export const f = (n: number) => Math.round(n * 10) / 10

export type Kit = { id: (key: string) => string; url: (key: string) => string; r: () => number }
export type Art = (kit: Kit) => ReactNode

// The same seed always draws the same scene, so previews match the saved banner.
export function kit(uid: string, scene: string): Kit {
  let s = [...scene].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1
  return {
    id: (key) => uid + key,
    url: (key) => 'url(#' + uid + key + ')',
    r: () => (s = (s * 16807) % 2147483647) / 2147483647,
  }
}

// Animation timing in seconds. Negative delays start every loop mid-cycle.
export function time(duration: number, offset = 0, vars?: Record<string, string | number>) {
  return {
    animationDuration: f(duration) + 's',
    animationDelay: f(-offset) + 's',
    ...vars,
  } as CSSProperties
}

type Stop = [offset: number, color: string, opacity?: number]
export function Linear({
  id,
  stops,
  x2 = 0,
  y2 = 1,
}: {
  id: string
  stops: Stop[]
  x2?: number
  y2?: number
}) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
      {stops.map(([offset, color, opacity = 1], i) => (
        <stop key={i} offset={offset} stopColor={color} stopOpacity={opacity} />
      ))}
    </linearGradient>
  )
}

// A soft radial light. `at` places it in view-box units for shapes that share one light.
export function Glow({
  id,
  color,
  opacity = 1,
  at,
}: {
  id: string
  color: string
  opacity?: number
  at?: [cx: number, cy: number, r: number]
}) {
  return (
    <radialGradient id={id} {...(at && { gradientUnits: 'userSpaceOnUse', cx: at[0], cy: at[1], r: at[2] })}>
      <stop stopColor={color} stopOpacity={opacity} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  )
}

export function Stars({ k, n, top = 0, h = 150 }: { k: Kit; n: number; top?: number; h?: number }) {
  return (
    <g fill="#fff">
      {Array.from({ length: n }, (_, i) => {
        const x = f(k.r() * 800)
        const y = f(top + k.r() * h)
        const s = k.r()
        const twinkle = i % 3 === 0
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={f(0.4 + s * 1.1)}
            opacity={f(0.3 + s * 0.6)}
            className={twinkle ? 'sc-twinkle' : undefined}
            style={twinkle ? time(2 + s * 4, s * 9) : undefined}
          />
        )
      })}
    </g>
  )
}

export function Glint({
  x,
  y,
  size = 6,
  color = '#fff',
  t = 3,
  d = 0,
}: {
  x: number
  y: number
  size?: number
  color?: string
  t?: number
  d?: number
}) {
  return (
    <g transform={'translate(' + f(x) + ' ' + f(y) + ') scale(' + f(size / 10) + ')'}>
      <path
        className="sc-glint"
        style={time(t, d)}
        fill={color}
        d="M0 -10Q1 -1 10 0Q1 1 0 10Q-1 1 -10 0Q-1 -1 0 -10Z"
      />
    </g>
  )
}

// Seamless horizontal loop: the content is drawn twice, 800 units apart, and slides one width.
export function Pan({
  t,
  d = 0,
  back,
  children,
}: {
  t: number
  d?: number
  back?: boolean
  children: ReactNode
}) {
  return (
    <g className={back ? 'sc-pan sc-back' : 'sc-pan'} style={time(t, d)}>
      {children}
      <g transform="translate(800 0)">{children}</g>
    </g>
  )
}

// Diagonal rain that loops without a seam.
export function Rain({
  k,
  n,
  color,
  t,
  len,
  opacity,
}: {
  k: Kit
  n: number
  color: string
  t: number
  len: number
  opacity: number
}) {
  const drops = Array.from({ length: n }, () => [
    f(k.r() * 880),
    f(k.r() * 250),
    f(len * (0.6 + k.r() * 0.6)),
  ])
  const d = drops.map(([x, y, l]) => 'M' + x + ' ' + y + 'l' + f(-l * 0.25) + ' ' + l).join('')
  return (
    <g stroke={color} strokeWidth="1.1" strokeLinecap="round" opacity={opacity} fill="none">
      <g className="sc-move" style={time(t, 0, { '--x': '-62.5px', '--y': '250px' })}>
        <path d={d} />
        <path d={d} transform="translate(62.5 -250)" />
      </g>
    </g>
  )
}

// Pixel art from rows of characters; each character maps to a color.
export function Sprite({
  x,
  y,
  size,
  rows,
  colors,
}: {
  x: number
  y: number
  size: number
  rows: string[]
  colors: Record<string, string>
}) {
  const paths: Record<string, string> = {}
  rows.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (!colors[c]) return
      paths[c] =
        (paths[c] || '') +
        'M' +
        f(x + i * size) +
        ' ' +
        f(y + j * size) +
        'h' +
        size +
        'v' +
        size +
        'h-' +
        size +
        'z'
    }),
  )
  return (
    <g shapeRendering="crispEdges">
      {Object.entries(paths).map(([c, d]) => (
        <path key={c} d={d} fill={colors[c]} />
      ))}
    </g>
  )
}

// A layer of pine silhouettes along a baseline.
export function pines(k: Kit, base: number, min: number, max: number, step: number, from = -20, to = 820) {
  let d = ''
  for (let x = from; x < to; x += step * (0.6 + k.r() * 0.8)) {
    const h = min + k.r() * (max - min)
    const w = h * 0.3
    d +=
      'M' +
      f(x) +
      ' ' +
      base +
      'L' +
      f(x + w * 0.35) +
      ' ' +
      f(base - h * 0.45) +
      'L' +
      f(x + w * 0.1) +
      ' ' +
      f(base - h * 0.45) +
      'L' +
      f(x + w) +
      ' ' +
      f(base - h) +
      'L' +
      f(x + w * 1.9) +
      ' ' +
      f(base - h * 0.45) +
      'L' +
      f(x + w * 1.65) +
      ' ' +
      f(base - h * 0.45) +
      'L' +
      f(x + w * 2) +
      ' ' +
      base +
      'Z'
  }
  return d
}

// A flame drawn upward from (0, 0), scaled by `s`. Wrap it in a positioned group.
export function Flame({ s = 1, t = 1.3, d = 0 }: { s?: number; t?: number; d?: number }) {
  return (
    <g transform={'scale(' + s + ')'}>
      <g className="sc-flame" style={time(t, d)}>
        <path
          fill="#ff5a2a"
          d="M0 0C-14 -2 -15 -16 -8 -26C-6 -18 -2 -18 -2 -22C-4 -32 2 -40 6 -48C7 -36 16 -30 14 -14C13 -4 8 0 0 0Z"
        />
        <path
          fill="#ffa53a"
          d="M0 0C-9 -1 -10 -11 -5 -18C-3 -12 0 -13 0 -16C0 -24 4 -28 6 -32C7 -22 12 -18 10 -9C9 -3 5 0 0 0Z"
        />
        <path
          fill="#fff1a6"
          d="M0 0C-5 0 -6 -6 -3 -10C-1 -7 1 -8 1 -11C3 -14 5 -16 5 -18C6 -11 7 -8 6 -4C5 -1 3 0 0 0Z"
        />
      </g>
    </g>
  )
}
