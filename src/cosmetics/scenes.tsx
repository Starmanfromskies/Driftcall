import { pauseOffscreen } from './motion'
import { memo, useId } from 'react'
import { cyberArt, retroArt, spaceArt } from './scenesArt'
import { kit, type Art } from './scenesKit'
import { fantasyArt, wildArt } from './scenesWorlds'
import { findPortalScene, usePortal } from '../portal'
import { PortalBannerScene } from './portalRenderers'
import './scenes.css'

export type SceneInfo = { id: string; label: string; group: string }

// Built-in animated banners, saved as the profile `scene`. IDs are stored by the server (up to 24
// characters), so never rename or remove one. An uploaded banner always takes precedence.
export const scenes: SceneInfo[] = [
  { id: 'synthgrid', label: 'Synth grid', group: 'Retro neon' },
  { id: 'neoncity', label: 'Neon skyline', group: 'Retro neon' },
  { id: 'arcade', label: 'Arcade marquee', group: 'Retro neon' },
  { id: 'pixelhills', label: 'Pixel hills', group: 'Retro neon' },
  { id: 'nightrace', label: 'Night circuit', group: 'Retro neon' },
  { id: 'rooftops', label: 'Rainy rooftops', group: 'Retro neon' },
  { id: 'circuit', label: 'Circuit board', group: 'Cyber' },
  { id: 'glitchterm', label: 'Glitch terminal', group: 'Cyber' },
  { id: 'datastream', label: 'Data highway', group: 'Cyber' },
  { id: 'mechhangar', label: 'Mech hangar', group: 'Cyber' },
  { id: 'arena', label: 'Arena lights', group: 'Cyber' },
  { id: 'warp', label: 'Star warp', group: 'Deep space' },
  { id: 'nebula', label: 'Nebula drift', group: 'Deep space' },
  { id: 'spacestation', label: 'Orbital station', group: 'Deep space' },
  { id: 'planetrise', label: 'Planet rise', group: 'Deep space' },
  { id: 'blackhole', label: 'Event horizon', group: 'Deep space' },
  { id: 'lootvault', label: 'Loot vault', group: 'Fantasy' },
  { id: 'bossgate', label: 'Boss gate', group: 'Fantasy' },
  { id: 'dungeon', label: 'Torchlit dungeon', group: 'Fantasy' },
  { id: 'crystalcave', label: 'Crystal cave', group: 'Fantasy' },
  { id: 'skyislands', label: 'Sky islands', group: 'Fantasy' },
  { id: 'forestglade', label: 'Firefly glade', group: 'Fantasy' },
  { id: 'portal', label: 'Rift portal', group: 'Fantasy' },
  { id: 'lavacavern', label: 'Lava cavern', group: 'Wild worlds' },
  { id: 'frozenpeaks', label: 'Frozen peaks', group: 'Wild worlds' },
  { id: 'sunkenruins', label: 'Sunken ruins', group: 'Wild worlds' },
  { id: 'blossomdojo', label: 'Blossom dojo', group: 'Wild worlds' },
  { id: 'sandstorm', label: 'Desert ruins', group: 'Wild worlds' },
  { id: 'stormsky', label: 'Storm front', group: 'Wild worlds' },
  { id: 'campfire', label: 'Campfire night', group: 'Wild worlds' },
]

const art: Record<string, Art> = { ...retroArt, ...cyberArt, ...spaceArt, ...fantasyArt, ...wildArt }

export const hasScene = (id?: string) => !!id && (Object.hasOwn(art, id) || !!findPortalScene(id))

// Every scene has its own paint IDs, so several previews can share a page.
export const Scene = memo(function Scene({ id }: { id: string }) {
  const uid = useId()
  usePortal()
  if (Object.hasOwn(art, id)) {
    return (
      <svg
        ref={pauseOffscreen}
        className="sc-scene"
        data-scene={id}
        viewBox="0 0 800 250"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden
        focusable="false"
      >
        {art[id](kit(uid, id))}
      </svg>
    )
  }
  const portalScene = findPortalScene(id)
  return portalScene ? <PortalBannerScene item={portalScene} /> : null
})
