import { Activity } from './activity'
import { useState, useRef, useEffect, type ReactNode, type CSSProperties } from 'react'
import {
  AudioLines,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  CircleDashed,
  Gem,
  Globe2,
  ImagePlus,
  LoaderCircle,
  Palette,
  PenLine,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react'
import type { User, Look } from './model'
import { Avatar, DisplayName, lightColor, Picture } from './Avatar'
import { SceneOptions, FrameOptions, EffectOptions } from './ProfileGallery'
import { EntranceOptions } from './ProfileEntrance'
import { uploadPicture } from './pictures'
import { ProfileBanner, themes } from './ProfileArt'
import { stopPreviewSound } from './soundPlayer'
import './profile.css'

type Scope = 'global' | 'server'
type ImageKey = 'avatar' | 'banner' | 'background'
type Props = {
  user: User
  own: boolean
  startEditing?: boolean
  serverName?: string
  hasOverride: boolean
  scope: Scope
  onScope: (scope: Scope) => void
  canGrant: boolean
  onGrant: (vip: boolean) => Promise<void>
  onSave: (look: Look | null) => Promise<void>
  onClose: () => void
  children?: ReactNode
}

const shots = [
  ['avatar', 'Avatar', 'Square'],
  ['banner', 'Banner', 'Wide, 3:1'],
  ['background', 'Background', 'Portrait'],
] as const
const tabs = [
  ['Details', UserRound],
  ['Artwork', Palette],
  ['Frames', CircleDashed],
  ['Effects', Sparkles],
  ['Entrance', AudioLines],
] as const
async function readPhoto(file: File) {
  const maxBytes = 8 * 1024 * 1024
  if (file.size > maxBytes) throw Error('Choose an image up to 8 MB.')
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type))
    throw Error('Choose a PNG, JPG, WebP or GIF.')
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(Error('Could not read the file.'))
    reader.onload = () => resolve(reader.result as string)
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = src
  await image.decode().catch(() => {
    throw Error('Could not open this image. Try another file.')
  })
  return src
}

function presentation(user: User) {
  const {
    displayName,
    status,
    bio = '',
    pronouns = '',
    accent = '',
    color = '',
    avatar = '',
    banner = '',
    background = '',
    scene = '',
    effect = '',
    decoration = '',
    nameStyle = '',
    entranceSound = '',
  } = user
  return {
    displayName,
    status,
    bio,
    pronouns,
    accent,
    color,
    avatar,
    banner,
    background,
    scene,
    effect,
    decoration,
    nameStyle,
    entranceSound,
  }
}

function scheme(look: Look) {
  return {
    '--pc-accent': lightColor(look.accent || themes[0][1]),
    '--pc-base': look.color || themes[0][2],
  } as CSSProperties
}

function ProfileCard({
  user,
  controls,
  edit,
  preview,
  children,
}: {
  user: User
  controls?: ReactNode
  edit?: () => void
  preview?: boolean
  children?: ReactNode
}) {
  const size = preview ? 78 : 100
  const joined = user.joined
    ? new Date(user.joined).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
    : ''
  return (
    <article className="pc-card" style={scheme(user)} aria-label={preview ? 'Live preview' : 'Profile card'}>
      <div className="pc-cover">
        <ProfileBanner user={user} />
        {controls}
      </div>
      <div className="pc-sheet">
        {user.background && <Picture className="pc-image pc-wall" picture={user.background} />}
        <div className="pc-content">
          <div className="pc-overlap">
            <div className="pc-portrait">
              <Avatar user={user} size={size} />
              <span
                className="pc-availability"
                data-online={user.online}
                title={user.online ? 'Online' : 'Offline'}
              />
            </div>
            {user.vip && (
              <span className="pc-vip" title="Special profile effects enabled">
                <Gem size={14} /> VIP
              </span>
            )}
            {edit && (
              <button className="pc-edit" type="button" onClick={edit}>
                <PenLine size={14} />
                Edit profile
              </button>
            )}
          </div>
          <h2>
            <DisplayName user={user} />
          </h2>
          <div className="pc-handle">
            <span>@{user.username}</span>
            {user.pronouns?.trim() && (
              <>
                <i />
                <span dir="auto">{user.pronouns}</span>
              </>
            )}
          </div>
          {(user.game || (!user.online && user.lastSeen)) && (
            <div className="game-detail">
              <Activity user={user} detail />
            </div>
          )}
          {user.status?.trim() && (
            <div className="pc-status" dir="auto">
              {user.status}
            </div>
          )}
          {user.bio?.trim() && (
            <div className="pc-biography">
              <h3>About me</h3>
              <div dir="auto">{user.bio}</div>
            </div>
          )}
          <div className="pc-meta">
            <span className="pc-presence" data-online={user.online}>
              {user.online ? 'Online' : 'Offline'}
            </span>
            {joined && (
              <span>
                <CalendarDays size={14} />
                Joined {joined}
              </span>
            )}
          </div>
          {children}
        </div>
      </div>
    </article>
  )
}

