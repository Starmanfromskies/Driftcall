import { useState, useEffect, useMemo, type CSSProperties } from 'react'
import { Check, RotateCcw } from 'lucide-react'
import { lightColor } from './Avatar'
import { isFeatureEnabled, type FeatureMap } from '../server/features.mjs'
import { FeatureGuard } from './FeatureGate'
import { isPortalItemNew, safePortalColor, usePortal, type PortalItem } from './portal'
import './appearance.css'
import { iconImage, trayIcons } from './wave'
import {
  applyInterfaceScale,
  applyTextScale,
  defaultLevel,
  levels,
  textLevel,
  textSize,
  zoomFactor,
  zoomLevel,
} from './scale'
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
const iconCache = new Map<number, string>()
function iconPreview(i: number) {
  if (!i) return ''
  let data = iconCache.get(i)
  if (data === undefined) {
    data = iconImage(themes[i][1], 128, undefined, endColor(i))
    iconCache.set(i, data)
  }
  return data
}
export type ThemeId = number | `portal:${string}`

type ResolvedTheme = {
  id: ThemeId
  name: string
  accent: string
  base: string
  tinted: boolean
  isNew?: boolean
}

function resolvePortalThemeItem(item: PortalItem): ResolvedTheme {
  const cfg = item.config || {}
  return {
    id: `portal:${item.id}`,
    name: item.label,
    accent: safePortalColor(cfg.accent ?? cfg.green ?? cfg.colorA ?? cfg.primary, themes[0][1]),
    base: safePortalColor(cfg.base ?? cfg.tone ?? cfg.colorB ?? cfg.color ?? cfg.background, themes[0][2]),
    tinted: true,
    isNew: isPortalItemNew(item),
  }
}

function resolveActiveTheme(theme: ThemeId, portalThemes: readonly PortalItem[]): ResolvedTheme {
  if (typeof theme === 'string' && theme.startsWith('portal:')) {
    const id = theme.slice('portal:'.length)
    const found = portalThemes.find((item) => item.id === id)
    if (found) return resolvePortalThemeItem(found)
    return { id: 0, name: themes[0][0], accent: themes[0][1], base: themes[0][2], tinted: false }
  }
  const idx = typeof theme === 'number' && themes[theme] ? theme : 0
  return { id: idx, name: themes[idx][0], accent: themes[idx][1], base: themes[idx][2], tinted: idx !== 0 }
}

