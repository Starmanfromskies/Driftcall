import { memo, useEffect, useRef } from 'react'
import { AtSign, Check, Headphones, MessageCircle, PhoneCall, PhoneOff, UserPlus, X } from 'lucide-react'
import { Avatar } from './Avatar'
import type { User } from './model'
import type { NotificationActionType, NotificationPayload } from './notifications'
import './notifications.css'

function KindIcon({ kind }: { kind: NotificationPayload['kind'] }) {
  if (kind === 'call') return <PhoneCall size={11} />
  if (kind === 'invite') return <Headphones size={11} />
  if (kind === 'mention') return <AtSign size={11} />
  if (kind === 'friend') return <UserPlus size={11} />
  return <MessageCircle size={11} />
}

const NotificationCard = memo(function NotificationCard({
  item,
  user,
  onAction,
}: {
  item: NotificationPayload
  user?: User
  onAction: (item: NotificationPayload, action: NotificationActionType) => void
}) {
  const remainingRef = useRef(item.durationMs ?? 0)
  const startedRef = useRef(Date.now())
  const timerRef = useRef<number | undefined>(undefined)
  const hoveredRef = useRef(false)
  const latestRef = useRef({ item, onAction })
  latestRef.current = { item, onAction }

  useEffect(() => {
    if (item.persistent || !item.durationMs) return
    remainingRef.current = item.durationMs
    const arm = (delay: number) => {
      window.clearTimeout(timerRef.current)
      startedRef.current = Date.now()
      timerRef.current = window.setTimeout(
        () => {
          latestRef.current.onAction(latestRef.current.item, 'dismiss')
        },
        Math.max(800, delay),
      )
    }
    if (!hoveredRef.current) arm(item.durationMs)
    return () => {
      window.clearTimeout(timerRef.current)
    }
  }, [item.id, item.createdAt, item.durationMs, item.persistent])

  function onMouseEnter() {
    if (item.persistent || !item.durationMs) return
    hoveredRef.current = true
    window.clearTimeout(timerRef.current)
    const elapsed = Date.now() - startedRef.current
    remainingRef.current = Math.max(1200, remainingRef.current - elapsed)
  }

  function onMouseLeave() {
    if (item.persistent || !item.durationMs) return
    hoveredRef.current = false
    startedRef.current = Date.now()
    timerRef.current = window.setTimeout(() => {
      latestRef.current.onAction(latestRef.current.item, 'dismiss')
    }, remainingRef.current)
  }

  const hasButtons = item.kind === 'call' || item.kind === 'invite' || item.kind === 'friend'
  const acceptAction: NotificationActionType =
    item.kind === 'call' ? 'answer' : item.kind === 'invite' ? 'join' : 'accept'
  const acceptLabel =
    item.acceptLabel || (item.kind === 'call' ? 'Answer' : item.kind === 'invite' ? 'Join voice' : 'Accept')
  const declineLabel = item.declineLabel || 'Decline'

  return (
    <div
      className={'ln-card' + (hasButtons ? '' : ' clickable')}
      data-kind={item.kind}
      data-notify-id={item.id}
      role={item.kind === 'call' ? 'alertdialog' : 'status'}
      aria-label={(item.badge ? item.badge + ' · ' : '') + item.title}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={!hasButtons ? () => onAction(item, 'open') : undefined}
    >
      <div className="ln-row">
        <div className="ln-avatar-wrap">
          {user ? (
            <div className="ln-avatar-ring">
              <Avatar user={user} size={42} />
            </div>
          ) : (
            <div
              className="ln-avatar-fallback"
              style={item.avatarColor ? { background: item.avatarColor } : undefined}
            >
              {item.avatarText || 'L'}
            </div>
          )}
          <span className="ln-kind-dot" aria-hidden>
            <KindIcon kind={item.kind} />
          </span>
        </div>

        <div className="ln-content">
          <div className="ln-meta">
            <span className="ln-badge">{item.badge || item.kind}</span>
            <span className="ln-brand">Lucid</span>
          </div>
          <div className="ln-title" dir="auto">
            {item.title}
          </div>
          {item.subtitle && (
            <div className="ln-subtitle" dir="auto">
              {item.subtitle}
            </div>
          )}
          {item.body && (
            <div className="ln-body" dir="auto">
              {item.body}
            </div>
          )}
        </div>

        {!item.persistent && (
          <button
            type="button"
            className="ln-close"
            title="Dismiss"
            aria-label="Dismiss notification"
            onClick={(e) => {
              e.stopPropagation()
              onAction(item, 'dismiss')
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {hasButtons && (
        <div className="ln-actions">
          <button
            type="button"
            className="ln-btn accept"
            onClick={(e) => {
              e.stopPropagation()
              onAction(item, acceptAction)
            }}
          >
            {item.kind === 'call' ? (
              <PhoneCall size={14} />
            ) : item.kind === 'invite' ? (
              <Headphones size={14} />
            ) : (
              <Check size={14} />
            )}
            {acceptLabel}
          </button>
          <button
            type="button"
            className={'ln-btn ' + (item.kind === 'call' ? 'decline' : 'secondary')}
            onClick={(e) => {
              e.stopPropagation()
              onAction(item, 'decline')
            }}
          >
            {item.kind === 'call' ? <PhoneOff size={14} /> : <X size={14} />}
            {declineLabel}
          </button>
        </div>
      )}

      {!item.persistent && !!item.durationMs && (
        <span
          key={item.id + '-' + item.createdAt}
          className="ln-progress"
          style={{ animationDuration: item.durationMs + 'ms' }}
          aria-hidden
        />
      )}
    </div>
  )
})

export function NotificationStack({
  items,
  users,
  onAction,
}: {
  items: NotificationPayload[]
  users: Map<number, User>
  onAction: (item: NotificationPayload, action: NotificationActionType) => void
}) {
  if (!items.length) return null
  return (
    <section className="ln-stack" aria-label="Notifications" aria-live="polite">
      {items.map((item) => (
        <NotificationCard
          key={item.id}
          item={item}
          user={item.userId != null ? users.get(item.userId) : undefined}
          onAction={onAction}
        />
      ))}
    </section>
  )
}
