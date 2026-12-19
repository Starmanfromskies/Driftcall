import { useMemo, useState, type CSSProperties } from 'react'
import { Ban, Check, Crown, LockKeyhole } from 'lucide-react'
import { Avatar, DisplayName } from './Avatar'
import { frameGroups, frames } from './AvatarFrame'
import { Horizon, ProfileEffect, themes as builtinProfileThemes } from './ProfileArt'
import { Scene, scenes } from './cosmetics/scenes'
import { effects } from './cosmetics/effects'
import { nameStyles } from './cosmetics/names'
import type { Look, User } from './model'
import { FeatureGuard, useFeature } from './FeatureGate'
import { featureMessage } from '../server/features.mjs'
import { isPortalItemNew, safePortalColor, usePortal } from './portal'

type Options = { user: User; change: (updates: Look) => void }
type Option = { id: string; label: string; group: string; vip?: boolean; isNew?: boolean }

// Open the collection containing the saved design. Filtering never changes the draft.
function useCollection<T extends Option>(label: string, options: T[], selected?: string) {
  const groups = [...new Set(options.map((item) => item.group))]
  const [group, select] = useState(() => options.find((item) => item.id === selected)?.group ?? groups[0])
  const activeGroup = groups.includes(group) ? group : groups[0]
  const chips = (
    <div role="group" aria-label={label + ' collections'} className="pc-groups">
      {groups.map((name) => (
        <button key={name} type="button" aria-pressed={name === activeGroup} onClick={() => select(name)}>
          {name}
        </button>
      ))}
    </div>
  )
  return { chips, items: options.filter((item) => item.group === activeGroup) }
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

export function SceneOptions({
  look,
  vip,
  change,
}: Pick<Options, 'change'> & { look: Look; vip?: boolean }) {
  const portal = usePortal()
  const vipState = useFeature('profile.vipCosmetics', vip ? 'enabled' : 'locked')
  const allScenes = useMemo(() => {
    const merged: Option[] = scenes.map((s) => ({ ...s }))
    const seen = new Set(merged.map((s) => s.id))
    for (const item of portal?.scenes ?? []) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      merged.push({
        id: item.id,
        label: item.label,
        group: item.group || 'Portal',
        vip: !!item.vip,
        isNew: isPortalItemNew(item),
      })
    }
    return merged.filter((item) => !(item.vip && vipState === 'hidden'))
  }, [portal?.scenes, vipState])
  const { chips, items } = useCollection('Banner', allScenes, look.scene)
  return (
    <>
      <CollectionTitle
        label="Animated banners"
        count={allScenes.length}
        reset="Use Horizon"
        disabled={!look.scene && !look.banner}
        clear={() => change({ scene: '', banner: '' })}
      />
      {look.banner && (
        <p className="pc-help">Choosing a design replaces your uploaded banner when you save.</p>
      )}
      {chips}
      <div className="pc-picks pc-scenes">
        {items.map(({ id, label, vip: isVip, isNew }) => {
          const blocked = !!isVip && vipState !== 'enabled'
          return (
            <button
              key={id}
              type="button"
              aria-label={label}
              title={blocked ? featureMessage(vipState, label) : label}
              aria-pressed={!look.banner && look.scene === id}
              disabled={blocked}
              onClick={() => change({ scene: id, banner: '' })}
            >
              {isNew && <span className="portal-new-badge">NEW</span>}
              <div className="pc-sample">
                <Scene id={id} />
              </div>
              {blocked ? (
                vipState === 'disabled' ? (
                  <Ban size={12} />
                ) : (
                  <LockKeyhole size={12} />
                )
              ) : (
                isVip && <Crown size={12} />
              )}
              {label}
            </button>
          )
        })}
      </div>
    </>
  )
}

