import { useState, type CSSProperties } from 'react'
import { Check, Crown } from 'lucide-react'
import { Avatar, DisplayName } from './Avatar'
import { frameGroups, frames } from './AvatarFrame'
import { Horizon, ProfileEffect } from './ProfileArt'
import { Scene, scenes } from './cosmetics/scenes'
import { effects } from './cosmetics/effects'
import { nameStyles } from './cosmetics/names'
import type { Look, User } from './model'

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
  const { chips, items } = useCollection('Frame', frameOptions, user.decoration)
  return (
    <>
      <CollectionTitle
        label="Avatar frames"
        count={frames.length}
        reset="Remove frame"
        disabled={!user.decoration}
        clear={() => change({ decoration: '' })}
      />
      {chips}
      <div className="pc-frame-grid">
        {items.map(({ id, label, tone, vip }) => (
          <button
            key={id}
            type="button"
            style={{ '--pc-swatch': tone } as CSSProperties}
            aria-label={label}
            title={vip && !user.vip ? 'VIP frame' : label}
            aria-pressed={user.decoration === id}
            disabled={vip && !user.vip}
            onClick={() => change({ decoration: id })}
          >
            <Avatar size={46} user={{ ...user, decoration: id, vip: true }} />
            {user.decoration === id ? <Check size={13} /> : vip && <Crown size={12} />}
            {label}
          </button>
        ))}
      </div>
      {items.some((item) => item.vip) && (
        <p className="pc-help pc-special">
          <Crown size={14} />
          {user.vip ? 'Royal is unlocked with your VIP badge.' : 'The crowned frame is for VIP members.'}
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
  const banner = field === 'effect'
  const value = user[field] || ''
  const label = banner ? 'Banner effects' : 'Display name'
  const { chips, items } = useCollection(label, options, value)
  return (
    <>
      <CollectionTitle
        label={label}
        count={options.length - (banner ? 1 : 0)}
        reset={banner ? 'Remove effect' : 'Use Classic'}
        disabled={!value}
        clear={() => change({ [field]: '' })}
      />
      {chips}
      <div className={banner ? 'pc-picks' : 'pc-names'}>
        {items.map(({ id, label, vip }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            title={vip && !user.vip ? 'VIP only' : label}
            aria-pressed={value === id}
            disabled={vip && !user.vip}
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
            {vip && <Crown size={12} />}
          </button>
        ))}
      </div>
    </>
  )
}

export function EffectOptions(props: Options) {
  return (
    <>
      <StyleOptions {...props} field="effect" options={effects} />
      <StyleOptions {...props} field="nameStyle" options={nameStyles} />
      <p className="pc-help pc-special">
        <Crown size={14} />
        {props.user.vip ? 'Your VIP effects are unlocked.' : 'Crowned styles are for VIP members.'}
      </p>
    </>
  )
}
