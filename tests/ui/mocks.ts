// Local preview only. Every request to the configured host is answered here; nothing leaves the PC.
import config from '../../desktop/host.json'
const host = 'https://' + config.host
const now = Date.now()
const look = (extra: Record<string, string>) => ({
  bio: 'Testing the new cosmetics.',
  pronouns: 'they/them',
  ...extra,
})
const state: any = {
  me: 1,
  ownerId: 1,
  nodes: [
    { id: 0, name: 'Core', online: true },
    { id: 1, name: 'Frankfurt', host: 'media.example.org', online: true },
    { id: 2, name: 'Offline node', host: 'spare.example.org', online: false },
  ],
  canShare: true,
  passes: [],
  users: [
    {
      id: 1,
      username: 'owner',
      displayName: 'Alex',
      status: 'Building things',
      vip: true,
      online: true,
      voiceId: null,
      streaming: false,
      muted: false,
      deafened: false,
      joined: now - 9e9,
      ...look({ accent: '#b5f369', color: '#294532' }),
    },
    {
      id: 2,
      username: 'mina',
      game: { name: 'Lucid Kart', since: Date.now() - 124000, total: 3000 },
      displayName: 'Mina',
      status: 'In game',
      vip: false,
      online: true,
      voiceId: 11,
      streaming: false,
      muted: false,
      deafened: false,
      ...look({ accent: '#79ddff', color: '#144d69' }),
    },
    {
      id: 3,
      username: 'arash',
      displayName: 'آرش',
      status: '',
      vip: false,
      online: true,
      voiceId: 11,
      streaming: true,
      muted: true,
      deafened: false,
      ...look({}),
    },
    {
      id: 4,
      username: 'kai',
      lastSeen: Date.now() - 3600000,
      displayName: 'Kai Storm',
      status: 'AFK',
      vip: false,
      online: false,
      voiceId: null,
      streaming: false,
      muted: false,
      deafened: false,
      ...look({}),
    },
    {
      id: 5,
      username: 'blocked.user',
      displayName: 'Blocked User',
      status: '',
      vip: false,
      online: true,
      voiceId: null,
      streaming: false,
      muted: false,
      deafened: false,
    },
  ],
  servers: [
    {
      id: 1,
      name: 'The Hangout',
      protected: true,
      invite: 'abc123',
      quality: { audioBitrate: 64, stream: null },
      boosts: [1],
      channels: [
        { id: 10, name: 'general', type: 'text', topic: 'Say hi', audioBitrate: 64 },
        { id: 12, name: 'clips', type: 'text', topic: '', audioBitrate: 64 },
        { id: 11, name: 'Lounge', type: 'voice', topic: '', audioBitrate: 64, usesServerBitrate: true },
      ],
      members: [
        { userId: 1, role: 'owner' },
        { userId: 2, role: 'admin' },
        { userId: 3, role: 'member' },
        { userId: 4, role: 'member' },
      ],
    },
    {
      id: 2,
      name: 'Raid Night',
      invite: 'def456',
      quality: { audioBitrate: 96, stream: null },
      boosts: [],
      channels: [
        { id: 20, name: 'general', type: 'text', topic: '', audioBitrate: 64 },
        { id: 21, name: 'Squad', type: 'voice', audioBitrate: 96, usesServerBitrate: true },
      ],
      members: [
        { userId: 1, role: 'owner' },
        { userId: 4, role: 'member' },
      ],
    },
  ],
  dms: [
    { userId: 2, channelId: 30 },
    { userId: 5, channelId: 31 },
  ],
  friends: [2, 4],
  incoming: [],
  outgoing: [],
  blocked: [5],
}
if (location.search === '?standard') state.users[0].vip = false
const messages = [
  {
    id: 1,
    channelId: 10,
    userId: 2,
    text: 'Who is up for a match tonight?',
    createdAt: now - 3e6,
    editedAt: null,
    pinned: false,
    replyTo: null,
    reactions: [{ emoji: '🔥', userIds: [1, 3] }],
    file: null,
  },
  {
    id: 2,
    channelId: 10,
    userId: 3,
    text: 'من هستم! **ready**',
    createdAt: now - 2e6,
    editedAt: null,
    pinned: false,
    replyTo: 1,
    reactions: [],
    file: null,
  },
  {
    id: 3,
    channelId: 10,
    userId: 1,
    text: 'Check https://example.com and `code`',
    createdAt: now - 1e6,
    editedAt: null,
    pinned: true,
    replyTo: null,
    reactions: [],
    file: null,
  },
]
;(window as any).__harness = { state, messages }
const realFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input)
  if (!url.startsWith(host)) return realFetch(input, init)
  const action = url.slice(host.length).replace('/api/', '')
  const body = init?.body ? JSON.parse(String(init.body)) : {}
  ;(window as any).__harness.calls = [...((window as any).__harness.calls || []), { action, body }]
  let result: any = {}
  if (action === 'state') result = state
  else if (action === 'messages') {
    if (location.search === '?intro') {
      await new Promise((resolve) => ((window as any).__harness.showMessages = resolve))
    }
    const matches = messages.filter(
      (m) =>
        m.channelId === body.channelId &&
        (!body.after || m.id > body.after) &&
        (!body.before || m.id < body.before) &&
        (!body.pinned || m.pinned) &&
        (!body.search || m.text.includes(body.search)),
    )
    result = { messages: body.after ? matches.slice(0, 100) : matches.slice(-100) }
  } else if (action === 'uploadPicture') {
    const id = 'mock-' + body.data.length
    ;(window as any).__harness.image = body.data
    result = { id }
  } else if (action === 'picture') result = { data: (window as any).__harness.image }
  else if (action === 'block')
    state.blocked = body.block
      ? [...state.blocked, body.userId]
      : state.blocked.filter((id: number) => id !== body.userId)
  else if (action === 'profile') {
    const me = body.scope === 'server' ? (state.servers[0].members[0].look ??= {}) : state.users[0]
    for (const [k, v] of Object.entries(body)) if (!['scope', 'serverId', 'reset'].includes(k)) me[k] = v
  } else if (action === 'voice') result = { token: 'fixture-' + body.channelId }
  return new Response(JSON.stringify(result), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}
