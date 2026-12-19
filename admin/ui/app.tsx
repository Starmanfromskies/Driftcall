import { Connection } from './Connection'
import { AppControl, NewRoleModal } from './AppControl'
import { createRoot } from 'react-dom/client'
import { useState, useEffect, type FormEvent } from 'react'
import {
  Users,
  Server,
  Layers,
  History,
  RefreshCw,
  LogOut,
  Download,
  ShieldCheck,
  ArrowRight,
  Plus,
  Search,
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Radio,
  Check,
  Copy,
  LockKeyhole,
  ChevronRight,
  SlidersHorizontal,
  Stethoscope,
} from 'lucide-react'
import { Clearwave } from '../../src/Clearwave'
import { RoleBadge } from '../../src/RoleBadge'
import {
  DEFAULT_ROLE_ID,
  type AppRole,
  type FeatureKey,
  type FeatureState,
  type RoleBadgeInfo,
} from '../../server/features.mjs'
import '@fontsource-variable/inter/index.css'
import './app.css'
type Data = Record<string, unknown>
declare global {
  interface Window {
    panel: { run: (name: string, body?: Data) => Promise<any>; status: (fn: (text: string) => void) => void }
  }
}
type Account = {
  id: number
  username: string
  displayName: string
  online: boolean
  suspended: number
  status: string
  sessions: number
  joined: number
  vip: number
  passUntil?: number
  bytes: number
  voice?: { voiceId: number }
  roleId?: string
  role?: RoleBadgeInfo | null
  featureOverrides?: Partial<Record<FeatureKey, FeatureState>>
}
type Group = {
  id: number
  owner: number
  name: string
  invite: string
  nodeId: number
  members: { userId: number; role: string; boosts: number }[]
  channels: { id: number; name: string; type: string }[]
}
type Machine = {
  id: number
  host?: string
  name: string
  online: boolean
  calls: number
  relay?: boolean
  turn?: boolean
  connections?: number
  updates: boolean
  enabled: number
  stats?: {
    rx: number
    tx: number
    memory: number
    ram: number
    disk: number
    free: number
    load: number
    cores: number
    uptime: number
  }
}
type DiagSummary = {
  id: number
  userId: number
  username?: string
  displayName?: string
  createdAt: number
  version: string
  platform: string
  trigger: string
  severity: 'healthy' | 'warning' | 'critical'
  summary: string
  findings: { code: string; severity: string; category?: string; title: string; detail: string }[]
  size?: number
}
type Dashboard = {
  owner: number
  legacy?: boolean
  users: Account[]
  servers: Group[]
  nodes: Machine[]
  roles?: AppRole[]
  diagnostics?: DiagSummary[]
  log: { id: number; at: number; actor: number; operation: string; target: string }[]
}
const bridge = window.panel
const pages = ['Accounts', 'Communities', 'Servers', 'APP', 'Lucid Diagnostic', 'Activity']
const icons = [Users, Layers, Server, SlidersHorizontal, Stethoscope, History]
const bytes = (v: number) =>
  v == null ? '—' : v >= 1e9 ? (v / 1e9).toFixed(2) + ' GB' : (v / 1e6).toFixed(1) + ' MB'
