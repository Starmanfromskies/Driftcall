import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import './status-line.css'

// Lucid Status Line: a neon line on the edge of the dock that follows the voice connection.
//   idle         a line rests at the bottom centre and pulses slowly
//   joining      the same line pulses faster
//   connected    the line grows from the bottom around the whole edge, pulses for 5 seconds,
//                then stays as a faint edge
//   interrupted  the full edge pulses quickly until the call reconnects
//   error        the full edge pulses red
// Leaving a call shrinks the full edge back to the bottom line.
export type StatusLineState = 'idle' | 'joining' | 'connected' | 'interrupted' | 'error'

const REST = 0.5 // share of the dock width the resting line covers
const WIDTH = 2 // pixels

// A rounded rectangle that starts at the bottom centre, so the full line grows out from there.
function outline(w: number, h: number, r: number) {
  const i = 1
  const R = Math.max(0, Math.min(r, h / 2 - i, w / 2 - i))
  return [
    `M ${w / 2} ${h - i}`,
    `H ${i + R}`,
    `A ${R} ${R} 0 0 1 ${i} ${h - i - R}`,
    `V ${i + R}`,
    `A ${R} ${R} 0 0 1 ${i + R} ${i}`,
    `H ${w - i - R}`,
    `A ${R} ${R} 0 0 1 ${w - i} ${i + R}`,
    `V ${h - i - R}`,
    `A ${R} ${R} 0 0 1 ${w - i - R} ${h - i}`,
    'Z',
  ].join(' ')
}

// The resting line keeps one even thickness; a smooth gradient fades it out at both ends.
// (A shape that gets thinner snaps to whole pixel rows, which shows as steps.)
// Opacity follows a smoothstep curve so the fade has no visible kinks.
const fade = Array.from({ length: 17 }, (_, k) => {
  const t = k / 16
  const x = 1 - Math.abs(t * 2 - 1)
  return { offset: t, opacity: x * x * (3 - 2 * x) }
})

export function StatusLine({ state, radius = 22 }: { state: StatusLineState; radius?: number }) {
  const svg = useRef<SVGSVGElement>(null)
  const gradient = 'sl-fade-' + useId().replace(/:/g, '')
  const [preview, setPreview] = useState<StatusLineState | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [pulse, setPulse] = useState(false)
  // Development builds only: the localhost preview panel can force a state.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const force = (e: Event) => setPreview((e as CustomEvent<StatusLineState | null>).detail)
    window.addEventListener('lucid-status-line-preview', force)
    return () => window.removeEventListener('lucid-status-line-preview', force)
  }, [])
  if (preview) state = preview

  useLayoutEffect(() => {
    const host = svg.current?.parentElement
    if (!host) return
    const measure = () => setSize({ w: host.offsetWidth, h: host.offsetHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  // Five seconds of pulse after each fresh connection, then the edge stays still.
  useEffect(() => {
    if (state !== 'connected') return setPulse(false)
    setPulse(true)
    const timer = window.setTimeout(() => setPulse(false), 5000)
    return () => window.clearTimeout(timer)
  }, [state])

  const { w, h } = size
  return (
    <svg
      ref={svg}
      className="status-line"
      data-state={state}
      data-pulse={pulse || undefined}
      width={w}
      height={h}
      viewBox={`0 0 ${w || 1} ${h || 1}`}
      aria-hidden
    >
      {w > 0 && h > 0 && (
        <>
          <defs>
            <linearGradient id={gradient} x1="0" x2="1" y1="0" y2="0">
              {fade.map(({ offset, opacity }) => (
                <stop key={offset} offset={offset} className="sl-stop" stopOpacity={opacity} />
              ))}
            </linearGradient>
            <radialGradient id={gradient + '-glow'} cx="50%" cy="50%" r="50%">
              <stop offset="0%" className="sl-stop" stopOpacity="0.65" />
              <stop offset="55%" className="sl-stop" stopOpacity="0.24" />
              <stop offset="100%" className="sl-stop" stopOpacity="0" />
            </radialGradient>
          </defs>
          <g className="sl-rest" style={{ fill: `url(#${gradient})` }}>
            {/* Pre-softened radial gradient glow avoids running an SVG feGaussianBlur pass every frame. */}
            <ellipse
              className="sl-glow"
              cx={w / 2}
              cy={h - 1}
              rx={(w * REST) / 2 + 12}
              ry={9}
              fill={`url(#${gradient}-glow)`}
            />
            <rect
              className="sl-core"
              x={(w * (1 - REST)) / 2}
              y={h - WIDTH}
              width={w * REST}
              height={WIDTH}
              rx={WIDTH / 2}
            />
          </g>
          <path className="sl-ring" d={outline(w, h, radius)} pathLength={100} />
        </>
      )}
    </svg>
  )
}