class FakeSocket extends EventTarget {
  static OPEN = 1
  readyState = 0
  onopen: any = null
  onmessage: any = null
  onclose: any = null
  constructor() {
    super()
    ;(window as any).__harness.emit = (data: unknown) => this.onmessage?.({ data: JSON.stringify(data) })
    setTimeout(() => {
      this.readyState = 1
      this.onopen?.({})
    }, 30)
  }
  send(data: string) {
    if (JSON.parse(data).type === 'auth')
      setTimeout(() => this.onmessage?.({ data: JSON.stringify({ type: 'ready' }) }), 30)
  }
  close() {
    this.readyState = 3
  }
}
;(window as any).WebSocket = FakeSocket
let settings = { closeToTray: true, openAtLogin: false, startHidden: false }
;(window as any).drift = {
  route: async () =>
    location.search === '?linux'
      ? { via: 'gateway.example.org', reachable: true, ms: 31 }
      : { reachable: true },
  platform: location.search === '?linux' ? 'linux' : 'win32',
  expand:
    location.search === '?intro'
      ? async () => {
          ;(window as any).__harness.expanded = performance.now()
          await new Promise((resolve) => ((window as any).__harness.finishExpansion = resolve))
        }
      : undefined,
  probeNodes: async () => ({ [config.host]: 98, 'media.example.org': 37 }),
  init: async () => ({ version: '1.0.7', token: 'a'.repeat(43), invite: '' }),
  session: async () => {},
  copy: async () => {},
  sources: async () => [],
  select: async () => {},
  open: async (u: string) => {
    ;(window as any).__harness.opened = u
  },
  save: async () => true,
  check: async () => (window as any).__harness.update ?? null,
  upgrade: async () => {},
  chrome: () => {},
  tenor: () => {},
  onTenor: () => () => {},
  download: async () => {},
  icon: async (_png: string, art: unknown) => {
    ;(window as any).__harness.trayArt = art
  },
  transferProgress: () => () => {},
  trackGames: (value: unknown) => {
    ;(window as any).__harness.watchGames = value
  },
  onGame: (cb: unknown) => {
    ;(window as any).__harness.sample = cb
    return () => {
      delete (window as any).__harness.sample
    }
  },
  trayState: (s: unknown) => {
    ;(window as any).__harness.tray = s
  },
  onTrayAction: (cb: unknown) => {
    ;(window as any).__harness.trayAction = cb
    return () => {
      delete (window as any).__harness.trayAction
    }
  },
  notify: () => {},
  progress: () => () => {},
  appSettings: async () => settings,
  setAppSettings: async (c: any) => (settings = { ...settings, ...c }),
}