function Artwork({
  look,
  change,
  pick,
}: {
  look: Look
  change: (updates: Look) => void
  pick: (key: ImageKey) => void
}) {
  const accent = look.accent || themes[0][1]
  const color = look.color || themes[0][2]
  return (
    <>
      <h3>Profile images</h3>
      <div className="pc-image-grid">
        {shots.map(([key, label, shape]) => (
          <div className="pc-upload" key={key}>
            <button type="button" aria-label={'Upload ' + key} onClick={() => pick(key)}>
              <div>
                {look[key] ? <Picture picture={look[key]} className="pc-image" /> : <ImagePlus size={19} />}
              </div>
              <strong>{label}</strong>
              <small>{look[key] ? 'Replace' : shape}</small>
            </button>
            {look[key] && (
              <button
                type="button"
                aria-label={'Remove ' + key}
                title={'Remove ' + key}
                onClick={() => change({ [key]: '' })}
              >
                <X size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="pc-help">Use PNG, JPG, WebP or animated GIF, up to 8 MB each.</p>
      <SceneOptions look={look} change={change} />
      <h3>Color themes</h3>
      <div className="pc-palettes">
        {themes.map(([title, a, c]) => (
          <button
            type="button"
            key={title}
            aria-label={title}
            title={title}
            aria-pressed={a === accent && c === color}
            onClick={() => change({ accent: a, color: c })}
            style={{ background: 'linear-gradient(125deg,' + c + ' 49%,' + a + ' 50%)' }}
          >
            {a === accent && c === color && <Check size={16} strokeWidth={3} />}
          </button>
        ))}
      </div>
      <div className="pc-pair">
        <label>
          <input type="color" value={accent} onChange={(e) => change({ accent: e.currentTarget.value })} />
          Accent
        </label>
        <label>
          <input type="color" value={color} onChange={(e) => change({ color: e.currentTarget.value })} />
          Base
        </label>
      </div>
    </>
  )
}

export default function Profile({
  user,
  own,
  startEditing,
  serverName,
  hasOverride,
  scope,
  onScope,
  canGrant,
  onGrant,
  onSave,
  onClose,
  children,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const key = useRef<ImageKey>('avatar')
  const [busy, working] = useState(false)
  const [error, warn] = useState('')
  const [drafts, setDrafts] = useState<Partial<Record<Scope, Look>>>({})
  const [edit, editing] = useState(own && !!startEditing)
  const [tab, go] = useState<(typeof tabs)[number][0]>('Details')
  const look = drafts[scope] ?? presentation(user)
  const preview = { ...user, ...look, displayName: look.displayName?.trim() || user.username }
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => {
      stopPreviewSound()
      el.close()
    }
  }, [])
  function change(updates: Look) {
    setDrafts((prev) => ({ ...prev, [scope]: { ...look, ...updates } }))
    warn('')
  }
  function toggleEdit(next: boolean) {
    warn('')
    editing(next)
    go('Details')
    if (!next) setDrafts({})
  }
  async function run(task: () => Promise<void>) {
    warn('')
    working(true)
    try {
      await task()
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not save your changes. Please try again.')
    } finally {
      working(false)
    }
  }
  function pick(field: ImageKey) {
    key.current = field
    file.current?.click()
  }
  async function save() {
    const final = { ...look }
    await Promise.all(
      shots.map(async ([field]) => {
        const value = look[field]
        if (value?.startsWith('data:')) final[field] = await uploadPicture(value)
      }),
    )
    await onSave(final)
    setDrafts((prev) => ({ ...prev, [scope]: undefined }))
    editing(false)
    go('Details')
  }
  const scopePicker = serverName ? (
    <label className="pc-scope">
      <Globe2 size={15} />
      <select
        aria-label="Profile scope"
        disabled={busy}
        value={scope}
        onChange={(e) => {
          warn('')
          onScope(e.currentTarget.value as Scope)
        }}
      >
        <option value="global">Global profile</option>
        <option value="server">{serverName}</option>
      </select>
      <ChevronDown size={14} />
    </label>
  ) : null
  const close = (
    <button className="pc-close" type="button" onClick={onClose} disabled={busy} aria-label="Close profile">
      <X size={18} />
    </button>
  )
  const problem = error && (
    <div className="pc-error" role="alert">
      {error}
    </div>
  )
  const reset = scope === 'server' && hasOverride && (
    <button
      type="button"
      className="pc-reset"
      disabled={busy}
      onClick={() =>
        run(async () => {
          await onSave(null)
          setDrafts((prev) => ({ ...prev, server: undefined }))
          editing(false)
        })
      }
    >
      Use global profile
    </button>
  )
  return (
    <dialog
      className="pc-dialog"
      ref={dialog}
      aria-label={edit ? 'Edit profile' : 'Profile'}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
      onMouseDown={(e) => {
        if (e.target === dialog.current && !busy) onClose()
      }}
    >
      {edit ? (
        <form
          className="pc-editor"
          style={scheme(look)}
          onSubmit={(e) => {
            e.preventDefault()
            void run(save)
          }}
        >
          <header>
            <h2>Edit profile</h2>
            {scopePicker}
            {close}
          </header>
          <aside>
            <div className="pc-preview-header">
              <h3>Live preview</h3>
              {tab === 'Frames' && (
                <div className="pc-frame-mini">
                  Voice list
                  <Avatar size={22} user={preview} />
                </div>
              )}
            </div>
            <ProfileCard preview user={preview} />
          </aside>
          <div className="pc-settings">
            <nav aria-label="Profile options">
              {tabs.map(([name, Icon]) => (
                <button key={name} type="button" aria-pressed={tab === name} onClick={() => go(name)}>
                  <Icon size={15} />
                  {name}
                </button>
              ))}
            </nav>
            <fieldset disabled={busy} key={scope + tab}>
              {tab === 'Details' && (
                <>
                  <div className="pc-details">
                    <button
                      className="pc-edit-photo"
                      type="button"
                      aria-label="Upload avatar"
                      onClick={() => pick('avatar')}
                    >
                      <Avatar user={preview} size={52} />
                      <Camera size={19} />
                    </button>
                    <label>
                      Display name
                      <input
                        name="displayName"
                        required
                        value={look.displayName || ''}
                        maxLength={48}
                        onChange={(e) => change({ displayName: e.currentTarget.value })}
                      />
                    </label>
                  </div>
                  <label>
                    Pronouns
                    <input
                      name="pronouns"
                      maxLength={40}
                      placeholder="How should people refer to you?"
                      value={look.pronouns || ''}
                      onChange={(e) => change({ pronouns: e.currentTarget.value })}
                    />
                  </label>
                  <label>
                    Custom status
                    <input
                      name="status"
                      maxLength={100}
                      placeholder="What are you up to?"
                      value={look.status || ''}
                      onChange={(e) => change({ status: e.currentTarget.value })}
                    />
                  </label>
                  <label>
                    About me
                    <span className="pc-length">{look.bio?.length || 0} / 320</span>
                    <textarea
                      name="bio"
                      maxLength={320}
                      placeholder="Tell friends a little about yourself"
                      value={look.bio || ''}
                      onChange={(e) => change({ bio: e.currentTarget.value })}
                    />
                  </label>
                </>
              )}
              {tab === 'Artwork' && <Artwork look={look} change={change} pick={pick} />}
              {tab === 'Frames' && <FrameOptions user={preview} change={change} />}
              {tab === 'Effects' && <EffectOptions user={preview} change={change} />}
              {tab === 'Entrance' && <EntranceOptions look={look} change={change} />}
            </fieldset>
            <input
              ref={file}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/gif,image/webp"
              onChange={(e) => {
                const selected = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                const field = key.current
                if (selected) void run(async () => change({ [field]: await readPhoto(selected) }))
              }}
            />
          </div>
          <footer>
            {problem || reset}
            <button type="button" className="pc-cancel" disabled={busy} onClick={() => toggleEdit(false)}>
              Cancel
            </button>
            <button className="primary" disabled={busy || !look.displayName?.trim()}>
              {busy && <LoaderCircle className="pc-loader" size={16} />}Save changes
            </button>
          </footer>
        </form>
      ) : (
        <div className="pc-view">
          <ProfileCard
            user={user}
            edit={own ? () => toggleEdit(true) : undefined}
            controls={
              <div className="pc-controls">
                {scopePicker}
                {close}
              </div>
            }
          >
            <div className="pc-actions">
              {children}
              {canGrant && (
                <button
                  type="button"
                  disabled={busy}
                  className="secondary pc-grant"
                  onClick={() => run(() => onGrant(!user.vip))}
                >
                  <Gem size={16} />
                  {user.vip ? 'Remove VIP' : 'Grant VIP'}
                </button>
              )}
            </div>
            {problem}
          </ProfileCard>
        </div>
      )}
    </dialog>
  )
}
