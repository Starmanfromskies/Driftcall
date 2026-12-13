import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  ArrowDown,
  ArrowUp,
  AtSign,
  Check,
  CircleAlert,
  CornerUpLeft,
  Download,
  FileText,
  Hash,
  Image as ImageIcon,
  LoaderCircle,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Reply,
  Search,
  Smile,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { api } from './api'
import { Avatar } from './Avatar'
import './chat.css'

type User = { id: number; displayName: string; username: string }
type Message = {
  id: number
  userId: number
  text: string
  createdAt: number
  editedAt: number | null
  replyTo: number | null
  pinned: boolean
  file: { name: string; size: number } | null
  reactions: { emoji: string; userIds: number[] }[]
}
type Props = {
  channel: { id: number; name: string; type: string; topic?: string }
  users: User[]
  me: number
  canManage?: boolean
  membersOpen?: boolean
  onMembers?: () => void
  onInvite?: () => void
  onCall?: () => void
  onTyping: (channelId: number) => void
}

const emojis =
  '👍 ❤️ 😂 🔥 🎉 🙌 😭 🤔 👀 😎 🤝 🫡 💀 💯 🤣 🥳 🙏 👋 🤯 😅 😍 🥹 🫶 👏 💚 🤩 🥰 🤗 😴 🤫 😮 😬 🥲 👎 🚀 ✅ 🎮 🎧 🐈 🍕'.split(
    ' ',
  )
const time = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' })
const day = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.'
const fileSize = (n: number) =>
  n < 1024 ? n + ' B' : n < 1024 ** 2 ? Math.ceil(n / 1024) + ' KB' : (n / 1024 ** 2).toFixed(1) + ' MB'

function Icon({
  label,
  children,
  onClick,
  active,
  danger,
  disabled,
}: {
  label: string
  children: ReactNode
  onClick: () => void
  active?: boolean
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={'dc-icon' + (active ? ' dc-active' : '') + (danger ? ' dc-danger' : '')}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function EmojiPicker({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = panel.current!
    const tools = node.closest('.dc-tools')
    if (!tools) return
    const place = () => {
      const box = tools.getBoundingClientRect()
      const below = box.bottom + 5
      const top = below + node.offsetHeight < innerHeight ? below : box.top - node.offsetHeight - 5
      node.style.left = Math.max(6, box.right - node.offsetWidth) + 'px'
      node.style.top = Math.max(6, top) + 'px'
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [])
  useEffect(() => {
    const outside = (ev: PointerEvent) => {
      const target = ev.target as Element
      if (panel.current?.contains(target)) return
      if (panel.current?.parentElement?.contains(target.closest('[aria-label="Emoji"]'))) return
      onClose()
    }
    const escape = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === 'Escape') onClose()
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape)
    }
  }, [onClose])
  return (
    <div ref={panel} className="dc-picker" role="dialog" aria-label="Choose an emoji">
      {emojis.map((e) => (
        <button
          key={e}
          onClick={() => {
            onPick(e)
            onClose()
          }}
        >
          {e}
        </button>
      ))}
    </div>
  )
}

