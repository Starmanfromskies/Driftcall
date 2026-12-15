import type { StreamQuality } from './model'
import { streamValues } from './streamQuality'
import { getFeatureState, type FeatureKey, type FeatureMap, type FeatureState } from '../server/features.mjs'
import { FeatureNotice, optionLabel, useFeatures } from './FeatureGate'

const resolutionFeature: Record<number, FeatureKey | undefined> = {
  1080: 'stream.hd1080',
  1440: 'stream.qhd1440',
  2160: 'stream.uhd4k',
}

export function streamOptionState(
  features: Partial<FeatureMap> | undefined,
  field: 'height' | 'fps' | 'mbps',
  value: number,
): FeatureState {
  if (field === 'height') {
    const key = resolutionFeature[value]
    return key ? getFeatureState(features, key) : 'enabled'
  }
  if (field === 'fps') return value >= 60 ? getFeatureState(features, 'stream.fps60') : 'enabled'
  if (field === 'mbps') return value > 8 ? getFeatureState(features, 'stream.highBitrate') : 'enabled'
  return 'enabled'
}

export function streamPresetState(
  features: Partial<FeatureMap> | undefined,
  preset: StreamQuality | null,
): FeatureState {
  if (!preset) return 'enabled'
  const states = [
    streamOptionState(features, 'height', preset.height),
    streamOptionState(features, 'fps', preset.fps),
    streamOptionState(features, 'mbps', preset.mbps),
  ]
  if (states.includes('hidden')) return 'hidden'
  if (states.includes('disabled')) return 'disabled'
  if (states.includes('locked')) return 'locked'
  return 'enabled'
}

export function clampStreamQuality(value: StreamQuality, features?: Partial<FeatureMap>): StreamQuality {
  const clean = streamValues(value)
  const heights = [720, 1080, 1440, 2160].filter(
    (n) => streamOptionState(features, 'height', n) === 'enabled',
  )
  const rates = [30, 60].filter((n) => streamOptionState(features, 'fps', n) === 'enabled')
  const bitrates = [2, 4, 6, 8, 12, 16, 24, 32, 48, 64].filter(
    (n) => streamOptionState(features, 'mbps', n) === 'enabled',
  )
  const height = heights.includes(clean.height)
    ? clean.height
    : (heights.filter((n) => n <= clean.height).at(-1) ?? heights[0] ?? 720)
  const fps = rates.includes(clean.fps) ? clean.fps : (rates[0] ?? 30)
  const mbps = bitrates.includes(clean.mbps)
    ? clean.mbps
    : (bitrates.filter((n) => n <= clean.mbps).at(-1) ?? bitrates[0] ?? 8)
  return { height, fps, mbps, priority: clean.priority }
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
  const features = useFeatures()
  const safe = clampStreamQuality(value, features)
  let noticeState: FeatureState = 'enabled'
  for (const [name, , options] of fields) {
    for (const n of options) {
      const s = streamOptionState(features, name, n)
      if (s === 'disabled') noticeState = 'disabled'
      else if (s === 'locked' && noticeState === 'enabled') noticeState = 'locked'
    }
  }
  return (
    <>
      <div className="vc-quality">
        {fields.map(([name, label, options, unit]) => (
          <label key={name}>
            {label}
            <select
              disabled={disabled}
              value={safe[name]}
              onChange={(e) => change({ ...safe, [name]: Number(e.target.value) })}
            >
              {options.map((n) => {
                const st = streamOptionState(features, name, n)
                if (st === 'hidden') return null
                const text = n === 2160 ? '4K · 2160p' : n + unit
                return (
                  <option key={n} value={n} disabled={st !== 'enabled'}>
                    {optionLabel(text, st)}
                  </option>
                )
              })}
            </select>
          </label>
        ))}
        <label>
          Priority
          <select
            disabled={disabled}
            value={safe.priority}
            onChange={(e) => change({ ...safe, priority: e.target.value === 'motion' ? 'motion' : 'detail' })}
          >
            <option value="motion">Motion</option>
            <option value="detail">Detail</option>
          </select>
        </label>
      </div>
      {noticeState !== 'enabled' && (
        <FeatureNotice
          state={noticeState}
          label={noticeState === 'locked' ? 'Higher stream quality options' : undefined}
        />
      )}
    </>
  )
}
