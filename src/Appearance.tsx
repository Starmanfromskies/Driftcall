import { useState, useEffect } from 'react'
import { Check, Gem } from 'lucide-react'
import { lightColor } from './Avatar'
import type { Server, State } from './model'
import './appearance.css'
const themes = [
  ['Drift', '#b5f369', '#141519'],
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
const icons = ['Original', 'Lagoon', 'Violet', 'Glacier', 'Ember', 'Rose']
function iconImage(index: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const fill = ctx.createLinearGradient(0, 0, 128, 128)
  fill.addColorStop(0, themes[index][1])
  fill.addColorStop(1, themes[1 + (index % 5)][1])
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(0, 0, 128, 128, 38)
  ctx.fill()
  ctx.strokeStyle = '#101419'
  ctx.lineCap = 'round'
  ctx.lineWidth = 11
  ;[9, 24, 34, 19, 10].forEach((h, i) => {
    const x = 27 + i * 18.5
    ctx.beginPath()
    ctx.moveTo(x + 2, 64 - h)
    ctx.lineTo(x - 2, 64 + h)
    ctx.stroke()
  })
  return canvas.toDataURL()
}
const images = icons.map((_, i) => (i ? iconImage(i) : ''))
export function useAppearance() {
  const [custom, setCustom] = useState<string>(() =>
    /^#[\da-f]{6},#[\da-f]{6}$/i.test(localStorage.tint || '') ? localStorage.tint : '',
  )
  const [theme, selectTheme] = useState(() =>
    themes[Number(localStorage.theme)] ? Number(localStorage.theme) : 0,
  )
  const [icon, selectIcon] = useState(() =>
    icons[Number(localStorage.icon)] ? Number(localStorage.icon) : 0,
  )
  useEffect(() => {
    localStorage.theme = String(theme)
    const root = document.documentElement
    localStorage.tint = custom
    const [accent, tone] = custom.split(',')
    root.style.setProperty('--green', custom ? lightColor(accent) : themes[theme][1])
    root.style.setProperty(
      '--tone',
      custom ? 'color-mix(in srgb,' + tone + ' 40%,#070811)' : themes[theme][2],
    )
    root.toggleAttribute('data-tinted', !!theme || !!custom)
  }, [theme, custom])
  useEffect(() => {
    localStorage.icon = String(icon)
    void window.drift.icon(images[icon])
  }, [icon])
  return { theme, selectTheme, icon, selectIcon, custom, setCustom }
}
export function Appearance({
  theme,
  selectTheme,
  icon,
  selectIcon,
  custom,
  setCustom,
}: ReturnType<typeof useAppearance>) {
  const colors = custom ? custom.split(',') : themes[theme].slice(1)
  return (
    <section className="looks">
      <header>
        Color theme <span>{custom ? 'Custom' : themes[theme][0]}</span>
      </header>
      <div className="swatches">
        {themes.map(([name, accent, bg], n) => (
          <button
            type="button"
            aria-pressed={!custom && n === theme}
            title={name}
            key={name}
            onClick={() => {
              setCustom('')
              selectTheme(n)
            }}
            style={{ background: 'linear-gradient(130deg,' + accent + ' 0 42%,' + bg + ' 44%)' }}
          >
            {!custom && n === theme && <Check size={14} />}
          </button>
        ))}
      </div>
      <div className="theme-colors">
        {['Accent', 'Background tint'].map((name, i) => (
          <label key={name}>
            <input
              type="color"
              value={colors[i]}
              aria-label={name}
              onChange={(e) => setCustom(colors.map((v, n) => (n === i ? e.target.value : v)).join(','))}
            />
            {name}
          </label>
        ))}
      </div>
      <header>
        Window and tray icon <span>{icons[icon]}</span>
      </header>
      <div className="icons">
        {icons.map((name, n) => (
          <button
            key={name}
            title={name + ' icon'}
            type="button"
            aria-pressed={icon === n}
            onClick={() => selectIcon(n)}
          >
            {images[n] ? (
              <img src={images[n]} alt="" />
            ) : (
              <img src={new URL('../desktop/icon.png', import.meta.url).href} alt="" />
            )}
          </button>
        ))}
      </div>
    </section>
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
        <button type="button" className="primary" disabled={busy} onClick={() => adjust(false)}>
          Boost this server
        </button>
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
