import type { StreamQuality } from './model'

// Only these four values belong to the server. Devices and loopback stay on the PC.
export function streamValues({ height, fps, mbps, priority }: StreamQuality): StreamQuality {
  return { height, fps, mbps, priority }
}

export function sameStream(a: StreamQuality | null, b: StreamQuality | null) {
  return (
    a === b ||
    (!!a && !!b && a.height === b.height && a.fps === b.fps && a.mbps === b.mbps && a.priority === b.priority)
  )
}

const fields = [
  ['height', 'Resolution', [720, 1080, 1440, 2160], 'p'],
  ['fps', 'Frame rate', [30, 60], ' FPS'],
  ['mbps', 'Max bitrate', [2, 4, 6, 8, 12, 16, 24, 32, 48, 64], ' Mbps'],
] as const

export function StreamQualityFields({
  value,
  change,
  disabled,
}: {
  value: StreamQuality
  change: (next: StreamQuality) => void
  disabled?: boolean
}) {
  return (
    <div className="vc-quality">
      {fields.map(([name, label, options, unit]) => (
        <label key={name}>
          {label}
          <select
            disabled={disabled}
            value={value[name]}
            onChange={(e) => change({ ...streamValues(value), [name]: Number(e.target.value) })}
          >
            {options.map((n) => (
              <option key={n} value={n}>
                {n === 2160 ? '4K · 2160p' : n + unit}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label>
        Priority
        <select
          disabled={disabled}
          value={value.priority}
          onChange={(e) =>
            change({ ...streamValues(value), priority: e.target.value === 'motion' ? 'motion' : 'detail' })
          }
        >
          <option value="motion">Motion</option>
          <option value="detail">Detail</option>
        </select>
      </label>
    </div>
  )
}
