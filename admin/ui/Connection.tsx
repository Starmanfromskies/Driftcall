import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, KeyRound, Radio, Terminal, Copy, ShieldCheck } from 'lucide-react'
type SavedSsh = {
  host: string
  port: number
  username: string
  method: string
  hasPassword: boolean
  hasSudo: boolean
  keyPath?: string
  savedAt?: number
}
type Props = {
  gateway?: boolean
  boot: boolean
  publishing: boolean
  initial: string
  close: () => void
  complete: (value: any) => void
}
function reason(e: unknown) {
  return (e as Error).message.split('Error: ').at(-1) ?? 'Operation failed.'
}
export function Connection({ gateway, boot, publishing, initial, close, complete }: Props) {
  const [host, setHost] = useState(initial),
    [port, setPort] = useState('22'),
    [portEdited, setPortEdited] = useState(false)
  const [user, setUser] = useState('root'),
    [method, setMethod] = useState('password'),
    [showGuide, guide] = useState(false)
  const [saveSsh, setSaveSsh] = useState(true)
  const [savedEntry, setSavedEntry] = useState<SavedSsh | null>(null)
  const [key, setKey] = useState<{ publicKey: string; filename: string }>(),
    [keyBusy, creating] = useState(false)
  const [phase, setPhase] = useState<'edit' | 'confirm' | 'running' | 'done'>('edit')
  const [error, setError] = useState(''),
    [log, logRows] = useState<{ time: string; text: string }[]>([])
  const form = useRef<HTMLFormElement>(null),
    pass = useRef<HTMLInputElement>(null),
    newPass = useRef<HTMLInputElement>(null)
  const feed = useRef<HTMLDivElement>(null)
  const [result, setResult] = useState<any>(),
    [copied, mark] = useState(false)
  const [mode, choose] = useState(gateway ? 'gateway' : boot ? 'upgrade' : publishing ? 'publish' : 'install')
  const [target, setTarget] = useState('')
  const media = !boot && !publishing && !gateway
  const editing = phase === 'edit'
  const running = phase === 'running'
  const command = key
    ? "umask 077\nmkdir -p ~/.ssh\nchmod 700 ~/.ssh\ntouch ~/.ssh/authorized_keys\nchmod 600 ~/.ssh/authorized_keys\ngrep -qxF '" +
      key.publicKey +
      "' ~/.ssh/authorized_keys || printf '\\n%s\\n' '" +
      key.publicKey +
      "' >> ~/.ssh/authorized_keys"
    : ''
  function line(text: string) {
    const time = new Date().toLocaleTimeString('en-GB')
    logRows((before) => [...before.slice(-99), { time, text }])
  }
  useEffect(() => {
    const append = (e: Event) => line((e as CustomEvent<string>).detail)
    window.addEventListener('lucid-progress', append)
    return () => window.removeEventListener('lucid-progress', append)
  }, [])
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [log])
  useEffect(() => {
    const trimmed = host.trim()
    if (!trimmed) {
      setSavedEntry(null)
      return
    }
    let cancelled = false
    const queryPort = portEdited ? Number(port) || 22 : undefined
    void window.panel
      .run('sshSaved', { host: trimmed, ...(queryPort ? { port: queryPort } : {}) })
      .then((res) => {
        if (cancelled) return
        const entry: SavedSsh | null = res?.entry ?? null
        setSavedEntry(entry)
        if (entry) {
          if (entry.username) setUser(entry.username)
          if (entry.method && ['password', 'file', 'paste'].includes(entry.method)) setMethod(entry.method)
          if (!portEdited && entry.port) setPort(String(entry.port))
        }
      })
      .catch(() => {
        if (!cancelled) setSavedEntry(null)
      })
    return () => {
      cancelled = true
    }
  }, [host, port, portEdited])
  async function forgetSavedSsh() {
    const trimmed = host.trim()
    if (!trimmed) return
    try {
      await window.panel.run('sshForget', { host: trimmed, port: Number(port) || 22 })
      setSavedEntry(null)
    } catch (e) {
      setError(reason(e))
    }
  }
  async function generate() {
    creating(true)
    setError('')
    mark(false)
    try {
      const passphrase = newPass.current!.value
      const pair = await window.panel.run('createKey', { passphrase })
      setKey(pair)
      setMethod('generated')
      newPass.current!.value = ''
      if (pass.current) pass.current.value = passphrase
    } catch (e) {
      setError(reason(e))
    } finally {
      creating(false)
    }
  }
  const hasMatchingSavedSecret = Boolean(
    savedEntry?.hasPassword &&
      ((method === 'password' && savedEntry.method === 'password') ||
        (method === 'file' && savedEntry.method === 'file')),
  )
  const hasSavedKeyFile = Boolean(method === 'file' && savedEntry?.method === 'file' && savedEntry.keyPath)
  async function start() {
    const b = Object.fromEntries(new FormData(form.current!))
    const rawPassword = String(b.password ?? '')
    setError('')
    logRows([])
    setPhase('running')
    try {
      const data = await window.panel.run('remote', {
        ...b,
        host: host.trim(),
        port: Number(port) || 22,
        username: user.trim(),
        mode,
        method,
        saveSsh,
        useSavedPassword: Boolean(!rawPassword && hasMatchingSavedSecret),
        useSavedKey: hasSavedKeyFile,
        ...(gateway ? { endpoint: initial } : {}),
      })
      form.current?.reset()
      if (pass.current) pass.current.value = ''
      setResult(data)
      setPhase('done')
      if (boot) line(data?.upgraded ? 'Core upgraded. Sign in again.' : 'Core upgraded and verified.')
    } catch (e) {
      const message = reason(e)
      setError(message)
      setPhase('edit')
      if (message.includes('SSH authentication failed')) {
        guide(true)
        if (pass.current) pass.current.value = ''
      }
      if (message.includes('Please sign in again') || message.includes('current Lucid owner'))
        complete(undefined)
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!editing || keyBusy) return
    setTarget(host.trim() || String(new FormData(e.currentTarget).get('host')))
    setPhase('confirm')
    setError('')
  }
  return (
    <div className="connection">
      <h2>
        <Radio />
        {gateway
          ? 'Upgrade relay'
          : boot
            ? 'Upgrade the Lucid core'
            : publishing
              ? 'Publish update'
              : 'Add server'}
      </h2>
      <div className="connectionBody">
        <form ref={form} onSubmit={submit} hidden={!editing} autoComplete="off">
          <p>
            {gateway
              ? 'Upgrade the gateway on ' +
                initial +
                '. Active connections through this gateway will reconnect. The existing LiveKit process stays running.'
              : boot
                ? 'The upgrade backs up the core and briefly restarts chat.'
                : publishing
                  ? 'Choose latest.json or admin-latest.json after confirmation. The account needs write access to the updates directory.'
                  : 'Ubuntu or Debian x64 · systemd 249+. Setup checks local ports and leaves existing services and firewall rules unchanged.'}
          </p>
          {media && (
            <>
              <label>
                Setup
                <select value={mode} onChange={(e) => choose(e.target.value)}>
                  <option value="install">Install on available ports</option>
                  <option value="attach">Register a prepared node</option>
                </select>
              </label>
              <div className="columns">
                <label>
                  Location name
                  <input name="name" required maxLength={48} placeholder="Frankfurt" />
                </label>
                <label>
                  Public domain or IPv4
                  <input name="endpoint" placeholder="Defaults to SSH host" />
                </label>
              </div>
            </>
          )}
          <div className="pair">
            <label>
              SSH host
              <input
                required
                name="host"
                value={host}
                onChange={(e) => {
                  setHost(e.target.value)
                  setPortEdited(false)
                }}
                placeholder="server.example.org"
              />
            </label>
            <label>
              Port
              <input
                type="number"
                name="port"
                required
                min={1}
                max={65535}
                value={port}
                onChange={(e) => {
                  setPort(e.target.value)
                  setPortEdited(true)
                }}
              />
            </label>
          </div>
          {savedEntry && (
            <div className="saved-ssh-banner">
              <span>
                <ShieldCheck size={16} />
                {savedEntry.method === 'file' && savedEntry.keyPath
                  ? 'Saved SSH key ready' + (savedEntry.hasPassword ? ' · passphrase saved' : '')
                  : savedEntry.hasPassword
                    ? 'Saved SSH password ready'
                    : 'Saved SSH profile ready'}
                {savedEntry.hasSudo ? ' · sudo saved' : ''}
              </span>
              <button type="button" onClick={forgetSavedSsh}>
                Forget saved SSH
              </button>
            </div>
          )}
          <div className="columns">
            <label>
              SSH user
              <input required name="username" value={user} onChange={(e) => setUser(e.target.value)} />
            </label>
            <label>
              Authentication
              <select
                value={method}
                onChange={(e) => {
                  setMethod(e.target.value)
                  if (pass.current) pass.current.value = ''
                }}
              >
                <option value="password">Password</option>
                <option value="file">Choose key file</option>
                <option value="paste">Paste private key</option>
                {key && <option value="generated">{key.filename}</option>}
              </select>
            </label>
          </div>
          {method === 'paste' && (
            <label>
              SSH private key
              <textarea
                className="secret"
                name="pasted"
                autoComplete="off"
                spellCheck={false}
                required
                rows={3}
                maxLength={65536}
                placeholder="Include the BEGIN and END lines"
              />
            </label>
          )}
          <label>
            {method === 'password' ? 'SSH password' : 'Key passphrase'}
            <input
              ref={pass}
              type="password"
              autoComplete="off"
              name="password"
              required={method === 'password' && !hasMatchingSavedSecret}
              placeholder={
                method === 'password'
                  ? hasMatchingSavedSecret
                    ? 'Leave blank to use saved password'
                    : 'Enter password'
                  : hasMatchingSavedSecret
                    ? 'Leave blank to use saved passphrase'
                    : 'Leave blank for an unencrypted key'
              }
            />
          </label>
          {user !== 'root' && !publishing && (
            <label>
              Sudo password
              <input
                name="sudo"
                type="password"
                autoComplete="off"
                placeholder={
                  savedEntry?.hasSudo ? 'Leave blank to use saved sudo password' : 'Leave blank for passwordless sudo'
                }
              />
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={saveSsh} onChange={(e) => setSaveSsh(e.target.checked)} />
            Save SSH credentials securely on this PC
          </label>
          <small>
            {saveSsh
              ? 'Credentials are encrypted with Windows DPAPI after a successful connection.'
              : 'Passwords and pasted keys are kept in memory for this connection only.'}
          </small>
          <div className="row">
            <button type="button" onClick={close} disabled={keyBusy}>
              Cancel
            </button>
            <button className="primary" disabled={keyBusy}>
              Continue
            </button>
          </div>
        </form>
        {!editing && (
          <div className="decision">
            <h3>
              {running
                ? 'Working on ' + target
                : phase === 'done'
                  ? 'Operation complete'
                  : 'Confirm connection'}
            </h3>
            {phase === 'confirm' && (
              <>
                <p>
                  {gateway
                    ? 'Back up and restart the gateway and media relay on ' + target + '?'
                    : boot
                      ? 'Back up data and restart the chat service on ' + target + '? Active users will briefly disconnect.'
                      : publishing
                        ? 'Select and publish a signed update on ' + target + '?'
                        : mode === 'attach'
                          ? 'Register the prepared installation on ' + target + '?'
                          : 'Install Lucid on ' +
                            target +
                            ' with automatic port selection and recovery? Existing services will be left alone.'}
                </p>
                <div className="row">
                  <button onClick={() => setPhase('edit')}>Back</button>
                  <button className="primary" onClick={start}>
                    Confirm
                  </button>
                </div>
              </>
            )}
            {running && <p>Keep this window open until the operation finishes.</p>}
            {phase === 'done' && (
              <>
                <p>
                  {media || gateway
                    ? 'Check the reported public ports in the host and provider firewalls. Keep local signaling private.'
                    : 'Review the activity log before closing.'}
                </p>
                <button className="primary" onClick={() => complete(result)}>
                  <Check />
                  Done
                </button>
              </>
            )}
          </div>
        )}
        <div className="journal">
          <h3>
            <Terminal />
            Installation log
          </h3>
          {error && (
            <div className="alert" role="alert">
              {error}
            </div>
          )}
          <div ref={feed} className="events" role="log" aria-live="polite">
            {!log.length && (
              <p>SSH verification, setup steps, assigned ports and health checks will appear here.</p>
            )}
            {log.map(({ time, text }, i) => (
              <div key={i}>
                <time>{time}</time>
                <span>{text}</span>
              </div>
            ))}
          </div>
          {editing && (
            <div className="guide">
              <button type="button" aria-expanded={showGuide} onClick={() => guide(!showGuide)}>
                <KeyRound />
                SSH key guide
              </button>
              {showGuide && (
                <>
                  <p>
                    1. If direct root login is disabled, use an existing SSH account with sudo access. Open
                    its shell in your provider’s console. Keep root login settings unchanged.
                  </p>
                  <p>
                    2. Generate an encrypted Ed25519 key on this PC. Choose a new file under your private .ssh
                    folder. Keep the private file here.
                  </p>
                  <label>
                    New key passphrase
                    <input
                      type="password"
                      autoComplete="off"
                      ref={newPass}
                      placeholder="At least 12 characters"
                    />
                  </label>
                  <button type="button" disabled={keyBusy} onClick={generate}>
                    {keyBusy ? 'Creating…' : 'Create key file'}
                  </button>
                  <p>
                    3. Run the following public-key command as the same Linux user. It appends the public key
                    once.
                  </p>
                  {key ? (
                    <>
                      <textarea aria-label="Public key command" readOnly value={command} rows={5} />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(command)
                            mark(true)
                          } catch {
                            setError('Select the public command and copy with Ctrl+C.')
                          }
                        }}
                      >
                        <Copy />
                        {copied ? 'Copied' : 'Copy command'}
                      </button>
                    </>
                  ) : (
                    <small>The command will appear here after key creation.</small>
                  )}
                  <p>
                    4. Enter that SSH user on the left. The new key is selected automatically. For an existing
                    key, choose its private file or paste it into the connection form. Enter the sudo password
                    if required.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