function Attachment({ message }: { message: Message }) {
  const file = message.file!
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')
  const image = /\.(png|jpe?g|gif|webp)$/i.exec(file.name)?.[1].toLowerCase().replace(/^jpg$/, 'jpeg')
  async function load(show: boolean) {
    if (busy) return
    if (show && preview) {
      setPreview('')
      return
    }
    setBusy(true)
    setError('')
    try {
      const { data } = await api<{ data: string }>('file', { messageId: message.id })
      if (show) setPreview('data:image/' + image + ';base64,' + data)
      else await window.drift.save(file.name, data)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="dc-file">
        {busy ? <LoaderCircle className="dc-spin" /> : <FileText />}
        <span>
          {file.name}
          <small>{fileSize(file.size)}</small>
        </span>
        {image && (
          <Icon
            label={preview ? 'Hide image' : 'Preview image'}
            active={!!preview}
            disabled={busy}
            onClick={() => load(true)}
          >
            <ImageIcon />
          </Icon>
        )}
        <Icon label="Save file" disabled={busy} onClick={() => load(false)}>
          <Download />
        </Icon>
      </div>
      {preview && (
        <img
          className="dc-preview"
          src={preview}
          alt={file.name}
          onError={() => {
            setPreview('')
            setError('Could not preview this file.')
          }}
        />
      )}
      {error && (
        <div role="alert" className="dc-error">
          {error}
        </div>
      )}
    </>
  )
}

// Parse links as text nodes. The desktop bridge opens web URLs in the default browser.
function richText(text: string) {
  return text
    .split(/(https?:\/\/[^\s<>"\u0000-\u001f]+|\*\*[^*\n]+\*\*|`[^`\n]+`|@[\p{L}\p{N}_.-]+)/giu)
    .map((part, i) => {
      if (i % 2 === 0) return part
      if (part.startsWith('@'))
        return (
          <span key={i} className="dc-mention">
            {part}
          </span>
        )
      if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
      if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>
      return (
        <button key={i} className="dc-link" onClick={() => window.drift.open(part)}>
          {part}
        </button>
      )
    })
}

type Mutation = 'delete' | 'react' | 'pin' | 'edit'
function Row({
  msg,
  user,
  parent,
  author,
  mine,
  canDelete,
  compact,
  refresh,
  reply,
}: {
  msg: Message
  user?: User
  parent?: Message
  author: (id: number) => string
  mine: number
  canDelete: boolean
  compact: boolean
  refresh: (id: number) => void
  reply: () => void
}) {
  const [mode, setMode] = useState<'edit' | 'react' | 'delete' | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function mutate(action: Mutation, extra?: object) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api(action, { messageId: msg.id, ...extra })
      setMode(null)
      refresh(msg.id)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const save = () => {
    if (draft.trim() || msg.file) void mutate('edit', { text: draft.trim() })
  }
  const stamp = <time title={new Date(msg.createdAt).toLocaleString('en')}>{time.format(msg.createdAt)}</time>
  return (
    <article className={'dc-row' + (compact ? ' dc-compact' : '') + (mode ? ' dc-selected' : '')}>
      <div className="dc-avatar">
        {compact ? (
          stamp
        ) : (
          <Avatar user={user ?? { id: msg.userId, displayName: 'Former member' }} size={36} />
        )}
      </div>
      <div className="dc-body">
        {msg.replyTo && (
          <div className="dc-quote">
            <CornerUpLeft size={13} />
            {parent ? (
              <>
                <b>{author(parent.userId)}</b>
                <span>{parent.text || parent.file?.name}</span>
              </>
            ) : (
              'Earlier message'
            )}
          </div>
        )}
        {!compact && (
          <div className="dc-by">
            <b title={user && '@' + user.username}>{author(msg.userId)}</b>
            {stamp}
            {msg.pinned && (
              <span>
                <Pin size={11} /> Pinned
              </span>
            )}
          </div>
        )}
        {mode === 'edit' ? (
          <div className="dc-edit">
            <textarea
              value={draft}
              maxLength={4000}
              autoFocus
              disabled={busy}
              onChange={(ev) => setDraft(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Escape') setMode(null)
                if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent.isComposing) {
                  ev.preventDefault()
                  save()
                }
              }}
            />
            <div className="dc-options">
              <button onClick={() => setMode(null)}>Cancel</button>
              <button disabled={busy || (!draft.trim() && !msg.file)} onClick={save}>
                <Check size={14} />
                Save
              </button>
            </div>
          </div>
        ) : (
          <div className="dc-text" dir="auto">
            {richText(msg.text)}
            {msg.editedAt && <small> (edited)</small>}
          </div>
        )}
        {msg.file && <Attachment message={msg} />}
        {msg.reactions.length > 0 && (
          <div className="dc-reactions">
            {msg.reactions.map(({ emoji, userIds }) => (
              <button
                key={emoji}
                disabled={busy}
                aria-pressed={userIds.includes(mine)}
                title={userIds.map(author).join(', ')}
                onClick={() => mutate('react', { emoji })}
              >
                {emoji}
                <span>{userIds.length}</span>
              </button>
            ))}
          </div>
        )}
        {mode === 'delete' && (
          <div className="dc-options">
            Delete this message?
            <button onClick={() => setMode(null)}>Cancel</button>
            <button disabled={busy} className="dc-danger" onClick={() => mutate('delete')}>
              Delete
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="dc-error">
            {error}
            <Icon label="Dismiss" onClick={() => setError('')}>
              <X />
            </Icon>
          </div>
        )}
      </div>
      {(!mode || mode === 'react') && (
        <div className="dc-tools">
          <Icon label="Add reaction" onClick={() => setMode('react')} disabled={busy}>
            <Smile />
          </Icon>
          <Icon label="Reply" onClick={reply}>
            <Reply />
          </Icon>
          <Icon
            label={msg.pinned ? 'Unpin' : 'Pin'}
            active={msg.pinned}
            disabled={busy}
            onClick={() => mutate('pin')}
          >
            {msg.pinned ? <PinOff /> : <Pin />}
          </Icon>
          {msg.userId === mine && (
            <Icon
              label="Edit"
              onClick={() => {
                setDraft(msg.text)
                setMode('edit')
              }}
            >
              <Pencil />
            </Icon>
          )}
          {canDelete && (
            <Icon label="Delete" danger onClick={() => setMode('delete')}>
              <Trash2 />
            </Icon>
          )}
          {mode === 'react' && (
            <EmojiPicker onPick={(emoji) => mutate('react', { emoji })} onClose={() => setMode(null)} />
          )}
        </div>
      )}
    </article>
  )
}

type FeedProps = Props & {
  search: string
  pinned: boolean
  reply: (message: Message) => void
  sent: number
}

const Feed = memo(function Feed({
  channel,
  users,
  me,
  canManage,
  search,
  pinned,
  reply,
  sent,
  onInvite,
}: FeedProps) {
  const [items, setItems] = useState<Message[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [unread, setUnread] = useState(false)
  const [away, setAway] = useState(false)
  const feed = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const previousHeight = useRef<number | null>(null)
  const last = useRef(0)
  const request = useRef<(id?: number, older?: boolean) => void>(() => {})
  const isDM = channel.type === 'dm'
  const filtered = !!search || pinned
  const markBottom = useCallback(() => {
    stick.current = true
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight
    setUnread(false)
    setAway(false)
  }, [])

  useEffect(() => {
    // Serialize pagination and live updates. Coalesce overlapping invalidations and
    // fetch far enough back to include changes to an earlier page.
    let dead = false
    let busy = false
    let older = false
    let pending = Infinity
    let current: Message[] = []
    const page = async (before?: number) =>
      (
        await api<{ messages: Message[] }>('messages', {
          channelId: channel.id,
          search: search || undefined,
          pinned,
          before,
        })
      ).messages
    async function run() {
      if (busy || dead) return
      busy = true
      try {
        while (!dead && (older || pending < Infinity)) {
          const appendHistory = older && current.length > 0
          const changed = pending
          older = false
          if (!appendHistory) pending = Infinity
          if (appendHistory) setLoading(true)
          const pageItems = await page(appendHistory ? current[0].id : undefined)
          if (dead) return
          let hasOlder = pageItems.length === 100
          if (appendHistory) {
            previousHeight.current = feed.current?.scrollHeight ?? null
            current = [...pageItems, ...current]
            setMore(hasOlder)
          } else {
            // Preserve a contiguous history even if >100 messages arrived offline.
            const target = Math.max(
              current[0]?.id ?? Infinity,
              Math.min(changed, current.at(-1)?.id ?? Infinity),
            )
            while (hasOlder && pageItems[0].id > target) {
              const earlier = await page(pageItems[0].id)
              if (dead) return
              hasOlder = earlier.length === 100
              pageItems.unshift(...earlier)
            }
            const keep = hasOlder ? current.filter((m) => m.id < pageItems[0].id) : []
            if (!keep.length) setMore(hasOlder)
            current = keep.concat(pageItems)
          }
          setError('')
          setItems(current)
          setLoading(false)
        }
      } catch (e) {
        if (!dead) {
          setError(errorText(e))
          setLoading(false)
        }
      } finally {
        busy = false
      }
    }
    request.current = (id = 0, loadMore = false) => {
      if (loadMore) older = true
      else pending = Math.min(pending, id)
      void run()
    }
    const event = (ev: Event) => {
      const msg = (ev as CustomEvent).detail
      if (msg.type === 'ready') request.current()
      if (msg.type === 'messages' && msg.channelId === channel.id) request.current(msg.messageId)
    }
    window.addEventListener('drift-event', event)
    request.current()
    return () => {
      dead = true
      window.removeEventListener('drift-event', event)
    }
  }, [channel.id, search, pinned])
  const previousSent = useRef(sent)
  useEffect(() => {
    if (sent !== previousSent.current) {
      previousSent.current = sent
      markBottom()
      request.current(sent)
    }
  }, [sent, markBottom])
  useLayoutEffect(() => {
    const node = feed.current!
    const newest = items.at(-1)?.id ?? 0
    if (previousHeight.current !== null) {
      node.scrollTop += node.scrollHeight - previousHeight.current
      previousHeight.current = null
      stick.current = node.scrollHeight - node.clientHeight - node.scrollTop < 50
      setAway(!stick.current)
    } else if (stick.current) markBottom()
    else if (newest > last.current) setUnread(true)
    last.current = newest
  }, [items, markBottom])
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (stick.current) markBottom()
    })
    observer.observe(feed.current!)
    return () => observer.disconnect()
  }, [markBottom])

  const byId = new Map(users.map((user) => [user.id, user]))
  const author = (id: number) => byId.get(id)?.displayName ?? 'Former member'
  const messages = new Map(items.map((m) => [m.id, m]))
  return (
    <div className="dc-feed-wrap">
      <div
        className="dc-feed"
        ref={feed}
        role="log"
        aria-label="Messages"
        onScroll={(ev) => {
          const node = ev.currentTarget
          stick.current = node.scrollHeight - node.scrollTop - node.clientHeight < 50
          if (stick.current) setUnread(false)
          setAway(!stick.current)
        }}
      >
        <div className="dc-history">
          {loading && (
            <div className="dc-loading">
              <LoaderCircle className="dc-spin" size={16} />
              Loading messages…
            </div>
          )}
          {more && !loading && (
            <button className="dc-older" onClick={() => request.current(0, true)}>
              Load earlier messages
            </button>
          )}
          {!loading && !error && !more && !filtered && (
            <div className="dc-intro">
              <div className="dc-emblem">{isDM ? <AtSign /> : <Hash />}</div>
              <h2>{isDM ? channel.name : 'Welcome to #' + channel.name}</h2>
              <p>
                {isDM
                  ? 'This is the beginning of your direct messages.'
                  : 'This is the start of the channel. Say hello, share a file or make plans.'}
              </p>
              {!isDM && onInvite && !items.length && (
                <button onClick={onInvite}>
                  <UserPlus size={16} /> Invite friends
                </button>
              )}
            </div>
          )}
          {!loading && !error && !items.length && filtered && (
            <div className="dc-empty">
              {pinned ? <Pin /> : <Search />}
              <strong>{pinned ? 'No pinned messages yet' : 'No messages found'}</strong>
              <span>{pinned ? 'Use the pin on a message to keep it here.' : 'Try a different search.'}</span>
            </div>
          )}
          {items.map((m, i) => {
            const prev = items[i - 1]
            const date = day.format(m.createdAt)
            const divider = !prev || date !== day.format(prev.createdAt)
            const compact =
              !divider &&
              !m.replyTo &&
              !m.pinned &&
              prev.userId === m.userId &&
              m.createdAt - prev.createdAt < 5 * 60_000
            return (
              <div key={m.id}>
                {divider && <div className="dc-day">{date}</div>}
                <Row
                  msg={m}
                  parent={m.replyTo ? messages.get(m.replyTo) : undefined}
                  author={author}
                  mine={me}
                  user={byId.get(m.userId)}
                  canDelete={me === m.userId || (!!canManage && !isDM)}
                  compact={compact}
                  refresh={(id) => request.current(id)}
                  reply={() => reply(m)}
                />
              </div>
            )
          })}
        </div>
      </div>
      {error && (
        <div role="alert" className="dc-error">
          <CircleAlert size={16} />
          {error}
          <button onClick={() => request.current()}>Retry</button>
        </div>
      )}
      {away && (
        <button className="dc-bottom" onClick={markBottom} title="Jump to latest">
          {unread ? 'New messages' : 'Latest'} <ArrowDown size={15} />
        </button>
      )}
    </div>
  )
})

function asBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read the selected file.'))
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
}

function Typing({ channelId, me, users }: { channelId: number; me: number; users: User[] }) {
  const [ids, setIds] = useState<number[]>([])
  useEffect(() => {
    const timers = new Map<number, number>()
    const event = (ev: Event) => {
      const { type, userId, channelId: id, action } = (ev as CustomEvent).detail
      if (id !== channelId || userId === me) return
      const clear = () => {
        timers.delete(userId)
        setIds([...timers.keys()])
      }
      if (type === 'typing') {
        clearTimeout(timers.get(userId))
        timers.set(userId, window.setTimeout(clear, 3500))
        setIds([...timers.keys()])
      } else if (type === 'messages' && action === 'send' && timers.has(userId)) {
        clearTimeout(timers.get(userId))
        clear()
      }
    }
    window.addEventListener('drift-event', event)
    return () => {
      window.removeEventListener('drift-event', event)
      timers.forEach((t) => clearTimeout(t))
    }
  }, [me, channelId])
  return (
    <div className="dc-typing" aria-live="polite">
      {ids.length > 0 && (
        <>
          <i />
          {ids.length > 2
            ? 'Several people'
            : ids.map((id) => users.find((u) => u.id === id)?.displayName || 'Someone').join(' and ')}
          {ids.length === 1 ? ' is typing…' : ' are typing…'}
        </>
      )}
    </div>
  )
}

