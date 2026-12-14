import { bars, center } from './wave'

export function Clearwave({ size = 18, speaking = false, muted = false, indicator = false }) {
  const state = muted ? 'muted' : speaking ? 'speaking' : 'idle'
  const label = muted ? 'Microphone muted' : speaking ? 'Speaking' : undefined
  return (
    <svg
      className={'clearwave' + (indicator ? ' voice-indicator' : '')}
      data-state={state}
      viewBox={indicator ? '12 12 76 76' : '0 0 100 100'}
      width={size}
      height={size}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={!label}
      fill="currentColor"
    >
      {bars.map((height, i) => (
        <rect
          key={i}
          x={center(i) - 5}
          y={muted ? 45 : 45 - height / 2}
          width="10"
          height={muted ? 10 : height + 10}
          rx="5"
        />
      ))}
    </svg>
  )
}
