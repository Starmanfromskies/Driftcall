// Optional visual review sheets rendered by the local UI test.
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Avatar } from '../../src/Avatar'
import { frames } from '../../src/AvatarFrame'
import { ProfileEffect, themes } from '../../src/ProfileArt'
import { Scene, scenes } from '../../src/cosmetics/scenes'
import { effects } from '../../src/cosmetics/effects'

const node = document.createElement('div')
document.body.append(node)
node.setAttribute('class', 'catalog')
node.style.cssText =
  'position:fixed;inset:0;z-index:9999;display:grid;align-content:start;padding:16px;gap:12px;background:#111219;font-size:13px;text-align:center'
const root = createRoot(node)
window.showCatalog = (key: string) => {
  node.style.gridTemplateColumns = 'repeat(' + (key === 'frames' ? 7 : 4) + ',1fr)'
  const items =
    key === 'frames'
      ? frames.map(([id, label]) => ({ id, label }))
      : key === 'scenes'
        ? scenes
        : effects.slice(1)
  flushSync(() =>
    root.render(
      items.map(({ id, label }, i) => {
        const [, accent, base] = themes[i % themes.length]
        return (
          <div key={id} style={{ '--pc-accent': accent, '--pc-base': base } as React.CSSProperties}>
            {key === 'frames' ? (
              <div style={{ padding: 25 }}>
                <Avatar user={{ displayName: 'A', id: i + 1, vip: true, decoration: id }} size={82} />
              </div>
            ) : (
              <div
                className="pc-cover"
                style={{ marginBottom: 6, background: 'linear-gradient(145deg,#191f34,#352554)' }}
              >
                {key === 'scenes' ? <Scene id={id} /> : <ProfileEffect effect={id} />}
              </div>
            )}
            {label}
          </div>
        )
      }),
    ),
  )
}
