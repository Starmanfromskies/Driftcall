import { useState, type CSSProperties } from 'react'
import { Ban, Check, Crown, LockKeyhole } from 'lucide-react'
import { Avatar, DisplayName } from './Avatar'
import { frameGroups, frames } from './AvatarFrame'
import { Horizon, ProfileEffect } from './ProfileArt'
import { Scene, scenes } from './cosmetics/scenes'
import { effects } from './cosmetics/effects'
import { nameStyles } from './cosmetics/names'
import type { Look, User } from './model'
import { FeatureGuard, useFeature } from './FeatureGate'
import { featureMessage } from '../server/features.mjs'

type Options = { user: User; change: (updates: Look) => void }
type Option = { id: string; label: string; group: string; vip?: boolean }

// Open the collection containing the saved design. Filtering never changes the draft.
function useCollection<T extends Option>(label: string, options: T[], selected?: string) {
  const groups = [...new Set(options.map((item) => item.group))]
  const [group, select] = useState(() => options.find((item) => item.id === selected)?.group ?? groups[0])
  const chips = (
    <div role="group" aria-label={label + ' collections'} className="pc-groups">
      {groups.map((name) => (
        <button key={name} type="button" aria-pressed={name === group} onClick={() => select(name)}>
          {name}
        </button>
      ))}
    </div>
  )
  return { chips, items: options.filter((item) => item.group === group) }
}

function CollectionTitle({
  label,
  count,
  reset,
  disabled,
  clear,
}: {
  label: string
  count: number
  reset: string
  disabled: boolean
  clear: () => void
}) {
  return (
    <div className="pc-frame-bar">
      <h3>
        {label} <span>{count}</span>
      </h3>
      <button type="button" disabled={disabled} onClick={clear}>
        {reset}
      </button>
    </div>
  )
}

export function SceneOptions({ look, change }: Pick<Options, 'change'> & { look: Look }) {
  const { chips, items } = useCollection('Banner', scenes, look.scene)
  return (
    <>
      <CollectionTitle
        label="Animated banners"
        count={scenes.length}
        reset="Use Horizon"
        disabled={!look.scene && !look.banner}
        clear={() => change({ scene: '', banner: '' })}
      />
      {look.banner && (
        <p className="pc-help">Choosing a design replaces your uploaded banner when you save.</p>
      )}
      {chips}
      <div className="pc-picks pc-scenes">
        {items.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={!look.banner && look.scene === id}
            onClick={() => change({ scene: id, banner: '' })}
          >
            <div className="pc-sample">
              <Scene id={id} />
            </div>
            {label}
          </button>
        ))}
      </div>
    </>
  )
}

const frameOptions = frameGroups.flatMap(({ title, ids }) =>
  frames
    .filter(([id]) => ids.includes(id))
    .map(([id, label, , tone]) => ({
      id,
      label,
      tone,
      group: title,
      vip: id === 'royal',
    })),
)

export function FrameOptions({ user, change }: Options) {
  const vipState = useFeature('profile.vipCosmetics', user.vip ? 'enabled' : 'locked')
  const visibleFrames = frameOptions.filter((item) => !(item.vip && vipState === 'hidden'))
  const { chips, items } = useCollection('Frame', visibleFrames, user.decoration)
  return (
    <>
      <CollectionTitle
        label="Avatar frames"
        count={visibleFrames.length}
        reset="Remove frame"
        disabled={!user.decoration}
        clear={() => change({ decoration: '' })}
      />
      {chips}
      <div className="pc-frame-grid">
        {items.map(({ id, label, tone, vip }) => {
          const blocked = !!vip && vipState !== 'enabled'
          return (
            <button
              key={id}
              type="button"
              style={{ '--pc-swatch': tone } as CSSProperties}
              aria-label={label}
              title={blocked ? featureMessage(vipState, label) : label}
              aria-pressed={user.decoration === id}
              disabled={blocked}
              onClick={() => change({ decoration: id })}
            >
              <Avatar size={46} user={{ ...user, decoration: id, vip: true }} />
              {user.decoration === id ? (
                <Check size={13} />
              ) : blocked ? (
                vipState === 'disabled' ? (
                  <Ban size={12} />
                ) : (
                  <LockKeyhole size={12} />
                )
              ) : (
                vip && <Crown size={12} />
              )}
              {label}
            </button>
          )
        })}
      </div>
      {items.some((item) => item.vip) && (
        <p className="pc-help pc-special">
          {vipState === 'disabled' ? (
            <Ban size={14} />
          ) : vipState === 'locked' ? (
            <LockKeyhole size={14} />
          ) : (
            <Crown size={14} />
          )}
          {vipState === 'enabled'
            ? 'Royal is unlocked for your role.'
            : vipState === 'disabled'
              ? 'This feature is currently unavailable.'
              : 'The crowned frame is locked for your role.'}
        </p>
      )}
    </>
  )
}

