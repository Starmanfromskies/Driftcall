import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Minus, Square, X, ArrowRight, Download, RefreshCw, AudioLines, Eye, EyeOff } from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import './app.css'
import { api, setToken } from './api'
import Workspace from './Workspace'
const bridge = window.drift
function Art() {
  return (
    <section className="art">
      <div className="wordmark">
        <AudioLines size={42} strokeWidth={3} />
        Driftcall
      </div>
      <div className="headline">
        Your people.
        <br />
        <em>One call away.</em>
      </div>
      <svg className="ribbon" viewBox="0 0 640 440" preserveAspectRatio="none" aria-hidden>
        {Array.from({ length: 104 }, (_, n) => {
          const t = n / 103
          return (
            <path
              key={n}
              fill="none"
              stroke={n < 78 ? '#b5f369' : '#ddffb4'}
              opacity={0.32 + t * 0.61}
              strokeWidth={1.2}
              d={`M-12 ${240 + t * 170} C 112 ${260 - t * 298}, 149 ${65 + t * 446}, 318 ${155 + t * 151} S 496 ${92 - t * 215}, 670 ${220 + t * 138}`}
            />
          )
        })}
      </svg>
      <div className="art-bottom">
        <span /> Voice &nbsp; / &nbsp; Video &nbsp; / &nbsp; Live streams
      </div>
    </section>
  )
}
function Auth({ invite, login }: { invite: string; login: (token: string) => Promise<void> }) {
  const [newUser, mode] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [show, toggle] = useState(false)
  return (
    <main className="auth">
      <Art />
      <section className="access">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const fields = Object.fromEntries(new FormData(e.currentTarget))
            setError('')
            setBusy(true)
            try {
              await login((await api(newUser ? 'register' : 'login', fields)).token)
            } catch (e) {
              setError((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <h1>{newUser ? 'Create your account' : 'Welcome back'}</h1>
          <p>
            {newUser
              ? invite
                ? 'Set up your profile to start your first server.'
                : 'Enter the invite code your friend shared with you.'
              : 'Sign in to pick up where you left off.'}
          </p>
          <label>
            Username
            <input
              name="username"
              placeholder={newUser ? 'Choose a username' : 'Your username'}
              autoComplete="username"
              minLength={2}
              maxLength={32}
              required
            />
          </label>
          <label>
            Password
            <div className="pass">
              <input
                name="password"
                type={show ? 'text' : 'password'}
                placeholder={newUser ? 'At least 8 characters' : 'Your password'}
                autoComplete={newUser ? 'new-password' : 'current-password'}
                minLength={8}
                required
              />
              <button
                type="button"
                className="tool"
                aria-label="Show or hide password"
                onClick={() => toggle(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          {newUser &&
            (invite ? (
              <input type="hidden" name="invite" value={invite} />
            ) : (
              <label>
                Invite code
                <input name="invite" placeholder="Paste your code" autoComplete="off" required />
              </label>
            ))}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {busy ? 'Connecting…' : newUser ? 'Create account' : 'Sign in'}
            <ArrowRight size={18} />
          </button>
          <div className="swap">
            {newUser ? 'Already have an account?' : 'Got an invite?'}{' '}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                mode(!newUser)
                setError('')
              }}
            >
              {newUser ? 'Sign in' : 'Create account'}
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
export function App() {
  const [token, session] = useState(''),
    [version, setVersion] = useState(''),
    [invite, setInvite] = useState('')
  const [available, setAvailable] = useState<Awaited<ReturnType<typeof bridge.check>>>(null),
    [checking, setChecking] = useState(''),
    [progress, advance] = useState(-1)
  function clear() {
    setToken('')
    session('')
    void bridge.session('')
  }
  async function check(manual = true) {
    try {
      if (manual) setChecking('Checking…')
      const v = await bridge.check()
      setAvailable(v)
      setChecking(manual && !v ? 'Up to date' : '')
    } catch {
      if (manual) setChecking('Check failed. Try again.')
    }
  }
  useEffect(() => {
    bridge.init().then((info) => {
      setInvite(info.invite)
      setToken(info.token)
      session(info.token)
      setVersion(info.version)
      void check(false)
    })
    const stop = bridge.progress(advance)
    window.addEventListener('session-expired', clear)
    return () => {
      stop()
      window.removeEventListener('session-expired', clear)
    }
  }, [])
  return (
    <>
      <header className="titlebar">
        <AudioLines size={17} strokeWidth={3} />
        Driftcall
        <span className="stretch" />
        {available ? (
          <button
            className="update"
            disabled={progress >= 0}
            onClick={async () => {
              advance(0)
              try {
                await bridge.upgrade()
              } catch {
                advance(-1)
                setChecking('Download failed. Try again.')
              }
            }}
          >
            <Download size={14} />
            {progress < 0
              ? 'Install ' + available.version + ' & restart · ' + (available.size / 1_000_000).toFixed(1) + ' MB'
              : progress + '%'}
          </button>
        ) : (
          <button className="version" title="Check for updates" onClick={() => check()}>
            <RefreshCw size={12} />
            {checking || 'v' + version}
          </button>
        )}
        {available && checking && <small>{checking}</small>}
        {['min', 'max', 'close'].map((a, i) => (
          <button
            key={a}
            title={['Minimize', 'Maximize', 'Hide in system tray'][i]}
            onClick={() => bridge.chrome(a)}
          >
            {[<Minus />, <Square />, <X />][i]}
          </button>
        ))}
      </header>
      {version &&
        (token ? (
          <Workspace token={token} logout={clear} />
        ) : (
          <Auth
            invite={invite}
            login={async (t) => {
              await bridge.session(t)
              setToken(t)
              session(t)
              setInvite('')
            }}
          />
        ))}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