const defaultIcon = new URL('../desktop/icon.png', import.meta.url).href
export function useAppearance(features?: Partial<FeatureMap>) {
  const portal = usePortal()
  const [custom, setCustom] = useState<string>(() =>
    /^#[\da-f]{6},#[\da-f]{6}$/i.test(localStorage.tint || '') ? localStorage.tint : '',
  )
  const [theme, selectTheme] = useState<ThemeId>(() => {
    const saved = localStorage.theme || ''
    if (saved.startsWith('portal:') && saved.length > 'portal:'.length) return saved as `portal:${string}`
    const num = Number(saved)
    return Number.isInteger(num) && themes[num] ? num : 0
  })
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
    const activeTheme: ThemeId = allowThemes ? theme : 0
    const activeCustom = allowCustom ? custom : ''
    const resolved = resolveActiveTheme(activeTheme, portal?.appThemes ?? [])
    const [accent, tone] = activeCustom.split(',')
    root.style.setProperty('--green', activeCustom ? lightColor(accent) : resolved.accent)
    root.style.setProperty(
      '--tone',
      activeCustom ? 'color-mix(in srgb,' + tone + ' 40%,#070811)' : resolved.base,
    )
    root.toggleAttribute('data-tinted', resolved.tinted || !!activeCustom)
  }, [theme, custom, allowThemes, allowCustom, portal?.appThemes])
  useEffect(() => {
    localStorage.icon = String(icon)
    const activeIcon = allowIcon ? icon : 0
    void window.drift.icon(iconPreview(activeIcon), trayIcons(themes[activeIcon][1], endColor(activeIcon)))
  }, [icon, allowIcon])
  const [textScale, setTextScale] = useState(textLevel)
  const [interfaceScale, setInterfaceScale] = useState(zoomLevel)
  useEffect(() => applyTextScale(textScale), [textScale])
  // Zoom only on an explicit change. Launch applies the saved level once its card closes.
  const changeInterfaceScale = (level: number) => {
    setInterfaceScale(level)
    applyInterfaceScale(level)
  }
  return {
    theme,
    selectTheme,
    icon,
    selectIcon,
    custom,
    setCustom,
    textScale,
    setTextScale,
    interfaceScale,
    changeInterfaceScale,
  }
}
const samples = [
  ['Mina', 'Who is up for a ranked match tonight? 🎮'],
  ['آرش', 'من هستم! سرور فرانکفورت پینگش بهتره، ساعت ۲۱:۰۰ شروع کنیم؟'],
  ['Alex', 'GG — that clutch in round 22 was insane 🔥'],
]
const ticks = Array.from({ length: levels }, (_, i) => i + 1)
// Two 1 to 10 scales with a chat preview. Chat text applies at once. Interface zoom
// applies when the slider is released, so the slider does not move under the pointer.
function SizeSettings({
  textScale,
  setTextScale,
  interfaceScale,
  changeInterfaceScale,
}: ReturnType<typeof useAppearance>) {
  const [pending, setPending] = useState(interfaceScale)
  useEffect(() => setPending(interfaceScale), [interfaceScale])
  const commit = () => pending !== interfaceScale && changeInterfaceScale(pending)
  const changed = textScale !== defaultLevel || interfaceScale !== defaultLevel
  return (
    <section className="ap-block" aria-labelledby="ap-size-title">
      <header>
        <h3 id="ap-size-title">Text and size</h3>
        {changed && (
          <button
            type="button"
            className="ap-reset"
            onClick={() => {
              setTextScale(defaultLevel)
              changeInterfaceScale(defaultLevel)
            }}
          >
            <RotateCcw size={13} />
            Reset to {defaultLevel}
          </button>
        )}
      </header>
      <div className="ap-size-preview" aria-hidden>
        <div
          className="ap-size-chat"
          style={{ zoom: zoomFactor(pending) / zoomFactor(interfaceScale), fontSize: textSize(textScale) }}
        >
          {samples.map(([name, text], n) => (
            <div className="ap-size-message" key={n}>
              <b>{[...name][0]}</b>
              <div>
                <span>
                  <strong>{name}</strong>
                  <time>9:4{n} PM</time>
                </span>
                <p dir="auto">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <label className="ap-scale">
        <span>
          <b>Chat text size</b>
          <small>
            {textScale} · {textSize(textScale)}px
          </small>
        </span>
        <input
          type="range"
          min={1}
          max={levels}
          step={1}
          value={textScale}
          onChange={(e) => setTextScale(Number(e.target.value))}
        />
        <i aria-hidden>
          {ticks.map((n) => (
            <em key={n}>{n}</em>
          ))}
        </i>
      </label>
      <label className="ap-scale">
        <span>
          <b>Interface size</b>
          <small>
            {pending} · {Math.round(zoomFactor(pending) * 100)}%
          </small>
        </span>
        <input
          type="range"
          min={1}
          max={levels}
          step={1}
          value={pending}
          onChange={(e) => setPending(Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
        <i aria-hidden>
          {ticks.map((n) => (
            <em key={n}>{n}</em>
          ))}
        </i>
      </label>
    </section>
  )
}
// The full appearance section of the settings page, with a live preview of the
// current colors and a small window preview for every theme.
export function AppearancePage(props: ReturnType<typeof useAppearance>) {
  const { theme, selectTheme, icon, selectIcon, custom, setCustom } = props
  const portal = usePortal()
  const portalThemeEntries = useMemo(
    () => (portal?.appThemes ?? []).map(resolvePortalThemeItem),
    [portal?.appThemes],
  )
  const activeEntry = resolveActiveTheme(theme, portal?.appThemes ?? [])
  const colors = custom ? custom.split(',') : [activeEntry.accent, activeEntry.base]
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
      <SizeSettings {...props} />
      <FeatureGuard feature="app.themes" label="App color themes">
        <section className="ap-block" aria-labelledby="ap-theme-title">
          <header>
            <h3 id="ap-theme-title">Color theme</h3>
            <span>{custom ? 'Custom colors' : activeEntry.name}</span>
          </header>
          <div className="ap-themes" role="group" aria-label="Color themes">
            {themes.map(([name, accent, base], n) => {
              const chosen = !custom && theme === n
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
            {portalThemeEntries.map((entry) => {
              const chosen = !custom && theme === entry.id
              return (
                <button
                  type="button"
                  className="ap-theme"
                  aria-pressed={chosen}
                  key={entry.id}
                  onClick={() => {
                    setCustom('')
                    selectTheme(entry.id)
                  }}
                  style={{ '--ap-accent': entry.accent, '--ap-base': entry.base } as CSSProperties}
                >
                  {entry.isNew && <span className="portal-new-badge">NEW</span>}
                  <span className="ap-mini" aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="ap-name">
                    {entry.name}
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
                Use {activeEntry.name} colors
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
                <img src={iconPreview(n) || defaultIcon} alt="" />
                <span>{name}</span>
              </button>
            ))}
          </div>
        </section>
      </FeatureGuard>
    </div>
  )
}