const date = (v: number) =>
  v ? new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
}
function Brand() {
  return (
    <div className="brand">
      <Clearwave size={34} />
      lucid <small>Admin</small>
    </div>
  )
}
function Input({
  label,
  name,
  type = 'text',
  value = '',
  optional = false,
  hint = '',
}: {
  label: string
  name: string
  type?: string
  value?: string | number
  optional?: boolean
  hint?: string
}) {
  return (
    <label>
      {label}
      <input
        required={!optional}
        autoComplete="off"
        type={type}
        name={name}
        defaultValue={value}
        placeholder={hint}
      />
    </label>
  )
}
function Meter({ label, value, total }: { label: string; value: number; total: number }) {
  return (
    <div className="meter">
      <div>
        {label}
        <b>
          {bytes(value)} / {bytes(total)}
        </b>
      </div>
      <progress value={value} max={total} />
    </div>
  )
}
function App() {
  const [info, about] = useState({ version: '', core: '' }),
    [data, load] = useState<Dashboard>(),
    [page, go] = useState(0),
    [chosen, pick] = useState(0)
  const [query, search] = useState(''),
    [filter, show] = useState('All'),
    [modal, open] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(''),
    [update, offer] = useState<{ version: string; size: number }>(),
    [notice, tell] = useState('')
  const [confirm, ask] = useState<{ title: string; body: Data; name: string }>()
  const [appFocusUser, setAppFocusUser] = useState<number>()
  const [diagDetail, setDiagDetail] = useState<any>(null)
  const [diagCopied, setDiagCopied] = useState(false)
  const [diagFilter, setDiagFilter] = useState<'all' | 'app' | 'network' | 'hardware'>('all')
  async function run(name: string, body?: Data, background = false) {
    if (busy) return
    if (!background) {
      wait('Working…')
      fail('')
      tell('')
    }
    try {
      const reply = await bridge.run(name, body)
      if (name === 'check') {
        offer(reply ?? undefined)
        if (!reply && !background) tell('Up to date.')
        return
      }
      if (reply?.upgraded) {
        load(undefined)
        tell('Core updated. Sign in again.')
      } else if (name === 'logout' || !reply) load(undefined)
      else load(reply)
      if (!background) {
        open('')
        ask(undefined)
        if (['manage', 'remote'].includes(name) && !reply?.upgraded) tell('Changes saved.')
      }
    } catch (e) {
      const message = (e as Error).message.split('Error: ').at(-1) ?? 'Operation failed.'
      if (/Please sign in again|current Lucid owner/.test(message)) {
        load(undefined)
        open('')
        ask(undefined)
      }
      if (!background || name !== 'check') fail(message)
    } finally {
      if (!background) wait('')
    }
  }
  useEffect(() => {
    bridge.status((value) => {
      if (/^Downloading \d+%$/.test(value)) wait(value)
      else window.dispatchEvent(new CustomEvent('lucid-progress', { detail: value }))
    })
    void bridge.run('info').then(about)
    void run('check', undefined, true)
  }, [])
  useEffect(() => {
    if (!data || data.legacy || busy || modal || confirm) return
    const timer = setInterval(() => void run('refresh', undefined, true), 20000)
    return () => clearInterval(timer)
  }, [data, busy, modal, confirm])
  function change(op: string, b: Data = {}, title?: string) {
    if (title) ask({ title, body: { op, ...b }, name: 'manage' })
    else void run('manage', { op, ...b })
  }
  function reset(index: number) {
    go(index)
    pick(0)
    setAppFocusUser(undefined)
    setDiagDetail(null)
    search('')
    show('All')
    fail('')
    tell('')
  }
  const status = (
    <>
      {(busy || error || notice) && (
        <div className={error ? 'alert' : 'notice'} role="status">
          {busy || error || notice}
        </div>
      )}
    </>
  )
  const version = (
    <button
      className="version"
      disabled={!!busy}
      onClick={() =>
        update
          ? ask({
              title:
                'Download ' +
                bytes(update.size) +
                ' for version ' +
                update.version +
                ' and restart Lucid Admin?',
              name: 'install',
              body: {},
            })
          : run('check')
      }
    >
      {update ? <Download /> : <RefreshCw />}
      {update ? 'Install ' + update.version + ' · ' + bytes(update.size) : 'Version ' + info.version}
    </button>
  )
  const users = data?.users ?? [],
    groups = data?.servers ?? [],
    nodes = data?.nodes ?? [],
    roles = data?.roles ?? []
  const name = (id: number) => users.find((u) => u.id === id)?.username ?? '#' + id
  const vip = (u: Account) => !!u.vip || u.id === data?.owner
  const list = users.filter(
    (u) =>
      (u.username + ' ' + u.displayName + ' ' + u.id).toLowerCase().includes(query.toLowerCase()) &&
      (filter === 'All' ||
        (filter === 'Online' && u.online) ||
        (filter === 'VIP' && (vip(u) || u.passUntil)) ||
        (filter === 'Suspended' && u.suspended)),
  )
  const u = list.find((a) => a.id === chosen) ?? list[0],
    g = groups.find((a) => a.id === chosen) ?? groups[0]
  const uid = u?.id,
    me = data?.owner === uid
  const groupOptions = groups.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name}
    </option>
  ))
  const add = (title: string) => {
    fail('')
    tell('')
    open(title)
  }
  function account() {
    if (!u) return <div className="empty">No matching accounts</div>
    const user = { userId: uid }
    const actions = (op: string, title: string, body: Data = {}) =>
      change(op, { ...user, ...body }, title + ' @' + u.username + '?')
    const other = groups.filter((s) => !s.members.some((m) => m.userId === uid))
    return (
      <section className="detail" key={uid}>
        <div className="identity">
          <div className="avatar">{u.displayName.slice(0, 1)}</div>
          <div>
            <h2>{u.displayName}</h2>
            <small>
              @{u.username} · ID {uid}
            </small>
          </div>
          {u.role && <RoleBadge role={u.role} compact forceShow />}
          {me && <em>Owner</em>}
        </div>
        <div className="facts">
          {[
            ['Joined', date(u.joined)],
            ['Sessions', u.sessions],
            ['Large files', bytes(u.bytes)],
          ].map(([a, b]) => (
            <div key={a}>
              {a}
              <strong>{b}</strong>
            </div>
          ))}
        </div>
        <form onSubmit={(e) => change('profile', { ...user, ...fields(e) })}>
          <Input name="displayName" label="Display name" value={u.displayName} />
          <Input name="status" label="Status" value={u.status} optional />
          <div className="row">
            <button className="primary">
              <Check />
              Save
            </button>
            <button type="button" onClick={() => actions('clearProfile', 'Reset all profiles for')}>
              Reset profiles
            </button>
          </div>
        </form>
        <h3>Access & benefits</h3>
        {u.passUntil && <p>VIP pass until {date(u.passUntil)}</p>}
        {roles.length > 0 && (
          <div className="row app-inline-role">
            <label>
              App role
              <select
                aria-label="Account role"
                disabled={!!busy}
                value={u.roleId ?? DEFAULT_ROLE_ID}
                onChange={(e) => change('userRole', { ...user, roleId: e.target.value })}
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.badgeEmoji ? r.badgeEmoji + ' ' : ''}
                    {r.name}
                    {r.isDefault ? ' (Default)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                setAppFocusUser(uid)
                go(3)
              }}
            >
              <SlidersHorizontal />
              Manage APP features
            </button>
          </div>
        )}
        <div className="row">
          {!me && (
            <button
              onClick={() =>
                actions('vip', u.vip ? 'Revoke VIP from' : 'Grant permanent VIP to', { vip: !u.vip })
              }
            >
              {u.vip ? 'Remove VIP' : 'Grant VIP'}
            </button>
          )}
          {!vip(u) && (
            <button
              onClick={() =>
                actions('pass', u.passUntil ? 'Revoke pass for' : 'Give a 14-day pass to', {
                  revoke: !!u.passUntil,
                })
              }
            >
              {u.passUntil ? 'Revoke pass' : '14-day pass'}
            </button>
          )}
          <button onClick={() => actions('unlock', 'Clear login lockout for')}>Unlock login</button>
          {u.voice && (
            <button onClick={() => actions('disconnect', 'Disconnect from voice for')}>End call</button>
          )}
          {!me && <button onClick={() => add('Reset password')}>Reset password</button>}
          <button onClick={() => actions('logout', 'End all sessions for', { self: data?.owner })}>
            Sign out all
          </button>
          {!me && (
            <button
              className="danger"
              onClick={() =>
                actions(
                  u.suspended ? 'resume' : 'suspend',
                  u.suspended ? 'Restore access for' : 'Suspend and sign out',
                )
              }
            >
              {u.suspended ? 'Restore' : 'Suspend'}
            </button>
          )}
        </div>
        <h3>Memberships</h3>
        {groups.map((s) => {
          const m = s.members.find((m) => m.userId === uid)
          if (!m) return null
          const b = { serverId: s.id },
            admin = m.role === 'admin'
          return (
            <div key={s.id} className="membership">
              <b>{s.name}</b> · {m.role} · {m.boosts} boosts
              <div className="row">
                {m.role !== 'owner' && (
                  <>
                    <button
                      onClick={() =>
                        actions('role', admin ? 'Demote' : 'Promote to admin', {
                          ...b,
                          role: admin ? 'member' : 'admin',
                        })
                      }
                    >
                      {admin ? 'Demote' : 'Promote'}
                    </button>
                    <button
                      onClick={() =>
                        actions(
                          'transfer',
                          'Transfer ownership of ' +
                            s.name +
                            (s.id === groups[0].id ? ' and Lucid Admin' : '') +
                            ' to',
                          b,
                        )
                      }
                    >
                      Transfer
                    </button>
                    <button
                      className="danger"
                      onClick={() => actions('kick', 'Kick from ' + s.name + ' and rotate invite for', b)}
                    >
                      Kick
                    </button>
                  </>
                )}
                <button onClick={() => actions('boost', 'Add boost to ' + s.name + ' from', b)}>Boost</button>
                {!!m.boosts && (
                  <button onClick={() => actions('boost', 'Remove boost from', { ...b, remove: true })}>
                    Unboost
                  </button>
                )}
                <button onClick={() => actions('clearProfile', 'Reset ' + s.name + ' profile for', b)}>
                  Reset look
                </button>
              </div>
            </div>
          )
        })}
        {!!other.length && (
          <form
            className="row"
            onSubmit={(e) =>
              actions('addMember', 'Add to community', { serverId: Number(fields(e).serverId) })
            }
          >
            <select aria-label="Community" name="serverId">
              {other.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button>Add member</button>
          </form>
        )}
      </section>
    )
  }
  function community() {
    if (!g) return null
    const b = { serverId: g.id }
    return (
      <section className="detail" key={g.id}>
        <h2>{g.name}</h2>
        <p>
          Owned by @{name(g.owner)} · {g.members.length} members
        </p>
        <form
          onSubmit={(e) => {
            const f = fields(e)
            change('editServer', { ...b, name: f.name, nodeId: Number(f.nodeId) })
          }}
        >
          <Input label="Community name" name="name" value={g.name} />
          <label>
            Preferred call server
            <select name="nodeId" defaultValue={g.nodeId}>
              <option value={-1}>Automatic</option>
              {nodes
                .filter((n) => !n.id || n.enabled)
                .map((n) => (
                  <option value={n.id} key={n.id}>
                    {n.name}
                  </option>
                ))}
            </select>
          </label>
          <button className="primary">Save changes</button>
        </form>
        <h3>Invitation</h3>
        <div className="row">
          <input aria-label="Invite code" readOnly value={g.invite} />
          <button onClick={() => change('invite', b, 'Invalidate this invite and create a new code?')}>
            Rotate
          </button>
        </div>
        <h3>Channels</h3>
        {g.channels.map((c) => (
          <div className="line" key={c.id}>
            {c.type === 'voice' ? <Radio /> : '#'} {c.name}
            <button
              className="danger"
              onClick={() =>
                change(
                  'deleteChannel',
                  { ...b, channelId: c.id },
                  'Delete ' + c.name + ' and all messages and files?',
                )
              }
            >
              Delete
            </button>
          </div>
        ))}
        <form className="row" onSubmit={(e) => change('createChannel', { ...b, ...fields(e) })}>
          <input aria-label="Channel name" required name="name" placeholder="Channel name" />
          <select name="type">
            <option>text</option>
            <option>voice</option>
          </select>
          <button>Add</button>
        </form>
        {groups[0].id !== g.id && (
          <button
            className="danger"
            onClick={() =>
              change(
                'deleteServer',
                b,
                'Permanently delete ' + g.name + ' and all channels, messages and attachments?',
              )
            }
          >
            Delete community
          </button>
        )}
      </section>
    )
  }
  function machine(n: Machine) {
    const s = n.stats,
      b = { nodeId: n.id }
    return (
      <section className="machine" key={n.id}>
        <div className="line">
          <div className="nodeIcon">
            <Server />
          </div>
          <div>
            <h2>{n.name}</h2>
            <small>{n.host ?? info.core}</small>
          </div>
          <span className={n.online ? 'good' : ''}>
            ● {n.id && !n.enabled ? 'Disabled' : n.online ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className="row badges">
          {!n.id && <em>Chat core</em>}
          {n.updates && <em>Update origin</em>}
          {!!n.id && n.relay && (
            <em>
              {n.turn ? 'Chat + media relay' : 'Chat relay'} · {n.connections ?? 0} links
            </em>
          )}
          <small>{n.calls} active rooms</small>
        </div>
        {s ? (
          <>
            <div className="traffic">
              <div>
                <ArrowDownLeft /> Received<strong>{bytes(s.rx)}</strong>
              </div>
              <div>
                <ArrowUpRight /> Sent<strong>{bytes(s.tx)}</strong>
              </div>
            </div>
            <Meter label="Memory" value={s.memory} total={s.ram} />
            <Meter label="Disk" value={s.disk - s.free} total={s.disk} />
            <p>
              Load {s.load.toFixed(2)} · {s.cores} CPUs · Up {Math.floor(s.uptime / 3600)}h
            </p>
          </>
        ) : (
          <p className="empty">Waiting for the server to report.</p>
        )}
        <div className="row">
          <button
            onClick={() => {
              pick(n.id)
              add('Publish update')
            }}
          >
            Publish update
          </button>
          <button
            onClick={() => {
              pick(n.id)
              add(n.id ? 'Upgrade relay' : 'Upgrade core')
            }}
          >
            {n.id ? 'Upgrade relay' : 'Upgrade core'}
          </button>
          {!n.updates && n.online && (
            <button
              onClick={() =>
                change(
                  'updates',
                  b,
                  'Use ' + n.name + ' for both update feeds? Publish the signed files there first.',
                )
              }
            >
              Use for updates
            </button>
          )}
          {!!n.id && (
            <>
              <button
                onClick={() => {
                  pick(n.id)
                  add('Rename server')
                }}
              >
                Rename
              </button>
              <button
                disabled={n.updates}
                onClick={() => change('nodeToggle', b, (n.enabled ? 'Disable ' : 'Enable ') + n.name + '?')}
              >
                {n.enabled ? 'Disable' : 'Enable'}
              </button>
              <button
                disabled={n.updates}
                className="danger"
                onClick={() =>
                  change(
                    'nodeRemove',
                    b,
                    'Remove ' + n.name + ' from Lucid? Its services will stay installed.',
                  )
                }
              >
                Remove
              </button>
            </>
          )}
        </div>
      </section>
    )
  }
  const boot = !!data?.legacy
  const form = modal || boot
  const publishing = modal === 'Publish update'
  const gateway = modal === 'Upgrade relay'
  const upgrade = boot || modal === 'Upgrade core'
  const ssh = modal === 'Add server' || upgrade || publishing || gateway
  const overlay = confirm || form
  return (
    <>
      {!data || boot ? (
        <main className="welcome">
          <div className="welcomeArt">
            <Brand />
            <div>
              <Clearwave size={155} />
              <h1>Lucid Admin</h1>
              <p>Accounts, communities and call servers.</p>
            </div>
            {version}
          </div>
          {!boot && (
            <form onSubmit={(e) => run('login', fields(e))}>
              <ShieldCheck size={32} />
              <h1>Owner sign-in</h1>
              <p>Use the account that owns your first Lucid community.</p>
              <Input label="Username" name="username" />
              <Input label="Password" name="password" type="password" />
              {!overlay && status}
              <button className="primary" disabled={!!busy}>
                Sign in <ArrowRight />
              </button>
              <small>
                <LockKeyhole />
                {info.core}
              </small>
            </form>
          )}
        </main>
      ) : (
        <div className="shell">
          <aside>
            <Brand />
            <nav>
              {pages.map((title, i) => {
                const Icon = icons[i]
                return (
                  <button key={title} className={i === page ? 'active' : ''} onClick={() => reset(i)}>
                    <Icon />
                    {title}
                  </button>
                )
              })}
            </nav>
            <div className="bottom">
              {version}
              <button onClick={() => run('logout')}>
                <LogOut /> Sign out
              </button>
              <small>
                <ShieldCheck />@{name(data.owner)}
              </small>
            </div>
          </aside>
          <main>
            <header>
              <div>
                <small>Lucid / Administration</small>
                <h1>{pages[page]}</h1>
              </div>
              <button disabled={!!busy} onClick={() => run('refresh')}>
                <RefreshCw />
                Refresh
              </button>
              {page < 3 && (
                <button
                  className="primary"
                  onClick={() => add(['New account', 'New community', 'Add server'][page])}
                >
                  <Plus />
                  {['New account', 'New community', 'Add server'][page]}
                </button>
              )}
            </header>
            {!overlay && status}
            {page === 0 && (
              <div className="summary">
                {[
                  [Users, 'Accounts', users.length],
                  [Activity, 'Online', users.filter((u) => u.online).length],
                  [Radio, 'In voice', users.filter((u) => u.voice).length],
                  [Server, 'Servers online', nodes.filter((n) => n.online).length],
                ].map(([Icon, label, n]: any) => (
                  <section key={label}>
                    <Icon />
                    <div>
                      {label}
                      <strong>{n}</strong>
                    </div>
                  </section>
                ))}
              </div>
            )}
            {page === 0 && (
              <div className="split">
                <section className="list">
                  <div className="tools">
                    <Search />
                    <input
                      placeholder="Search name or ID"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <select aria-label="Filter users" value={filter} onChange={(e) => show(e.target.value)}>
                      {['All', 'Online', 'VIP', 'Suspended'].map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  {list.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => {
                        pick(a.id)
                        tell('')
                        fail('')
                      }}
                      className={uid === a.id ? 'selected' : ''}
                    >
                      <div className="avatar">{a.displayName.slice(0, 1)}</div>
                      <div>
                        <b>{a.displayName}</b>
                        <small>@{a.username}</small>
                      </div>
                      {a.role && a.role.badgePlacement !== 'hidden' ? (
                        <RoleBadge role={a.role} compact forceShow />
                      ) : (
                        (vip(a) || a.passUntil) && <em>VIP</em>
                      )}
                      <span className={a.online ? 'good' : ''}>
                        {a.suspended ? 'Suspended' : a.online ? '● Online' : 'Offline'}
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
                </section>
                {account()}
              </div>
            )}
            {page === 1 && (
              <div className="split">
                <section className="list">
                  {groups.map((s) => (
                    <button key={s.id} onClick={() => pick(s.id)} className={s.id === g.id ? 'selected' : ''}>
                      <Layers />
                      {s.name}
                      <span>{s.members.length} members</span>
                    </button>
                  ))}
                </section>
                {community()}
              </div>
            )}
            {page === 2 && (
              <>
                <p>
                  Traffic covers all network interfaces except loopback since boot. Usage refreshes every 20
                  seconds.
                </p>
                <div className="grid">{nodes.map(machine)}</div>
              </>
            )}
            {page === 3 && (
              <AppControl
                roles={roles}
                supported={Array.isArray(data?.roles)}
                users={users}
                busy={busy}
                initialUserId={appFocusUser}
                onAction={(op, b, title) => change(op, b, title)}
                onOpenNewRole={() => add('New role')}
                onUpgradeCore={() => {
                  go(2)
                  add('Upgrade core')
                }}
              />
            )}
            {page === 4 && (() => {
              const catOf = (f: { code: string; category?: string }) =>
                f.category ||
                (f.code.startsWith('transport.') ||
                f.code.startsWith('viewer.') ||
                f.code === 'stream.bwe_bottleneck' ||
                f.code === 'stream.pli_storm' ||
                f.code === 'stream.sfu_paused'
                  ? 'network'
                  : f.code === 'stream.gpu_encode_disabled'
                    ? 'hardware'
                    : 'app')
              const catLabel = (cat: string) =>
                cat === 'network' ? 'Network / ISP' : cat === 'hardware' ? 'Hardware' : 'App'
              const allDiags = data.diagnostics ?? []
              const diagList =
                diagFilter === 'all'
                  ? allDiags
                  : allDiags.filter((d) => (d.findings ?? []).some((f) => catOf(f) === diagFilter))
              const selectedDiag = diagList.find((d) => d.id === chosen) ?? diagList[0]
              async function inspectDiag(reportId: number) {
                pick(reportId)
                setDiagDetail(null)
                try {
                  const res = await bridge.run('diagReport', { reportId })
                  setDiagDetail(res)
                } catch (e) {
                  fail((e as Error).message)
                }
              }
              return (
                <div className="split">
                  <section className="list">
                    <div className="diag-head">
                      <span>
                        {diagList.length} / {allDiags.length} reports
                      </span>
                      {allDiags.length > 0 && (
                        <button
                          type="button"
                          onClick={() => change('diagnosticsClear', {}, 'Clear all Lucid Diagnostic reports?')}
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                    <div className="diag-filters" role="group" aria-label="Filter reports by category">
                      {(
                        [
                          ['all', 'All'],
                          ['app', 'App Issues'],
                          ['network', 'Network / ISP'],
                          ['hardware', 'Hardware'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={diagFilter === key ? 'active' : ''}
                          onClick={() => setDiagFilter(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {diagList.map((d) => (
                      <button
                        key={d.id}
                        className={selectedDiag?.id === d.id ? 'selected' : ''}
                        onClick={() => void inspectDiag(d.id)}
                      >
                        <span className={'diag-dot ' + d.severity} />
                        <div>
                          <b>
                            #{d.id} · {d.displayName || d.username || 'User ' + d.userId}
                          </b>
                          <small>{d.summary}</small>
                        </div>
                        <small>{d.version}</small>
                        <ChevronRight />
                      </button>
                    ))}
                    {!diagList.length && (
                      <p className="diag-empty">
                        {allDiags.length
                          ? 'No Lucid Diagnostic reports match this category filter.'
                          : 'No Lucid Diagnostic reports yet. Reports sent from Lucid Settings → About (or auto-reported stream/voice issues) appear here.'}
                      </p>
                    )}
                  </section>
                  {selectedDiag && (
                    <section className="detail diag-detail">
                      <div className="diag-top">
                        <div>
                          <h2>
                            Report #{selectedDiag.id}{' '}
                            <span className={'diag-badge ' + selectedDiag.severity}>{selectedDiag.severity}</span>
                          </h2>
                          <small>
                            @{selectedDiag.username || selectedDiag.userId} · v{selectedDiag.version} ·{' '}
                            {selectedDiag.platform} · {selectedDiag.trigger} ·{' '}
                            {new Date(selectedDiag.createdAt).toLocaleString()}
                          </small>
                        </div>
                        <div className="diag-btns">
                          {diagDetail?.id !== selectedDiag.id && (
                            <button type="button" onClick={() => void inspectDiag(selectedDiag.id)}>
                              Load full telemetry
                            </button>
                          )}
                          <button
                            type="button"
                            className="primary"
                            onClick={async () => {
                              const full =
                                diagDetail?.id === selectedDiag.id
                                  ? diagDetail
                                  : await bridge.run('diagReport', { reportId: selectedDiag.id }).catch(() => selectedDiag)
                              if (full) setDiagDetail(full)
                              await navigator.clipboard?.writeText(JSON.stringify(full, null, 2)).catch(() => {})
                              setDiagCopied(true)
                              window.setTimeout(() => setDiagCopied(false), 1800)
                            }}
                          >
                            {diagCopied ? <Check /> : <Copy />}
                            {diagCopied ? 'Copied' : 'Copy JSON'}
                          </button>
                        </div>
                      </div>
                      <p>{selectedDiag.summary}</p>
                      {diagDetail?.id === selectedDiag.id && diagDetail.report?.env?.gpu?.vendor && (
                        <p className="diag-gpu">
                          GPU: {diagDetail.report.env.gpu.model || diagDetail.report.env.gpu.vendor}
                          {diagDetail.report.env.gpu.videoEncode
                            ? ` · Video encode: ${diagDetail.report.env.gpu.videoEncode}`
                            : ''}
                        </p>
                      )}
                      {selectedDiag.findings?.length > 0 && (
                        <div className="diag-findings">
                          {selectedDiag.findings.map((f, i) => {
                            const cat = catOf(f)
                            return (
                              <div key={f.code + i} className={'diag-finding ' + f.severity}>
                                <div className="diag-finding-head">
                                  <b>{f.title}</b>
                                  <span className={'diag-cat ' + cat}>{catLabel(cat)}</span>
                                </div>
                                <span>{f.detail}</span>
                              </div>
                            )
                          })}
                        </div>
                      )}
                      {diagDetail?.id === selectedDiag.id && (
                        <pre className="diag-json">{JSON.stringify(diagDetail.report, null, 2)}</pre>
                      )}
                    </section>
                  )}
                </div>
              )
            })()}
            {page === 5 && (
              <section className="log">
                <h2>Recent changes</h2>
                {data.log.map((r) => (
                  <div key={r.id}>
                    <small>{new Date(r.at).toLocaleString()}</small>
                    <b>@{name(r.actor)}</b>
                    <span>{r.operation}</span>
                    {r.target}
                  </div>
                ))}
                {!data.log.length && <p>No administrative changes yet.</p>}
              </section>
            )}
          </main>
        </div>
      )}
      {overlay && (
        <div className="overlay">
          <section
            role="dialog"
            aria-modal="true"
            key={modal}
            className={ssh ? 'ssh' : modal === 'New role' ? 'app-modal' : ''}
          >
            {ssh ? (
              <Connection
                boot={upgrade}
                gateway={gateway}
                publishing={publishing}
                initial={
                  upgrade
                    ? info.core
                    : publishing || gateway
                      ? (nodes.find((n) => n.id === chosen)?.host ?? info.core)
                      : ''
                }
                close={() => (boot ? run('logout') : open(''))}
                complete={(value) => {
                  load(value?.upgraded ? undefined : value)
                  open('')
                  fail('')
                  tell(value?.upgraded ? 'Core updated. Sign in again.' : '')
                }}
              />
            ) : confirm ? (
              <>
                <h2>{confirm.title}</h2>
                {status}
                <div className="row">
                  <button
                    disabled={!!busy}
                    onClick={() => {
                      ask(undefined)
                      fail('')
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    disabled={!!busy}
                    className="primary"
                    onClick={() => run(confirm.name, confirm.body)}
                  >
                    Confirm
                  </button>
                </div>
              </>
            ) : modal === 'New role' ? (
              <>
                <NewRoleModal
                  roles={roles}
                  busy={busy}
                  onCancel={() => open('')}
                  onCreate={(payload) => change('roleCreate', payload)}
                />
                {status}
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  const f = fields(e)
                  if (modal === 'New account') change('create', { ...f, serverId: Number(f.serverId) })
                  if (modal === 'New community') change('community', { ...f, userId: Number(f.userId) })
                  if (modal === 'Rename server') change('nodeRename', { ...f, nodeId: chosen })
                  if (modal === 'Reset password')
                    change(
                      'password',
                      { ...f, userId: uid },
                      'Reset the password and sign out @' + u.username + '?',
                    )
                }}
              >
                <h2>{boot ? 'Upgrade the Lucid core' : modal}</h2>
                {modal === 'New account' ? (
                  <>
                    <Input name="username" label="Username" />
                    <Input type="password" name="password" label="Initial password · 8+ characters" />
                    <label>
                      Community<select name="serverId">{groupOptions}</select>
                    </label>
                  </>
                ) : modal === 'Reset password' ? (
                  <Input name="password" type="password" label="New password · 8+ characters" />
                ) : (
                  <>
                    <Input name="name" label="Name" />
                    {modal === 'New community' && (
                      <label>
                        Owner
                        <select name="userId">
                          {users
                            .filter((a) => !a.suspended)
                            .map((a) => (
                              <option value={a.id} key={a.id}>
                                {a.username}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                  </>
                )}
                {status}
                <div className="row">
                  <button type="button" onClick={() => (boot ? run('logout') : open(''))}>
                    Cancel
                  </button>
                  <button className="primary" disabled={!!busy}>
                    Save
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