function StyleOptions({
  user,
  change,
  field,
  options,
}: Options & {
  field: 'effect' | 'nameStyle'
  options: Option[]
}) {
  const vipState = useFeature('profile.vipCosmetics', user.vip ? 'enabled' : 'locked')
  const banner = field === 'effect'
  const visibleOptions = options.filter((item) => !(item.vip && vipState === 'hidden'))
  const value = user[field] || ''
  const label = banner ? 'Banner effects' : 'Display name'
  const { chips, items } = useCollection(label, visibleOptions, value)
  return (
    <>
      <CollectionTitle
        label={label}
        count={visibleOptions.length - (banner ? 1 : 0)}
        reset={banner ? 'Remove effect' : 'Use Classic'}
        disabled={!value}
        clear={() => change({ [field]: '' })}
      />
      {chips}
      <div className={banner ? 'pc-picks' : 'pc-names'}>
        {items.map(({ id, label, vip }) => {
          const blocked = !!vip && vipState !== 'enabled'
          return (
            <button
              key={id}
              type="button"
              aria-label={label}
              title={blocked ? featureMessage(vipState, label) : label}
              aria-pressed={value === id}
              disabled={blocked}
              onClick={() => change({ [field]: id })}
            >
              {banner ? (
                <>
                  <div className="pc-sample">
                    <Horizon />
                    <ProfileEffect effect={id} />
                  </div>
                  {label}
                </>
              ) : (
                <DisplayName user={{ ...user, displayName: label, nameStyle: id, vip: true }} />
              )}
              {blocked ? (
                vipState === 'disabled' ? (
                  <Ban size={12} />
                ) : (
                  <LockKeyhole size={12} />
                )
              ) : (
                vip && <Crown size={12} />
              )}
            </button>
          )
        })}
      </div>
    </>
  )
}

export function EffectOptions(props: Options) {
  const effectsState = useFeature('profile.effects')
  const nameStylesState = useFeature('profile.nameStyles')
  const vipState = useFeature('profile.vipCosmetics', props.user.vip ? 'enabled' : 'locked')
  return (
    <>
      <FeatureGuard state={effectsState} label="Banner effects">
        <StyleOptions {...props} field="effect" options={effects} />
      </FeatureGuard>
      <FeatureGuard state={nameStylesState} label="Display name styles">
        <StyleOptions {...props} field="nameStyle" options={nameStyles} />
      </FeatureGuard>
      {vipState !== 'hidden' && (
        <p className="pc-help pc-special">
          {vipState === 'disabled' ? (
            <Ban size={14} />
          ) : vipState === 'locked' ? (
            <LockKeyhole size={14} />
          ) : (
            <Crown size={14} />
          )}
          {vipState === 'enabled'
            ? 'Your exclusive crown styles are unlocked.'
            : vipState === 'disabled'
              ? 'This feature is currently unavailable.'
              : 'Crowned styles are locked for your role.'}
        </p>
      )}
    </>
  )
}