const drafts = new Map<string, string>()

function Conversation(props: Props) {
  const { channel, users, onTyping, onMembers, membersOpen, onInvite, me } = props
  const draftKey = me + '/' + channel.id
  const [text, setText] = useState(() => drafts.get(draftKey) ?? '')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const [reply, setReply] = useState<Message | null>(null)
  const [emoji, setEmoji] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'pinned' | 'search' | null>(null)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const searchBox = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const lastTyped = useRef(0)
  const isDM = channel.type === 'dm'
  const canSend = !sending && !!(text.trim() || file)
  const startReply = useCallback(
    (message: Message) => {
      if (sending) return
      setReply(message)
      setFilter(null)
      input.current?.focus()
    },
    [sending],
  )

  function setDraft(value: string) {
    setText(value)
    if (value) drafts.set(draftKey, value)
    else drafts.delete(draftKey)
    if (value && Date.now() - lastTyped.current > 1800) {
      lastTyped.current = Date.now()
      onTyping(channel.id)
    }
  }
  function selectFile(next?: File) {
    if (!next || sending) return
    if (next.size > 8 * 1024 ** 2) {
      setError('Choose a file up to 8 MB.')
      return
    }
    if (!next.size) {
      setError('This file is empty. Choose another file.')
      return
    }
    setFile(next)
    setError('')
    input.current?.focus()
  }
  function insert(value: string) {
    const node = input.current!
    const start = node.selectionStart
    const next = text.slice(0, start) + value + text.slice(node.selectionEnd)
    if (next.length > 4000) return
    setDraft(next)
    node.focus()
    requestAnimationFrame(() => node.setSelectionRange(start + value.length, start + value.length))
  }

  async function send() {
    if (!canSend) return
    setSending(true)
    setError('')
    setEmoji(false)
    try {
      const attachment = file && { name: file.name, data: await asBase64(file) }
      const { message } = await api<{ message: Message }>('send', {
        channelId: channel.id,
        text: text.trim(),
        replyTo: reply?.id,
        file: attachment || undefined,
      })
      if (drafts.get(draftKey) === text) drafts.delete(draftKey)
      setText('')
      setFile(null)
      setReply(null)
      setFilter(null)
      setSent(message.id)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setSending(false)
      requestAnimationFrame(() => input.current?.focus())
    }
  }
  const keyDown = (ev: KeyboardEvent<HTMLTextAreaElement>) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent.isComposing) {
      ev.preventDefault()
      void send()
    } else if (ev.key === 'Escape') {
      if (emoji) setEmoji(false)
      else if (reply) setReply(null)
      else if (file) setFile(null)
    }
  }
  useLayoutEffect(() => {
    const node = input.current!
    node.style.height = 'auto'
    node.style.height = Math.min(132, node.scrollHeight) + 'px'
  }, [text])
  useEffect(() => {
    if (filter !== 'search') {
      setQuery('')
      setSearch('')
      return
    }
    const timer = setTimeout(() => setSearch(query.trim()), 250)
    return () => clearTimeout(timer)
  }, [filter, query])
  useEffect(() => {
    const find = (ev: globalThis.KeyboardEvent) => {
      if (ev.ctrlKey && ev.key === 'f') {
        ev.preventDefault()
        setFilter('search')
        searchBox.current?.select()
      }
    }
    window.addEventListener('keydown', find)
    return () => window.removeEventListener('keydown', find)
  }, [])

  const terms = filter === 'search' ? search : ''
  return (
    <section
      className="dc-chat"
      aria-label="Conversation"
      onDragOver={(ev) => {
        if (ev.dataTransfer.types.includes('Files')) {
          ev.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(ev) => {
        if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(ev) => {
        ev.preventDefault()
        setDragging(false)
        selectFile(ev.dataTransfer.files[0])
      }}
    >
      <header className="dc-header">
        {isDM ? <AtSign /> : <Hash />}
        <h1 title={channel.name}>
          {channel.name}
          {channel.topic && (
            <span className="dc-topic" title={channel.topic}>
              {channel.topic}
            </span>
          )}
        </h1>
        {isDM && props.onCall && (
          <Icon label="Start a voice call" onClick={props.onCall}>
            <Phone />
          </Icon>
        )}
        {!isDM && onInvite && (
          <Icon label="Invite friends" onClick={onInvite}>
            <UserPlus />
          </Icon>
        )}
        <Icon
          label="Pinned messages"
          active={filter === 'pinned'}
          onClick={() => setFilter(filter === 'pinned' ? null : 'pinned')}
        >
          <Pin />
        </Icon>
        <Icon
          label="Search messages (Ctrl+F)"
          active={filter === 'search'}
          onClick={() => setFilter(filter === 'search' ? null : 'search')}
        >
          <Search />
        </Icon>
        {!isDM && onMembers && (
          <Icon
            label={membersOpen ? 'Hide members' : 'Show members'}
            active={membersOpen}
            onClick={onMembers}
          >
            <Users />
          </Icon>
        )}
      </header>
      {filter && (
        <div className="dc-filter">
          {filter === 'pinned' ? (
            <>
              <Pin size={16} /> <b>Pinned messages</b>
            </>
          ) : (
            <>
              <Search size={16} />
              <input
                ref={searchBox}
                autoFocus
                placeholder="Search messages and files"
                value={query}
                maxLength={4000}
                onChange={(ev) => setQuery(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Escape') setFilter(null)
                }}
              />
            </>
          )}
          <Icon label="Close filter" onClick={() => setFilter(null)}>
            <X />
          </Icon>
        </div>
      )}
      <Feed
        key={filter === 'pinned' ? 'pins' : 'q:' + terms}
        {...props}
        sent={sent}
        search={terms}
        pinned={filter === 'pinned'}
        reply={startReply}
      />
      <div className="dc-composer">
        {error && (
          <div className="dc-error" role="alert">
            <CircleAlert size={16} />
            {error}
            <Icon label="Dismiss" onClick={() => setError('')}>
              <X />
            </Icon>
          </div>
        )}
        {reply && (
          <div className="dc-context">
            <Reply size={15} />
            <b>Replying to {users.find((u) => u.id === reply.userId)?.displayName ?? 'former member'}</b>
            <span>{reply.text || reply.file?.name}</span>
            <Icon label="Cancel reply" disabled={sending} onClick={() => setReply(null)}>
              <X />
            </Icon>
          </div>
        )}
        {file && (
          <div className="dc-context">
            <FileText size={16} />
            <span>{file.name}</span>
            {fileSize(file.size)}
            <Icon label="Remove file" disabled={sending} onClick={() => setFile(null)}>
              <X />
            </Icon>
          </div>
        )}
        <div className="dc-input-row">
          <input
            hidden
            ref={picker}
            type="file"
            onChange={(ev) => {
              selectFile(ev.target.files?.[0])
              ev.target.value = ''
            }}
          />
          <Icon label="Attach a file (up to 8 MB)" disabled={sending} onClick={() => picker.current?.click()}>
            <Paperclip />
          </Icon>
          <textarea
            rows={1}
            aria-label="Message"
            ref={input}
            value={text}
            readOnly={sending}
            dir="auto"
            maxLength={4000}
            placeholder={'Message ' + (isDM ? '@' : '#') + channel.name}
            onChange={(ev) => setDraft(ev.target.value)}
            onKeyDown={keyDown}
            onPaste={(ev) => {
              if (ev.clipboardData.files.length) {
                ev.preventDefault()
                selectFile(ev.clipboardData.files[0])
              }
            }}
          />
          {text.length > 3800 && <small>{4000 - text.length}</small>}
          <Icon label="Emoji" active={emoji} disabled={sending} onClick={() => setEmoji(!emoji)}>
            <Smile />
          </Icon>
          <button
            className="dc-send"
            title="Send (Enter)"
            aria-label="Send"
            disabled={!canSend}
            onClick={send}
          >
            {sending ? <LoaderCircle className="dc-spin" /> : <ArrowUp strokeWidth={2.5} />}
          </button>
          {emoji && <EmojiPicker onPick={insert} onClose={() => setEmoji(false)} />}
        </div>
      </div>
      <Typing channelId={channel.id} me={me} users={users} />
      {dragging && (
        <div className="dc-drop">
          <Paperclip />
          Drop a file to attach it
        </div>
      )}
    </section>
  )
}

export default function Chat(props: Props) {
  return <Conversation key={props.me + '/' + props.channel.id} {...props} />
}
