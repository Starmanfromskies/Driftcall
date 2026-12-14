import { pauseOffscreen } from './cosmetics/motion'
import { useRef, useSyncExternalStore, useState, type CSSProperties } from 'react'
import { usePicture } from './pictures'
import { AvatarFrame } from './AvatarFrame'
import type { Look } from './model'
import { shownNameStyle } from './cosmetics/names'
import './avatar.css'
import './cosmetics/names.css'

const palette = ['#b5f369', '#9dd6fd', '#ffcf81', '#c9afff', '#ffada8', '#a2ede0']
type Identity = Look & { id: number; displayName: string; vip?: boolean }

// Freeze even uploaded GIFs and animated WebP files if Windows motion is reduced.
function subscribeMotion(callback: () => void) {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)')
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
const motion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function Picture({ picture, className }: { picture: string; className?: string }) {
  const src = usePicture(picture)
  const reduced = useSyncExternalStore(subscribeMotion, motion, () => false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, fail] = useState('')
  if (!src || src === failed) return null
  return (
    <>
      {reduced && <canvas className={className} ref={canvas} aria-hidden />}
      <img
        key={reduced ? 'static' : 'animated'}
        className={reduced ? undefined : className}
        hidden={reduced}
        alt=""
        draggable={false}
        src={src}
        onError={() => fail(src)}
        onLoad={({ currentTarget: img }) => {
          const el = canvas.current
          if (!reduced || !el) return
          const max = className === 'dc-face' ? 320 : 1200
          const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
          el.width = Math.max(1, Math.round(img.naturalWidth * scale))
          el.height = Math.max(1, Math.round(img.naturalHeight * scale))
          el.getContext('2d')?.drawImage(img, 0, 0, el.width, el.height)
        }}
      />
    </>
  )
}

// Keep dark custom colors legible in the member list and chat.
export function lightColor(value?: string) {
  if (!value || !/^#[a-f0-9]{6}$/i.test(value)) return '#b5f369'
  const rgb = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16))
  const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
  if (y >= 150) return value
  const factor = (150 - y) / (255 - y)
  return (
    '#' +
    rgb
      .map((c) =>
        Math.round(c + (255 - c) * factor)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

// The name stays one text node so Persian and Arabic letters keep joining. Layered styles draw their
// copies from `data-text` in pseudo-elements, which screen readers skip.
export function DisplayName({ user }: { user: Identity }) {
  return (
    <span
      ref={user.nameStyle ? pauseOffscreen : undefined}
      className="dc-display"
      data-style={shownNameStyle(user.nameStyle, user.vip)}
      data-text={user.displayName}
      style={{ '--dc-ink': lightColor(user.accent) } as CSSProperties}
      dir="auto"
    >
      {user.displayName}
    </span>
  )
}

export function Avatar({
  user,
  size = 34,
  speaking = false,
}: {
  user: Identity
  size?: number
  speaking?: boolean
}) {
  const decoration = user.decoration === 'royal' && !user.vip ? '' : user.decoration
  const shade = user.accent ? lightColor(user.accent) : palette[(user.id - 1) % palette.length]
  return (
    <span
      aria-hidden
      className={speaking ? 'avatar dc-avatar-face speaking' : 'avatar dc-avatar-face'}
      style={
        {
          '--dc-ink': shade,
          width: size,
          height: size,
          fontSize: size * 0.39,
          background: shade,
        } as CSSProperties
      }
    >
      {user.displayName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => Array.from(s)[0])
        .join('')
        .toUpperCase()}
      {user.avatar && <Picture picture={user.avatar} className="dc-face" />}
      {decoration && <AvatarFrame frame={decoration} compact={size <= 36} />}
    </span>
  )
}
