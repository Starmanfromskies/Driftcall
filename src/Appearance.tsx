import { useState, useEffect, type CSSProperties } from 'react'
import { Check, Gem, RotateCcw } from 'lucide-react'
import { lightColor } from './Avatar'
import type { Server, State } from './model'
import { isFeatureEnabled, type FeatureMap } from '../server/features.mjs'
import { FeatureGuard, useFeature } from './FeatureGate'
import './appearance.css'
import { iconImage, trayIcons } from './wave'
const themes = [
  ['Lucid', '#b5f369', '#141519'],
  ['Lagoon', '#7af2e1', '#0e252a'],
  ['Violet', '#c7a6ff', '#211931'],
  ['Glacier', '#93daff', '#101e30'],
  ['Ember', '#ff966f', '#2a1c1c'],
  ['Rose', '#ffafd3', '#2d1927'],
  ['Aurora', '#99fec3', '#10251f'],
  ['Sky', '#97baff', '#121d3b'],
  ['Saffron', '#ffd878', '#292118'],
  ['Cherry', '#ff9297', '#301722'],
  ['Lilac', '#ddb4ff', '#25182c'],
  ['Seafoam', '#6edbd7', '#0e2224'],
  ['Midnight', '#aeabff', '#101025'],
  ['Lemon', '#f5f67f', '#222417'],
  ['Orchid', '#ff99ee', '#2a132d'],
  ['Plum', '#d790fe', '#271936'],
  ['Apricot', '#ffbd98', '#2e201b'],
  ['Meadow', '#9ee983', '#152619'],
  ['Slate', '#cad7e2', '#20242c'],
  ['Ink', '#ffffff', '#060609'],
  ['Honey', '#efbd69', '#241f16'],
  ['Ocean', '#65c5ff', '#081c2e'],
  ['Peach', '#ffa4a0', '#291e24'],
  ['Quartz', '#e1e2ff', '#242334'],
]
const icons = ['Clearwave', 'Lagoon', 'Violet', 'Glacier', 'Ember', 'Rose']
const endColor = (i: number) => themes[i ? 1 + (i % 5) : 0][1]
const images = icons.map((_, i) => (i ? iconImage(themes[i][1], 128, undefined, endColor(i)) : ''))
const defaultIcon = new URL('../desktop/icon.png', import.meta.url).href
export function useAppearance(features?: Partial<FeatureMap>) {
  const [custom, setCustom] = useState<string>(() =>
    /^#[\da-f]{6},#[\da-f]{6}$/i.test(localStorage.tint || '') ? localStorage.tint : '',
  )
  const [theme, selectTheme] = useState(() =>
    themes[Number(localStorage.theme)] ? Number(localStorage.theme) : 0,
  )
  const [icon, selectIcon] = useState(() =>
    icons[Number(localStorage.icon)] ? Number(localStorage.icon) : 0,
  )
  const allowThemes = isFeatureEnabled(features, 'app.themes')
  const allowCustom = isFeatureEnabled(features, 'app.customColors')
  const allowIcon = isFeatureEnabled(features, 'app.customIcon')
  useEffect(() => {
    localStorage.theme = String(theme)
    const root = document.documentElement
    localStorage.tint = custom
    const activeTheme = allowThemes ? theme : 0
    const activeCustom = allowCustom ? custom : ''
    const [accent, tone] = activeCustom.split(',')
    root.style.setProperty('--green', activeCustom ? lightColor(accent) : themes[activeTheme][1])
    root.style.setProperty(
      '--tone',
      activeCustom ? 'color-mix(in srgb,' + tone + ' 40%,#070811)' : themes[activeTheme][2],
    )
    root.toggleAttribute('data-tinted', !!activeTheme || !!activeCustom)
  }, [theme, custom, allowThemes, allowCustom])
  useEffect(() => {
    localStorage.icon = String(icon)
    const activeIcon = allowIcon ? icon : 0
    void window.drift.icon(images[activeIcon], trayIcons(themes[activeIcon][1], endColor(activeIcon)))
  }, [icon, allowIcon])
  return { theme, selectTheme, icon, selectIcon, custom, setCustom }
}
// The full appearance section of the settings page, with a live preview of the
// current colors and a small window preview for every theme.
export function AppearancePage({
  theme,
  selectTheme,
  icon,
  selectIcon,
  custom,
  setCustom,
}: ReturnType<typeof useAppearance>) {
  const colors = custom ? custom.split(',') : themes[theme].slice(1)
  return (
    <div className="ap-page">
      <div className="ap-preview" aria-hidden>
        <div className="ap-p-bar">
          <i />
          <span />
        </div>
        <div className="ap-p-body">
          <div className="ap-p-rail">
            <b className="on" />
            <b />
            <b />
          </div>
          <div className="ap-p-side">
            <i className="ap-p-title" />
            <span className="on" />
            <span />
            <span />
            <span />
            <div className="ap-p-dock">
              <i />
            </div>
          </div>
          <div className="ap-p-chat">
            {[62, 44, 70].map((width, n) => (
              <div className="ap-p-message" key={n}>
                <b />
                <span>
                  <i />
                  <i style={{ width: width + '%' }} />
                </span>
              </div>
            ))}
            <div className="ap-p-input">
              <i />
            </div>
          </div>
        </div>
      </div>
      <FeatureGuard feature="app.themes" label="App color themes">
        <section className="ap-block" aria-labelledby="ap-theme-title">
          <header>
            <h3 id="ap-theme-title">Color theme</h3>
            <span>{custom ? 'Custom colors' : themes[theme][0]}</span>
          </header>
          <div className="ap-themes" role="group" aria-label="Color themes">
            {themes.map(([name, accent, base], n) => {
              const chosen = !custom && n === theme
              return (
                <button
                  type="button"
                  className="ap-theme"
                  aria-pressed={chosen}
                  key={name}
                  onClick={() => {
                    setCustom('')
                    selectTheme(n)
                  }}
                  style={{ '--ap-accent': accent, '--ap-base': base } as CSSProperties}
                >
                  <span className="ap-mini" aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="ap-name">
                    {name}
                    {chosen && <Check size={13} strokeWidth={3} />}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      </FeatureGuard>
      <FeatureGuard feature="app.customColors" label="Custom app colors">
        <section className="ap-block" aria-labelledby="ap-custom-title">
          <header>
            <h3 id="ap-custom-title">Custom colors</h3>
            {custom && (
              <button type="button" className="ap-reset" onClick={() => setCustom('')}>
                <RotateCcw size={13} />
                Use {themes[theme][0]} colors
              </button>
            )}
          </header>
          <p>
            Choose your own accent and background tint. Dark accents are lightened so text stays readable.
          </p>
          <div className="ap-colors">
            {['Accent', 'Background tint'].map((name, i) => (
              <label key={name}>
                <input
                  type="color"
                  value={colors[i]}
                  onChange={(e) => setCustom(colors.map((v, n) => (n === i ? e.target.value : v)).join(','))}
                />
                <span>
                  <b>{name}</b>
                  <small>{colors[i].toUpperCase()}</small>
                </span>
              </label>
            ))}
          </div>
        </section>
      </FeatureGuard>
      <FeatureGuard feature="app.customIcon" label="Custom window and tray icon">
        <section className="ap-block" aria-labelledby="ap-icon-title">
          <header>
            <h3 id="ap-icon-title">Window and tray icon</h3>
            <span>{icons[icon]}</span>
          </header>
          <div className="ap-icons" role="group" aria-label="Window and tray icons">
            {icons.map((name, n) => (
              <button
                key={name}
                type="button"
                className="ap-icon"
                aria-pressed={icon === n}
                onClick={() => selectIcon(n)}
              >
                <img src={images[n] || defaultIcon} alt="" />
                <span>{name}</span>
              </button>
            ))}
          </div>
        </section>
      </FeatureGuard>
    </div>
  )
}
export function Boosts({
  server,
  state,
  change,
}: {
  server: Server
  state: State
  change: (remove: boolean) => Promise<void>
}) {
  const boostState = useFeature('app.boosts')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const total = server.boosts?.length || 0
  const mine = (s: Server) => s.boosts?.filter((id) => id === state.me).length || 0
  const free = 2 - state.servers.reduce((sum, s) => sum + mine(s), 0)
  async function adjust(remove: boolean) {
    setBusy(true)
    setError('')
    try {
      await change(remove)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="boost-banner">
        <Gem size={42} />
        <strong>{server.name}</strong>
        <span>
          {total} boost{total === 1 ? '' : 's'} · {total >= 2 ? 256 : total ? 192 : 128} kbps voice
        </span>
      </div>
      <p>
        One boost unlocks 192 kbps in voice channel settings. Two unlock 256 kbps. Boosters get a gem beside
        their name.
      </p>
      <strong>{free} of 2 boosts available</strong>
      {state.servers
        .filter((s) => mine(s) > 0)
        .map((s) => (
          <div className="boost-summary" key={s.id}>
            <span>{s.name}</span>
            <b>×{mine(s)}</b>
          </div>
        ))}
      {!!free && (
        <FeatureGuard state={boostState} label="Server boosts">
          <button type="button" className="primary" disabled={busy} onClick={() => adjust(false)}>
            Boost this server
          </button>
        </FeatureGuard>
      )}
      {!!mine(server) && (
        <button type="button" className="secondary" disabled={busy} onClick={() => adjust(true)}>
          Take back a boost
        </button>
      )}
      {!free && !mine(server) && <p>Open a boosted server and take back a boost to use it here.</p>}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