export function ProfileThemeOptions({ look, change }: Pick<Options, 'change'> & { look: Look }) {
  const portal = usePortal()
  const accent = look.accent || builtinProfileThemes[0][1]
  const color = look.color || builtinProfileThemes[0][2]
  const allThemes = useMemo(() => {
    const list: { key: string; title: string; accent: string; base: string; isNew?: boolean }[] =
      builtinProfileThemes.map(([title, a, c]) => ({ key: title, title, accent: a, base: c }))
    for (const item of portal?.profileThemes ?? []) {
      const a = safePortalColor(
        item.config?.accent ?? item.config?.colorA ?? item.config?.primary,
        builtinProfileThemes[0][1],
      )
      const c = safePortalColor(
        item.config?.color ?? item.config?.base ?? item.config?.colorB ?? item.config?.background,
        builtinProfileThemes[0][2],
      )
      list.push({
        key: 'portal:' + item.id,
        title: item.label,
        accent: a,
        base: c,
        isNew: isPortalItemNew(item),
      })
    }
    return list
  }, [portal?.profileThemes])
  return (
    <div className="pc-palettes">
      {allThemes.map(({ key, title, accent: a, base: c, isNew }) => (
        <button
          type="button"
          key={key}
          aria-label={title}
          title={title}
          aria-pressed={a.toLowerCase() === accent.toLowerCase() && c.toLowerCase() === color.toLowerCase()}
          onClick={() => change({ accent: a, color: c })}
          style={{ background: 'linear-gradient(125deg,' + c + ' 49%,' + a + ' 50%)' }}
        >
          {isNew && <span className="portal-new-badge">NEW</span>}
          {a.toLowerCase() === accent.toLowerCase() && c.toLowerCase() === color.toLowerCase() && (
            <Check size={16} strokeWidth={3} />
          )}
        </button>
      ))}
    </div>
  )
}

type FrameOption = Option & { tone: string }

const frameOptions: FrameOption[] = frameGroups.flatMap(({ title, ids }) =>
  frames
    .filter(([id]) => ids.includes(id))
    .map(
      ([id, label, , tone]): FrameOption => ({
        id,
        label,
        tone,
        group: title,
        vip: id === 'royal',
        isNew: false,
      }),
    ),
)

export function FrameOptions({ user, change }: Options) {
  const portal = usePortal()
  const vipState = useFeature('profile.vipCosmetics', user.vip ? 'enabled' : 'locked')
  const visibleFrames = useMemo(() => {
    const merged: FrameOption[] = [...frameOptions]
    const seen = new Set<string>(merged.map((f) => f.id))
    for (const item of portal?.frames ?? []) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      merged.push({
        id: item.id,
        label: item.label,
        tone: safePortalColor(item.config?.mid ?? item.config?.accent ?? item.config?.bright, '#9ebcff'),
        group: item.group || 'Portal',
        vip: !!item.vip,
        isNew: isPortalItemNew(item),
      })
    }
    return merged.filter((item) => !(item.vip && vipState === 'hidden'))
  }, [portal?.frames, vipState])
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
        {items.map(({ id, label, tone, vip, isNew }) => {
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
              {isNew && <span className="portal-new-badge">NEW</span>}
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
        {items.map(({ id, label, vip, isNew }) => {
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
              {isNew && <span className="portal-new-badge">NEW</span>}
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
  const portal = usePortal()
  const effectsState = useFeature('profile.effects')
  const nameStylesState = useFeature('profile.nameStyles')
  const vipState = useFeature('profile.vipCosmetics', props.user.vip ? 'enabled' : 'locked')
  const allEffects = useMemo<Option[]>(() => {
    const merged: Option[] = effects.map((e) => ({ ...e }))
    const seen = new Set(merged.map((e) => e.id))
    for (const item of portal?.effects ?? []) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      merged.push({
        id: item.id,
        label: item.label,
        group: item.group || 'Portal',
        vip: !!item.vip,
        isNew: isPortalItemNew(item),
      })
    }
    return merged
  }, [portal?.effects])
  const allNameStyles = useMemo<Option[]>(() => {
    const merged: Option[] = nameStyles.map((n) => ({ ...n }))
    const seen = new Set(merged.map((n) => n.id))
    for (const item of portal?.nameStyles ?? []) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      merged.push({
        id: item.id,
        label: item.label,
        group: item.group || 'Portal',
        vip: !!item.vip,
        isNew: isPortalItemNew(item),
      })
    }
    return merged
  }, [portal?.nameStyles])
  return (
    <>
      <FeatureGuard state={effectsState} label="Banner effects">
        <StyleOptions {...props} field="effect" options={allEffects} />
      </FeatureGuard>
      <FeatureGuard state={nameStylesState} label="Display name styles">
        <StyleOptions {...props} field="nameStyle" options={allNameStyles} />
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
