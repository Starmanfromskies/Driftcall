import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  AudioLines,
  Check,
  Copy,
  Crown,
  Gem,
  Sparkles,
  Hash,
  Headphones,
  HeadphoneOff,
  LogOut,
  MessageCircle,
  Mic,
  MicOff,
  MonitorUp,
  PhoneCall,
  PhoneOff,
  Plus,
  Settings,
  Settings2,
  Shield,
  Signal,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import Chat from './Chat'
import Voice, { StandaloneSettings } from './Voice'
import { Avatar, DisplayName } from './Avatar'
import Profile from './Profile'
import MemberMenu, { type MemberAnchor } from './MemberMenu'
import ServerSettings, { voiceRates } from './ServerSettings'
import { Appearance, Boosts, useAppearance } from './Appearance'
import { api, ws } from './api'
import type { Channel, Panel, Server, State, Status, User } from './model'

function usersForServer(state: State, server?: Server) {
  if (!server) return state.users
  const overrides = new Map(server.members.map((m) => [m.userId, m.look]))
  return state.users.map((user) => {
    const look = overrides.get(user.id)
    return look ? { ...user, ...look } : user
  })
}

function Person({
  user,
  children,
  click,
  active,
  speaking,
  sub,
}: {
  user: User
  children?: ReactNode
  click: () => void
  active?: boolean
  speaking?: boolean
  sub?: string
}) {
  return (
    <button
      className={'person' + (active ? ' current' : '')}
      onClick={click}
      data-member-id={user.id}
      aria-haspopup="dialog"
    >
      <span className="portrait">
        <Avatar user={user} speaking={speaking} />
        <i className={user.online ? 'online' : ''} />
      </span>
      <span className="details">
        <b>
          <DisplayName user={user} />
        </b>
        <small>{sub || user.status || (user.online ? 'Online' : 'Offline')}</small>
      </span>
      {children}
    </button>
  )
}
function Badge({ n }: { n: number }) {
  return n ? <span className="badge">{n}</span> : null
}
const emptyStatus = { muted: true, deafened: false, sharing: false, connected: false }
export default function Workspace({ token, logout }: { token: string; logout: () => void }) {
  const [scope, setScope] = useState<'global' | 'server'>('global')
  const [profileServerId, setProfileServerId] = useState<number>()
  const [menu, setMenu] = useState<MemberAnchor>()
  const [volumes, setVolumes] = useState<Record<string, number>>({})
  const previousVolume = useRef<Record<string, number>>({})
  function volumeFor(identity: string, value: number) {
    if (value > 0) previousVolume.current[identity] = value
    setVolumes((old) => ({ ...old, [identity]: value }))
  }
  const appearance = useAppearance()
  const [started, setStarted] = useState(false)
  const [state, setState] = useState<State>(),
    [error, fail] = useState(''),
    [online, wire] = useState(false)
  const [serverId, switchServer] = useState<number>(),
    [channelId, switchChannel] = useState<number>()
  const [members, showMembers] = useState(true),
    [panel, modal] = useState<Panel | null>(null),
    [person, inspect] = useState<number>()
  const [busy, work] = useState(false),
    [copied, mark] = useState(false),
    [formError, invalid] = useState('')
  const [call, changeCall] = useState<{ channel: Channel; token: string }>(),
    [watch, focusCall] = useState(false)
  const [status, setStatus] = useState<Status>(emptyStatus),
    [pending, connecting] = useState(false)
  const [ping, setPing] = useState<number | null>(null)
  const [speakers, setSpeakers] = useState<string[]>([])
  const [audioOpen, showAudio] = useState(false)
  const [editingId, setEditingId] = useState<number>()
  const [counts, unread] = useState<Record<number, number>>({}),
    [ignored, ignore] = useState<number[]>([])
  const socket = useRef<WebSocket | null>(null),
    seq = useRef(0),
    joinSeq = useRef(0)
  const me = state?.users.find((u) => u.id === state.me)
  const server = serverId === undefined ? state?.servers[0] : state?.servers.find((s) => s.id === serverId)
  const callServer = state?.servers.find((s) => s.channels.some((c) => c.id === call?.channel.id))
  const edited = server?.channels.find((c) => c.id === editingId)
  const dms: Channel[] =
    state?.dms.map((d) => ({
      id: d.channelId,
      name: state.users.find((u) => u.id === d.userId)!.displayName,
      type: 'dm',
    })) || []
  const active = server
    ? server.channels.find((c) => c.id === channelId && c.type === 'text') || server.channels[0]
    : dms.find((d) => d.id === channelId)
  const liveChannel =
    call &&
    (state?.servers.flatMap((s) => s.channels).find((c) => c.id === call.channel.id) ??
      dms.find((d) => d.id === call.channel.id) ??
      call.channel)
  function isSpeaking(u: User) {
    return !!call && status.connected && speakers.includes(String(u.id)) && (u.id !== me?.id || !status.muted)
  }
  function audioSettings() {
    setMenu(undefined)
    modal(null)
    if (!call) showAudio(true)
    else {
      focusCall(true)
      window.dispatchEvent(new Event('voice-settings'))
    }
  }
  useEffect(() => {
    window.drift.trayState({
      signedIn: !!me,
      inCall: !!liveChannel,
      channelName: liveChannel?.name ?? '',
      muted: status.muted,
      deafened: status.deafened,
      sharing: status.sharing,
    })
  }, [me?.id, liveChannel?.id, liveChannel?.name, status])
  useEffect(
    () => () => {
      window.drift.trayState({
        signedIn: false,
        inCall: false,
        channelName: '',
        muted: true,
        deafened: false,
        sharing: false,
      })
    },
    [],
  )
  useEffect(
    () =>
      window.drift.onTrayAction((event) => {
        if (event === 'settings') return audioSettings()
        if (!call) return
        if (event === 'leave') return leave()
        if (event === 'show-call') {
          modal(null)
          focusCall(true)
          return
        }
        if (event === 'stop-share') {
          if (status.sharing) window.dispatchEvent(new Event('voice-share'))
          return
        }
        window.dispatchEvent(new Event('voice-' + event))
      }),
    [call, status.sharing],
  )
  const latest = useRef({ state, active, watch, call, status })
  latest.current = { state, active, watch, call, status }
  function send(data: unknown) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(data))
  }
  function presence() {
    const { call, status } = latest.current
    send({
      type: 'voice',
      channelId: status.connected && call ? call.channel.id : null,
      muted: status.muted,
      deafened: status.deafened,
      streaming: status.sharing,
    })
  }
  async function refresh() {
    const stamp = ++seq.current
    try {
      const next = await api<State>('state')
      if (stamp === seq.current) {
        setState(next)
        fail('')
      }
    } catch (e) {
      if (stamp === seq.current) fail((e as Error).message)
    }
  }
  useEffect(() => {
    let stopped = false,
      timer = 0
    function start() {
      const s = new WebSocket(ws + '/ws')
      socket.current = s
      s.onopen = () => s.send(JSON.stringify({ type: 'auth', token }))
      s.onmessage = (e) => {
        if (stopped) return
        const event = JSON.parse(e.data)
        if (event.type === 'ready') {
          wire(true)
          setStarted(true)
          presence()
        }
        if (event.type === 'state') void refresh()
        const { state, active, watch } = latest.current
        if (event.type === 'messages' && event.action === 'send' && event.userId !== state?.me) {
          if (watch || event.channelId !== active?.id)
            unread((n) => ({ ...n, [event.channelId]: (n[event.channelId] || 0) + 1 }))
          if (
            localStorage.silent !== 'true' &&
            localStorage.getItem('silent:' + state?.me + ':' + event.channelId) !== 'true'
          )
            window.drift.notify(
              'Driftcall',
              (state?.users.find((u) => u.id === event.userId)?.displayName || 'Someone') +
                ' sent a message.',
            )
        }
        window.dispatchEvent(new CustomEvent('drift-event', { detail: event }))
      }
      s.onclose = (e) => {
        if (stopped) return
        setStarted(true)
        wire(false)
        if (e.code === 4001) logout()
        else timer = window.setTimeout(start, 2800)
      }
    }
    void refresh()
    start()
    return () => {
      stopped = true
      clearTimeout(timer)
      socket.current?.close()
      seq.current++
    }
  }, [token])
  useEffect(() => {
    presence()
  }, [status, call])
  const incoming = dms.find(
    (d) =>
      d.id !== call?.channel.id &&
      !ignored.includes(d.id) &&
      state?.users.some((u) => u.id !== state.me && u.voiceId === d.id),
  )
  useEffect(() => {
    if (incoming && localStorage.silent !== 'true')
      window.drift.notify('Incoming call', incoming.name + ' is calling.')
  }, [incoming?.id])
  useEffect(() => {
    const id = active?.id
    if (id && !watch) unread((old) => (old[id] ? { ...old, [id]: 0 } : old))
  }, [active?.id, watch])
  useEffect(() => {
    if (!state) return
    if (
      call &&
      !state.servers.some((s) => s.channels.some((c) => c.id === call.channel.id)) &&
      !dms.some((d) => d.id === call.channel.id)
    )
      leave()
    ignore((ids) => ids.filter((id) => state.users.some((u) => u.voiceId === id && u.id !== state.me)))
  }, [state])
  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy && !document.querySelector('dialog[open]')) modal(null)
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [busy])
  useEffect(() => {
    function show(event: Event) {
      const uid = (event as CustomEvent<number>).detail
      if (!state?.users.some((u) => u.id === uid)) return
      open(state.me === uid ? 'profile' : 'user', uid)
    }
    window.addEventListener('drift-profile', show)
    return () => window.removeEventListener('drift-profile', show)
  }, [state, server?.id, watch, callServer?.id])
  function leave() {
    setMenu(undefined)
    if (call?.channel.type === 'dm') ignore((ids) => [...ids, call.channel.id])
    joinSeq.current++
    changeCall(undefined)
    setSpeakers([])
    setStatus(emptyStatus)
    focusCall(false)
    connecting(false)
  }
  async function join(channel: Channel) {
    const n = ++joinSeq.current
    if (call?.channel.id === channel.id && status.connected) {
      connecting(false)
      focusCall(true)
      return
    }
    connecting(true)
    try {
      const { token } = await api('voice', { channelId: channel.id })
      if (n !== joinSeq.current) return
      setStatus(emptyStatus)
      setSpeakers([])
      setVolumes({})
      previousVolume.current = {}
      changeCall({ channel, token })
      focusCall(true)
      fail('')
    } catch (e) {
      if (n === joinSeq.current) fail((e as Error).message)
    } finally {
      if (n === joinSeq.current) connecting(false)
    }
  }
  function navigate(sid: number, cid?: number) {
    setMenu(undefined)
    switchServer(sid)
    switchChannel(cid)
    joinSeq.current++
    connecting(false)
    focusCall(false)
  }
  function open(p: Panel, uid?: number, room: Server | null | undefined = watch ? callServer : server) {
    setMenu(undefined)
    if (p === 'profile' || p === 'user') {
      setProfileServerId(room?.id)
      setScope(room?.members.some((m) => m.userId === (uid ?? me?.id) && m.look) ? 'server' : 'global')
    }
    inspect(uid)
    modal(p)
    invalid('')
    mark(false)
  }
  if (!state || !me)
    return (
      <div className="loading">
        {error || 'Connecting to Driftcall…'}
        {error && (
          <>
            <button className="primary" onClick={refresh}>
              Retry
            </button>
            <button onClick={logout}>Sign out</button>
          </>
        )}
      </div>
    )
  const st = { ...state, users: usersForServer(state, server) },
    self = st.users.find((u) => u.id === me.id)!
  const profileRoom = state.servers.find((s) => s.id === profileServerId)
  const subjectId = panel === 'profile' ? self.id : person
  const subject = state.users.find((u) => u.id === subjectId)
  const member = profileRoom?.members.find((m) => m.userId === subjectId)
  const profileScope = member ? scope : 'global'
  const view = subject && profileScope === 'server' ? { ...subject, ...member?.look } : subject
  const user = (id: number) => st.users.find((u) => u.id === id)!
  const role = (id: number) => server?.members.find((m) => m.userId === id)?.role
  const owner = role(self.id) === 'owner',
    manager = owner || role(self.id) === 'admin'
  const target = person ? user(person) : undefined
  const menuRoom = state.servers.find((s) => s.id === menu?.serverId)
  const selected = menu && state.users.find((u) => u.id === menu.uid)
  const menuMember = menuRoom?.members.find((m) => m.userId === selected?.id)
  const inCall = !!(
    selected &&
    status.connected &&
    call &&
    (selected.voiceId === call.channel.id || menu?.row.closest('.vc-tile'))
  )
  function showMenu(e: React.MouseEvent | React.KeyboardEvent) {
    const row = (e.target as Element).closest<HTMLElement>('[data-member-id]')
    if (!row) return
    const uid = Number(row.dataset.memberId)
    if (!st.users.some((u) => u.id === uid)) return
    e.preventDefault()
    window.dispatchEvent(new Event('drift-close-expressions'))
    const rect = row.getBoundingClientRect()
    const keyboard = !('clientX' in e) || (e.clientX === 0 && e.clientY === 0)
    const source = row.closest('.vc-tile') ? callServer : server
    setMenu({
      uid,
      serverId: source?.id,
      row,
      x: keyboard ? rect.left + rect.width / 2 : e.clientX,
      y: keyboard ? rect.top + rect.height / 2 : e.clientY,
      keyboard,
    })
  }
  const sum = (list: Channel[]) => list.reduce((a, c) => a + (counts[c.id] || 0), 0)
  const ringing = incoming
  const panelTitle =
    panel &&
    {
      invite: 'Invite friends',
      new: 'Create a server',
      join: 'Join a server',
      profile: 'Your profile',
      settings: 'Settings',
      boost: 'Server boosts',
      friend: 'Add a friend',
      user: 'Profile',
      createChannel: 'Create a channel',
      editChannel: 'Channel settings',
      editServer: 'Server settings',
      kick: 'Remove member?',
      logout: 'Sign out?',
    }[panel]
  async function action(name: string, fields: Record<string, unknown> = {}) {
    if (busy) return
    work(true)
    invalid('')
    try {
      if (name === 'logout') {
        try {
          await api('logout')
        } finally {
          logout()
        }
        return
      }
      const data = await api(name, fields)
      await refresh()
      if (data.serverId) navigate(data.serverId)
      if (name === 'dm') navigate(0, data.channelId)
      if (name === 'createChannel' && fields.type === 'text') navigate(server!.id, data.channelId)
      modal(null)
    } catch (e) {
      if (panel) invalid((e as Error).message)
      else fail((e as Error).message)
    } finally {
      work(false)
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = Object.fromEntries(new FormData(e.currentTarget))
    if (panel === 'editChannel' && edited) {
      if (edited.type === 'text')
        localStorage.setItem('silent:' + self.id + ':' + edited.id, String(!!form.silentChannel))
      if (manager) {
        void action('editChannel', {
          channelId: edited.id,
          name: form.name,
          topic: form.topic,
          audioBitrate:
            edited.type === 'voice' &&
            Number(form.audioBitrate) !== (edited.usesServerBitrate ? 0 : edited.audioBitrate)
              ? Number(form.audioBitrate)
              : undefined,
        })
      } else modal(null)
      return
    }
    if (panel === 'settings' || panel === 'boost') return
    if (panel === 'invite') {
      void window.drift.copy(server!.invite).then(() => mark(true))
      return
    }
    if (!panel || panel === 'user') return
    void action(panel === 'new' ? 'createServer' : panel, {
      ...form,
      serverId: server?.id,
      userId: target?.id,
    })
  }
  function personButton(uid: number) {
    if (uid === self.id) open('profile')
    else open('user', uid)
  }
  function friendList(ids: number[], label: string) {
    return (
      ids.length > 0 && (
        <section>
          <h4>
            {label} · {ids.length}
          </h4>
          {ids.map((id) => (
            <Person key={id} user={user(id)} click={() => personButton(id)} sub={'@' + user(id).username}>
              {st.incoming.includes(id) ? (
                'Review'
              ) : st.outgoing.includes(id) ? (
                'Pending'
              ) : (
                <MessageCircle size={18} />
              )}
            </Person>
          ))}
        </section>
      )
    )
  }
  return (
    <div
      className="workspace"
      onContextMenu={showMenu}
      onKeyDown={(e) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) showMenu(e)
      }}
    >
      <nav className="rail">
        <button
          className={!server ? 'chosen' : ''}
          title="Friends and direct messages"
          onClick={() => navigate(0)}
        >
          <Users />
          <Badge n={sum(dms) + st.incoming.length} />
        </button>
        <hr />
        {st.servers.map((s) => (
          <button
            key={s.id}
            className={(s === server ? 'chosen' : '') + (s.boosts?.length ? ' boosted' : '')}
            title={s.name}
            onClick={() => navigate(s.id)}
          >
            {s.name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0])
              .join('')
              .toUpperCase()}
            <Badge n={sum(s.channels)} />
          </button>
        ))}
        <button title="Create or join a server" onClick={() => open('new')}>
          <Plus />
        </button>
      </nav>
      <aside className="sidebar">
        <div className="sidehead">
          <b title={server?.name} style={{ flex: 1 }}>
            {server?.name || 'Messages'}
          </b>
          {server && (
            <button
              type="button"
              className="tool"
              title="Server settings"
              aria-label="Server settings"
              onClick={() => {
                setEditingId(server.id)
                open('editServer')
              }}
            >
              <Settings />
            </button>
          )}
          {server && (
            <button
              type="button"
              className={'tool boost-icon' + (server.boosts?.length ? ' active' : '')}
              title="Server boosts"
              onClick={() => open('boost')}
            >
              <Gem />
            </button>
          )}
          <button
            className="tool"
            title={server ? 'Invite friends' : 'Add a friend'}
            onClick={() => open(server ? 'invite' : 'friend')}
          >
            <UserPlus />
          </button>
        </div>
        <div className="channels">
          {server ? (
            <>
              {(['text', 'voice'] as const).map((type) => (
                <section key={type}>
                  <h4>
                    {type} channels{' '}
                    {manager && (
                      <button
                        className="tool"
                        title={'Create ' + type + ' channel'}
                        onClick={() => open('createChannel', type === 'text' ? 1 : 2)}
                      >
                        <Plus />
                      </button>
                    )}
                  </h4>
                  {server.channels
                    .filter((c) => c.type === type)
                    .map((c) => (
                      <div key={c.id}>
                        <div className="channel-row">
                          <button
                            className={
                              'channel' + ((watch ? call?.channel.id : active?.id) === c.id ? ' current' : '')
                            }
                            onClick={() => (type === 'voice' ? join(c) : navigate(server.id, c.id))}
                            title={c.topic || c.name}
                          >
                            {type === 'voice' ? <Volume2 /> : <Hash />}
                            <span>{c.name}</span>
                            <Badge n={counts[c.id]} />
                          </button>
                          <button
                            className="tool channel-settings"
                            title={'Channel settings · ' + c.name}
                            onClick={() => {
                              setEditingId(c.id)
                              open('editChannel')
                            }}
                          >
                            <Settings />
                          </button>
                        </div>
                        {type === 'voice' &&
                          st.users
                            .filter((u) => u.voiceId === c.id)
                            .map((u) => (
                              <button
                                key={u.id}
                                className="speaker"
                                data-member-id={u.id}
                                aria-haspopup="dialog"
                                onClick={() => join(c)}
                                aria-label={isSpeaking(u) ? u.displayName + ' speaking' : u.displayName}
                              >
                                <Avatar
                                  user={u}
                                  size={22}
                                  speaking={call?.channel.id === c.id && isSpeaking(u)}
                                />
                                <DisplayName user={u} />
                                {u.streaming && <em>LIVE</em>}
                                {call?.channel.id === c.id && volumes[u.id] === 0 && (
                                  <VolumeX aria-label="Muted for you" />
                                )}
                                {u.deafened ? <HeadphoneOff /> : u.muted ? <MicOff /> : null}
                              </button>
                            ))}
                      </div>
                    ))}
                </section>
              ))}
            </>
          ) : (
            <>
              <button
                className={'channel' + (!active && !watch ? ' current' : '')}
                onClick={() => navigate(0)}
              >
                <Users />
                Friends
                <Badge n={st.incoming.length} />
              </button>
              <h4>Direct messages</h4>
              {st.dms.map((d) => (
                <Person
                  user={user(d.userId)}
                  speaking={isSpeaking(user(d.userId))}
                  key={d.channelId}
                  click={() => navigate(0, d.channelId)}
                  active={active?.id === d.channelId && !watch}
                >
                  <Badge n={counts[d.channelId]} />
                </Person>
              ))}
              {!dms.length && <p>Open a member’s profile to start a conversation.</p>}
            </>
          )}
        </div>
        {call && (
          <section className="dock">
            <div>
              <button className="dock-room" title={liveChannel?.name} onClick={() => focusCall(true)}>
                <AudioLines />
                <span>{liveChannel?.name}</span>
              </button>
              <span className="dock-ping" title="Voice server ping · Round-trip time">
                <Signal aria-hidden="true" />
                {status.connected && ping !== null ? ping : '—'} ms
              </span>
              <button className="tool danger" title="Leave call" onClick={leave}>
                <PhoneOff />
              </button>
            </div>
            <div>
              {[
                ['mute', status.muted ? <MicOff /> : <Mic />],
                ['deafen', status.deafened ? <HeadphoneOff /> : <Headphones />],
                ['share', <MonitorUp />],
              ].map(([event, icon], i) => (
                <button
                  key={i}
                  title={['Toggle microphone', 'Toggle deafen', 'Screen sharing'][i]}
                  onClick={() => {
                    if (i === 2) focusCall(true)
                    window.dispatchEvent(new Event('voice-' + event))
                  }}
                >
                  {icon}
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="self">
          <Person user={self} speaking={isSpeaking(self)} click={() => open('profile')} />
          <button className="tool" title="Microphone and speakers" onClick={audioSettings}>
            <Settings2 />
          </button>
          <button className="tool" title="Settings" onClick={() => open('settings')}>
            <Settings />
          </button>
        </div>
      </aside>
      <div className="body">
        {!online && started && <div className="strip">Reconnecting…</div>}
        {error && (
          <div className="strip">
            {error}
            <button
              onClick={() => {
                fail('')
                refresh()
              }}
            >
              Retry
            </button>
          </div>
        )}
        {pending && <div className="strip">Joining voice…</div>}
        {ringing && (
          <div className="strip">
            <PhoneCall size={17} />
            {ringing.name} is calling <button onClick={() => join(ringing)}>Join call</button>
            <button onClick={() => ignore((a) => [...a, ringing.id])}>Dismiss</button>
          </div>
        )}
        {call && (
          <Voice
            key={call.token}
            volumes={volumes}
            onVolume={volumeFor}
            users={usersForServer(state, callServer)}
            url={ws}
            token={call.token}
            channelName={liveChannel?.name ?? call.channel.name}
            topic={liveChannel?.topic}
            audioBitrate={liveChannel?.audioBitrate}
            serverStream={callServer?.quality?.stream}
            onSpeakers={setSpeakers}
            onLeave={leave}
            onStatus={setStatus}
            onPing={setPing}
            hidden={!watch}
          />
        )}
        {!watch &&
          (active ? (
            <Chat
              key={active.id}
              channel={active}
              users={st.users}
              me={self.id}
              canManage={manager}
              membersOpen={members}
              onMembers={() => showMembers(!members)}
              onInvite={() => open('invite')}
              onCall={() => join(active)}
              onTyping={(channelId) => send({ type: 'typing', channelId })}
            />
          ) : (
            <main className="friends">
              <div className="sidehead">
                Friends
                <button className="primary" onClick={() => open('friend')}>
                  <UserPlus size={16} />
                  Add a friend
                </button>
              </div>
              {friendList(st.incoming, 'Requests')}
              {friendList(st.friends, 'Friends')}
              {friendList(st.outgoing, 'Sent')}
              {!st.incoming.length && !st.friends.length && !st.outgoing.length && (
                <section>
                  <h2>Find your friends</h2>
                  <p>Add a friend by username or select a member in your server.</p>
                </section>
              )}
            </main>
          ))}
      </div>
      {server && members && !watch && (
        <aside className="roster">
          <div className="sidehead">Members · {server.members.length}</div>
          {[true, false].map((flag) => {
            const users = server.members.map((m) => user(m.userId)).filter((u) => u.online === flag)
            return (
              users.length > 0 && (
                <section key={String(flag)}>
                  <h4>
                    {flag ? 'Online' : 'Offline'} · {users.length}
                  </h4>
                  {users.map((u) => (
                    <Person key={u.id} user={u} speaking={isSpeaking(u)} click={() => personButton(u.id)}>
                      {server.boosts?.includes(u.id) && (
                        <Gem size={14} color="#f0aaff" aria-label="Server booster" />
                      )}
                      {role(u.id) === 'owner' ? (
                        <Crown color="#f9ce81" size={16} />
                      ) : role(u.id) === 'admin' ? (
                        <Shield size={16} />
                      ) : null}
                    </Person>
                  ))}
                </section>
              )
            )
          })}
        </aside>
      )}
      {menu && selected && (!menu.serverId || menuMember) && (
        <MemberMenu
          key={selected.id}
          anchor={menu}
          user={{ ...selected, ...menuMember?.look }}
          speaking={isSpeaking(selected)}
          state={st}
          role={menuMember?.role}
          canRemove={
            !!(
              server &&
              menuRoom === server &&
              manager &&
              menuMember &&
              menuMember.role !== 'owner' &&
              (owner || menuMember.role === 'member')
            )
          }
          volume={inCall && selected.id !== self.id ? (volumes[selected.id] ?? 100) : undefined}
          restore={previousVolume.current[selected.id] ?? 100}
          onVolume={(v) => volumeFor(String(selected.id), v)}
          close={() => setMenu(undefined)}
          onOpen={(p) => open(p, selected.id, menuRoom ?? null)}
          onAction={(name, fields) => {
            setMenu(undefined)
            void action(name, fields)
          }}
          audioSettings={audioSettings}
        />
      )}
      {audioOpen && <StandaloneSettings onClose={() => showAudio(false)} />}
      {(panel === 'profile' || panel === 'user') && view && (
        <Profile
          key={view.id}
          user={view}
          own={view.id === self.id}
          serverName={member ? profileRoom?.name : undefined}
          hasOverride={!!member?.look}
          scope={profileScope}
          onScope={setScope}
          onClose={() => modal(null)}
          canGrant={st.ownerId === self.id && view.id !== self.id}
          onGrant={async (vip) => {
            await api('vip', { userId: view.id, vip })
            await refresh()
          }}
          onSave={async (look) => {
            await api('profile', {
              ...look,
              scope: profileScope,
              reset: look === null,
              serverId: profileScope === 'server' ? profileRoom?.id : undefined,
            })
            await refresh()
          }}
        >
          {panel === 'profile' ? (
            <>
              <button type="button" className="secondary" onClick={() => open('settings')}>
                <Settings size={16} />
                Settings
              </button>
              {st.passUntil && <small>VIP until {new Date(st.passUntil).toLocaleDateString('en-US')}</small>}
              {st.canShare && (
                <small className="pass-info">
                  {3 - (st.passes?.length ?? 0)} of 3 VIP passes available. Open a friend's profile to share
                  one for 14 days.
                </small>
              )}
            </>
          ) : (
            target && (
              <>
                <button type="button" className="primary" onClick={() => action('dm', { userId: target.id })}>
                  Message
                </button>
                {!(st.friends.includes(target.id) || st.outgoing.includes(target.id)) && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => action('friend', { username: target.username })}
                  >
                    {st.incoming.includes(target.id) ? 'Accept request' : 'Add friend'}
                  </button>
                )}
                {[...st.friends, ...st.outgoing, ...st.incoming].includes(target.id) && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => action('unfriend', { userId: target.id })}
                  >
                    {st.incoming.includes(target.id)
                      ? 'Decline'
                      : st.outgoing.includes(target.id)
                        ? 'Cancel request'
                        : 'Remove friend'}
                  </button>
                )}
                {profileRoom === server && owner && role(target.id) && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      action('role', {
                        serverId: server!.id,
                        userId: target.id,
                        role: role(target.id) === 'admin' ? 'member' : 'admin',
                      })
                    }
                  >
                    {role(target.id) === 'admin' ? 'Remove admin role' : 'Make admin'}
                  </button>
                )}
                {profileRoom === server &&
                  manager &&
                  role(target.id) &&
                  (owner || role(target.id) === 'member') && (
                    <button
                      type="button"
                      className="secondary danger"
                      onClick={() => open('kick', target.id)}
                    >
                      Remove from server
                    </button>
                  )}

                {st.canShare &&
                  (st.passes?.some((p) => p.userId === target.id) ||
                    (st.friends.includes(target.id) && !target.vip)) && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => action('pass', { userId: target.id, revoke: !!target.vip })}
                    >
                      <Gem size={15} />
                      {target.vip ? 'Reclaim pass' : 'Give 14-day VIP pass'}
                    </button>
                  )}
                {formError && <p role="alert">{formError}</p>}
              </>
            )
          )}
        </Profile>
      )}
      {panel === 'editServer' && server && server.id === editingId && (
        <ServerSettings
          key={server.id}
          server={server}
          manager={manager}
          ping={status.connected && callServer?.id === server.id ? ping : null}
          busy={busy}
          error={formError}
          save={(fields) => void action('editServer', fields)}
          close={() => modal(null)}
        />
      )}
      {panel && panel !== 'profile' && panel !== 'user' && panel !== 'editServer' && (
        <div
          className="backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) modal(null)
          }}
        >
          <form
            className="panel"
            role="dialog"
            aria-modal
            aria-label={panelTitle || ''}
            key={panel}
            onSubmit={submit}
          >
            <div className="panelhead">
              <h2>{panelTitle}</h2>
              <button type="button" className="tool" disabled={busy} onClick={() => modal(null)}>
                <X />
              </button>
            </div>
            <fieldset disabled={busy}>
              {panel === 'invite' && server && (
                <>
                  <p>
                    Share this code with friends you want in <b>{server.name}</b>. They can use it when they
                    create an account or join a server.
                  </p>
                  <input readOnly value={server.invite} onClick={(e) => e.currentTarget.select()} />
                  <button className="primary">
                    {copied ? (
                      <>
                        <Check size={18} />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy size={18} />
                        Copy invite code
                      </>
                    )}
                  </button>
                </>
              )}
              {panel === 'new' && (
                <>
                  <label>
                    Server name
                    <input autoFocus name="name" required maxLength={48} placeholder="Friday night" />
                  </label>
                  <button className="primary">Create server</button>
                  <button type="button" className="secondary" onClick={() => open('join')}>
                    Join with an invite code
                  </button>
                </>
              )}
              {panel === 'join' && (
                <>
                  <label>
                    Invite code
                    <input name="invite" required autoFocus />
                  </label>
                  <button className="primary">Join server</button>
                </>
              )}
              {panel === 'createChannel' && (
                <>
                  <label>
                    Channel name
                    <input autoFocus name="name" required maxLength={48} />
                  </label>
                  <label>
                    Channel type
                    <select name="type" defaultValue={person === 2 ? 'voice' : 'text'}>
                      <option value="text">Text</option>
                      <option value="voice">Voice & video</option>
                    </select>
                  </label>
                  <button className="primary">Create channel</button>
                </>
              )}
              {panel === 'editChannel' && edited && (
                <>
                  <label>
                    Channel name
                    <input
                      autoFocus={manager}
                      name="name"
                      required
                      maxLength={48}
                      defaultValue={edited.name}
                      readOnly={!manager}
                    />
                  </label>
                  <label>
                    Topic
                    <input
                      name="topic"
                      maxLength={240}
                      placeholder={manager ? 'What is this channel for?' : 'No topic'}
                      defaultValue={edited.topic}
                      readOnly={!manager}
                    />
                  </label>
                  {edited.type === 'voice' ? (
                    <>
                      <label>
                        Voice bitrate
                        <select
                          name="audioBitrate"
                          disabled={!manager}
                          defaultValue={edited.usesServerBitrate ? 0 : edited.audioBitrate || 64}
                        >
                          <option value={0}>
                            Server default · {server?.quality?.audioBitrate ?? 64} kbps
                          </option>
                          {server &&
                            voiceRates(server).map((rate) => (
                              <option key={rate} value={rate}>
                                {rate} kbps
                              </option>
                            ))}
                        </select>
                      </label>
                      <p>Higher bitrates use more data for clearer voice.</p>
                    </>
                  ) : (
                    <label>
                      <input
                        name="silentChannel"
                        type="checkbox"
                        defaultChecked={
                          localStorage.getItem('silent:' + self.id + ':' + edited.id) === 'true'
                        }
                      />{' '}
                      Mute desktop alerts for this channel
                    </label>
                  )}
                  <button className="primary">
                    {manager || edited.type === 'text' ? 'Save changes' : 'Done'}
                  </button>
                  {edited.type === 'voice' && (
                    <button className="secondary" type="button" onClick={audioSettings}>
                      <Settings2 size={16} />
                      Microphone and speakers
                    </button>
                  )}
                </>
              )}
              {panel === 'boost' && server && (
                <Boosts
                  server={server}
                  state={st}
                  change={async (remove) => {
                    await api('boost', { serverId: server.id, remove })
                    await refresh()
                  }}
                />
              )}
              {panel === 'settings' && (
                <>
                  <button type="button" className="settings-person" onClick={() => open('profile')}>
                    <Avatar user={me} size={44} />
                    <span>
                      <b>
                        <DisplayName user={me} />
                      </b>
                      <small>View and edit profile</small>
                    </span>
                    <Sparkles size={17} />
                  </button>
                  <Appearance {...appearance} />
                  <label>
                    <input
                      type="checkbox"
                      defaultChecked={localStorage.silent === 'true'}
                      onChange={(e) => (localStorage.silent = String(e.currentTarget.checked))}
                    />{' '}
                    Mute desktop notifications
                  </label>
                  <button type="button" className="secondary" onClick={audioSettings}>
                    <Settings2 size={16} />
                    Voice &amp; video settings
                  </button>
                  <button type="button" className="secondary" onClick={() => open('logout')}>
                    <LogOut size={16} />
                    Sign out
                  </button>
                </>
              )}
              {panel === 'logout' && (
                <>
                  <p>You’ll need your username and password to sign back in.</p>
                  <button className="primary">Sign out</button>
                </>
              )}
              {panel === 'friend' && (
                <>
                  <label>
                    Username
                    <input name="username" required autoFocus placeholder="Enter their username" />
                  </label>
                  <button className="primary">Send friend request</button>
                </>
              )}
              {panel === 'kick' && (
                <>
                  <p>
                    Remove {target?.displayName} from {server?.name}? The current invite will be replaced.
                  </p>
                  <button className="primary">Remove member</button>
                </>
              )}
              {formError && <p role="alert">{formError}</p>}
            </fieldset>
          </form>
        </div>
      )}
    </div>
  )
}
