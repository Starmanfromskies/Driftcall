import { pauseOffscreen } from './cosmetics/motion'
import { memo, useId } from 'react'
import { Pair, Repeat, Spark } from './cosmetics/framesKit'
import { gameDesigns } from './cosmetics/frames'
import { findPortalFrame, usePortal } from './portal'
import { PortalAvatarFrame } from './cosmetics/portalRenderers'

// ID, display name, shadow, main tone, highlight. IDs are part of saved profiles: only append.
export const frames = [
  ['phoenix', 'Phoenix', '#b31e25', '#ff6217', '#fff896'],
  ['moonrise', 'Moonrise', '#5627aa', '#c29cff', '#fff1bb'],
  ['koi', 'Koi pond', '#057979', '#52dbd8', '#e7fff8'],
  ['crystal', 'Crystal', '#2930bf', '#6891ff', '#92ffff'],
  ['pixie', 'Butterfly', '#722382', '#f575de', '#ffe8ef'],
  ['storm', 'Lightning', '#3734da', '#787eff', '#bfffff'],
  ['neko', 'Neko', '#b94c75', '#ff9fb2', '#fff1df'],
  ['solar', 'Sun god', '#cd4520', '#ffac14', '#ffffaf'],
  ['tide', 'Tidal wave', '#084faa', '#00b9e8', '#e1ffff'],
  ['dusk', 'Nightfall', '#542575', '#aa48ff', '#eebfff'],
  ['hearts', 'Heartbeat', '#cb1953', '#ff5e99', '#fff1f7'],
  ['mint', 'Jade', '#117c68', '#36d99a', '#d3ffb6'],
  ['inferno', 'Inferno', '#8c0f1f', '#ff4a24', '#ffe14b'],
  ['network', 'Signal', '#11676b', '#19ebed', '#e3ffff'],
  ['frost', 'Frost', '#327abe', '#9ee6ff', '#ffffff'],
  ['laurel', 'Laurel', '#a86727', '#ebbd52', '#fff5aa'],
  ['orbit', 'Orbit', '#5c5bdb', '#9ebcff', '#fff5be'],
  ['flora', 'Bloom', '#a53d7e', '#ff89b9', '#ffeafc'],
  ['flare', 'Flare', '#5361bb', '#a7aeff', '#ffffff'],
  ['royal', 'Royal', '#b9631c', '#ffc552', '#fff9c6'],
  // Gaming frames (1.0.7). Artwork lives in cosmetics/frames.tsx. All are free.
  ['coinrush', 'Coin Rush', '#a85a06', '#ffc226', '#fff6b0'],
  ['powerup', 'Power Up', '#17702a', '#45ec5c', '#eaffb8'],
  ['buttonmash', 'Button Mash', '#3b2a8f', '#7a6cff', '#e2deff'],
  ['pixelblaze', 'Pixel Blaze', '#a3140b', '#ff5a1f', '#ffd84a'],
  ['levelup', 'Level Up', '#0d4fa3', '#36b4ff', '#e0fbff'],
  ['retrosun', 'Retro Sunset', '#45157a', '#ff3fa4', '#ffd36b'],
  ['targetlock', 'Target Lock', '#7a1028', '#ff3d5e', '#ffd6de'],
  ['circuit', 'Circuit', '#0d5a3a', '#2ee08a', '#dcffe9'],
  ['glitch', 'Glitch', '#3b1580', '#19e6ff', '#ff3ddc'],
  ['neontube', 'Neon Tube', '#7a0f5c', '#ff4fd8', '#ffe0fa'],
  ['scanline', 'Scanline', '#0b3f7a', '#3aa0ff', '#d6f0ff'],
  ['hexshield', 'Hex Shield', '#155a8a', '#4fd8ff', '#e6fdff'],
  ['bronze', 'Bronze Rank', '#5e3318', '#c9824a', '#ffd7b0'],
  ['silver', 'Silver Rank', '#4c5873', '#b7c3d9', '#ffffff'],
  ['gold', 'Gold Rank', '#8a5a0a', '#f5b829', '#fff6b8'],
  ['diamond', 'Diamond Rank', '#1f4fb3', '#59c8ff', '#e8fdff'],
  ['champion', 'Champion', '#7d1430', '#e8304f', '#ffd75e'],
  ['legendary', 'Legendary', '#6a1fb0', '#ff8a2a', '#fff3a0'],
  ['runes', 'Rune Circle', '#2a2a9e', '#7c8cff', '#e4e8ff'],
  ['dragonscale', 'Dragon Scale', '#0d4a2e', '#2fbf6a', '#c8ffb0'],
  ['crossblades', 'Crossed Blades', '#46536e', '#c5d2e8', '#ffffff'],
  ['fiendhorns', 'Fiend Horns', '#3d0a14', '#c21f3a', '#ffb070'],
  ['wisps', 'Spirit Wisps', '#1f6b55', '#7dffc4', '#f0fff8'],
  ['spellbook', 'Spellbook', '#5a1f0f', '#c0632a', '#ffe2a0'],
  ['plasma', 'Plasma', '#4a10a8', '#b14dff', '#f5d6ff'],
  ['magma', 'Magma', '#3a0d06', '#ff5a1a', '#ffd23f'],
  ['glacier', 'Glacier', '#1d4f8f', '#8fd8ff', '#f4fdff'],
  ['cyclone', 'Cyclone', '#2d6a8a', '#9fe4ff', '#ffffff'],
  ['voidrift', 'Void Rift', '#1a0838', '#7b2cff', '#e0c2ff'],
  ['toxic', 'Toxic', '#2b520a', '#8af02a', '#efffb0'],
] as const

// Gallery sections for the profile editor. Every frame ID appears in exactly one group.
export const frameGroups: { title: string; ids: string[] }[] = [
  { title: 'Classic', ids: frames.slice(0, 20).map(([id]) => id) },
  { title: 'Arcade', ids: ['coinrush', 'powerup', 'buttonmash', 'pixelblaze', 'levelup', 'retrosun'] },
  { title: 'Cyber', ids: ['targetlock', 'circuit', 'glitch', 'neontube', 'scanline', 'hexshield'] },
  { title: 'Ranks', ids: ['bronze', 'silver', 'gold', 'diamond', 'champion', 'legendary'] },
  { title: 'Mythic', ids: ['runes', 'dragonscale', 'crossblades', 'fiendhorns', 'wisps', 'spellbook'] },
  { title: 'Elemental', ids: ['plasma', 'magma', 'glacier', 'cyclone', 'voidrift', 'toxic'] },
]

// Artwork uses a 100-unit face with a 20-unit margin. Animate groups inside
// statically positioned parents so mirrored pairs keep their local pivots.
function design(key: string, paint: string, bright: string, mid: string, low: string, uid: string) {
  switch (key) {
    case 'phoenix':
      return (
        <>
          <Pair>
            <g className="af-beat">
              <path
                fill={paint}
                d="M12 86Q-7 76 -14 58L-4 64C-14 54 -19 44 -18 33L-10 42Q-20 23 -15 5C-9 23 5 20 7 39Q-1 64 12 86"
              />
              <path
                fill="#f3411b"
                d="M6 76Q-5 68 -9 63L-2 66L-12 44Q-5 51 -2 50L-13 22Q1 33 4 41Q1 59 6 76"
              />
              <path
                fill={bright}
                d="M4 75Q-2 71 -5 61L0 64Q-9 54 -10 46L-2 53Q-9 39 -10 32Q1 41 2 50Q1 64 4 75"
              />
            </g>
            <path className="af-ember" fill={mid} d="M5 23Q0 16 6 10L6 4Q13 16 5 23" />
            <path className="af-ember af-late" fill={bright} d="M-6 28L-9 19L-5 22Z" />
            <path fill={mid} d="M52 105C32 103 12 96 10 80Q17 88 23 88Q21 84 19 80Q34 95 52 99Z" />
          </Pair>
          <path fill={paint} d="M32 92L46 98L50 90L54 98L68 92L50 115Z" />
          <path fill={bright} d="M44 101L50 96L56 101L50 111Z" />
          <Spark x={50} y={104} r={8} />
        </>
      )
    case 'moonrise':
      return (
        <>
          <g className="af-drift">
            <path fill="#6146a4" d="M-4 43A55 55 0 0 1 63 -3Q20 4 -4 43" />
            <path fill={paint} d="M34 -14A21 21 0 1 0 52 11A19 19 0 0 1 34 -14" />
            <path fill="#fff1bd" d="M27 -12Q4 6 29 24Q-2 13 27 -12" />
          </g>
          <g className="af-twirl">
            <Repeat n={8}>
              <path fill={bright} d="M48 -6L50 -10L52 -6L50 -3Z" />
            </Repeat>
          </g>
          <Spark x={43} y={0} r={9} />
          <Spark x={97} y={29} r={12} late />
          <Spark x={24} y={101} r={6} color={mid} />
          <path d="M78 93V104M85 88V98M92 80V98" stroke={mid} strokeWidth={1.5} fill="none" />
          <path d="M74 103L78 99L82 103L78 110ZM89 97L92 94L95 97L92 102Z" fill={bright} />
        </>
      )
    case 'koi':
      return (
        <g className="af-revolve">
          <Repeat n={2} start={25}>
            <path
              fill="none"
              stroke="#92ffed"
              strokeLinecap="round"
              strokeWidth="2"
              d="M9 85A55 55 0 0 1 17 7M-2 82Q-23 49 1 14"
            />
            <g className="af-swim">
              <path d="M37 -3Q18 -8 12 -2Q17 1 24 2Q17 6 19 14Q27 14 37 -3" fill="#ffb394" />
              <path d="M33 -2C39 -7 68 -17 77 -1Q80 8 67 9C54 8 50 -3 33 -2" fill="#fff4e8" />
              <path
                d="M48 -6Q47 -1 55 -1T65 2Q61 10 70 9Q85 6 73 -6Q65 -2 64 -9Q55 -12 48 -6"
                fill="#ff5c32"
              />
              <path d="M60 -6Q52 -22 45 -14L51 -7M61 5Q49 15 46 3L53 0" fill="#ffe1ce" />
              <ellipse cx="70" cy="-2" rx="1.75" ry="2" fill="#4d221c" />
            </g>
            <circle cx="92" cy="12" r="3" fill="none" stroke={bright} strokeWidth="1.7" />
            <circle cx="81" cy="4" r="2" fill={bright} />
          </Repeat>
        </g>
      )
    case 'crystal':
      return (
        <>
          <Pair>
            <g className="af-shimmer">
              <path fill={low} d="M-8 12L4 22L5 49L-8 49L-16 29Z" />
              <path fill={mid} d="M-8 12L-7 31L5 49L4 22ZM-10 78L8 78L-8 39L-15 58Z" />
              <path fill={bright} d="M-8 12L-7 31L-16 29ZM-8 39L0 70L-15 58Z" />
              <path fill={paint} d="M9 78L-4 53L8 58L18 76L22 93Z" />
              <path fill="#fff" d="M-4 53L8 58L7 65Z" />
            </g>
          </Pair>
          <path fill={paint} d="M34 99L50 88L66 99L50 117Z" />
          <path fill={bright} d="M34 99L50 88V116Z" />
          <Spark x={49} y={99} />
          <Spark x={5} y={26} r={10} late />
        </>
      )
    case 'pixie':
      return (
        <>
          <Pair>
            <g className="af-beat">
              <path
                d="M1 53Q-14 49 -20 20Q-24 0 0 20L14 34C-7 27 15 57 4 76Q-20 90 -14 63Q-14 56 1 53"
                fill={paint}
              />
              <g fill="#ffc7ec">
                <path d="M4 52Q-11 45 -14 18Q-1 23 5 37ZM2 55Q-16 55 -8 72Q-3 78 2 55" />
              </g>
              <path d="M2 42L-12 22L-7 38Z" fill={mid} />
              <circle cx="-12" cy="14" r="3.2" fill="#fff" />
              <circle cx="-7" cy="66" r="4.3" fill={mid} />
            </g>
            <path d="M0 50Q-3 17 7 15M4 52Q1 16 14 13" fill="none" stroke={mid} strokeWidth="1.8" />
            <Spark x={18} y={11} r={8} color={bright} />
          </Pair>
          <Spark x={46} y={102} r={8} late />
          <Spark x={59} y={98} r={5} color={mid} />
        </>
      )
    case 'storm':
      return (
        <g className="af-pulse">
          <Repeat n={2} start={-24}>
            <path
              d="M-1 67L-12 44L-2 45L-4 16L7 23L25 -10L21 5L39 -3"
              fill="none"
              stroke={mid}
              strokeWidth="5"
            />
            <path
              d="M-1 67L-12 44L-2 45L-4 16L7 23L25 -10L21 5L39 -3"
              fill="none"
              stroke={bright}
              strokeWidth="2"
            />
            <path
              d="M2 34L-12 12L-7 14L-12 2M1 63L-11 71L-8 75L-14 76"
              fill="none"
              stroke={bright}
              strokeWidth="1.8"
            />
            <path d="M-9 77L4 43L3 58L12 53Z" fill="#fff" />
          </Repeat>
        </g>
      )
    case 'neko':
      return (
        <Pair>
          <g className="af-twitch">
            <path d="M-1 41L-2 -10Q-2 -16 5 -12L36 2Q8 10 -1 41" fill={paint} />
            <path d="M5 19L4 -5L22 4Z" fill="#c43965" />
            <path d="M8 15L5 1L18 5Z" fill="#ffc2be" />
          </g>
          <path
            stroke={bright}
            strokeWidth="2.6"
            fill="none"
            strokeLinecap="round"
            d="M5 64L-15 60M7 68L-14 71M9 72L-10 82"
          />
          <ellipse cx="9" cy="60" rx="6" ry="4" fill="#ff7c92" />
        </Pair>
      )
    case 'solar':
      return (
        <>
          <g className="af-twirl">
            <Repeat n={16}>
              <path fill={paint} d="M46 -1L50 -17L54 -1Z" />
              <path fill={bright} d="M50 -17L54 -1L50 -1Z" />
              <circle cx="61" cy="-5" r="1.7" fill={bright} />
            </Repeat>
          </g>
          <Spark x={11} y={14} r={12} />
          <Spark x={92} y={82} late />
        </>
      )
    case 'tide':
      return (
        <>
          <g className="af-drift">
            <path
              fill={paint}
              d="M-12 46C0 72 26 104 48 94C67 83 63 77 69 83C71 99 90 83 111 39Q100 116 49 113Q-4 111 -12 46"
            />
            <path
              fill={mid}
              d="M2 55C35 36 52 74 28 79C47 66 40 56 28 62C11 73 43 107 93 86C46 126 -15 95 2 55"
            />
            <path
              fill={bright}
              d="M-8 74C-2 33 57 41 43 71Q45 57 35 65Q31 54 22 63Q14 55 -8 74M7 85Q25 109 78 100Q27 120 7 85"
            />
          </g>
          <g className="af-bubble" fill={bright}>
            <circle cx="14" cy="41" r="4" />
            <circle cx="25" cy="43" r="2" />
            <circle cx="98" cy="38" r="4" />
            <circle cx="105" cy="46" r="2.5" />
          </g>
        </>
      )
    case 'dusk':
      return (
        <>
          <Pair>
            <g className="af-beat">
              <path
                fill={paint}
                d="M3 42L-4 34Q-15 10 -24 22Q-16 31 -21 54Q-12 49 -12 67Q-3 58 3 81Q9 63 3 42"
              />
              <path d="M-18 25Q-8 28 2 56L-12 52L-15 41Z" fill="#441369" />
              <path fill="#dc89ff" d="M-15 7Q5 10 17 23Q-3 26 -15 7" />
            </g>
          </Pair>
          <path d="M26 96L42 97L50 90L58 97L74 96L50 112Z" fill={mid} />
          <path d="M44 101L50 96L56 101L50 109Z" fill={bright} />
          <Spark x={50} y={102} r={7} />
        </>
      )

    case 'hearts':
      return (
        <>
          <g className="af-drift">
            <path fill={paint} d="M66 2C60 -13 79 -18 84 -6C98 -14 110 0 93 9L75 19Z" />
            <path fill={bright} d="M69 2Q69 -13 80 -8Q72 -6 69 2" />
            <path fill={mid} d="M4 71C6 62 14 67 15 71Q18 85 12 86Q-4 82 -8 75C-12 66 2 62 4 71" />
          </g>
          <g className="af-bubble">
            <path fill={bright} d="M-1 35C-12 14 -21 38 -3 43Q19 27 -1 35M84 84Q70 64 79 92Q99 86 84 84" />
          </g>
          <Spark x={17} y={91} r={8} />
          <Spark x={64} y={10} late />
        </>
      )
    case 'mint':
      return (
        <>
          <g className="af-twirl">
            <Repeat n={2} start={12}>
              <path d="M2 61Q-8 -3 53 0Q-1 9 2 61" fill={bright} />
              <path d="M47 -1Q28 -17 18 -6Q24 6 47 -1" fill={mid} />
              <path d="M2 52Q-1 15 -14 15Q-23 42 2 52" fill={paint} />
              <path d="M3 47Q0 24 11 22Q20 28 3 47" fill={mid} />
              <path d="M1 51L-10 23M41 -1L22 -5" fill="none" stroke={bright} strokeWidth="1.5" />
              <path d="M60 -3L70 -11L80 2L66 8Z" fill={paint} />
              <path d="M60 -3L70 -11L68 0L80 2Z" fill={bright} />
            </Repeat>
          </g>
          <Spark x={4} y={20} r={9} color={bright} />
          <Spark x={96} y={80} r={7} late />
        </>
      )
    case 'inferno':
      return (
        <>
          <Pair>
            <g className="af-flame">
              <path
                fill={paint}
                d="M51 110C4 108 -26 81 -10 28Q-7 52 1 43Q-6 7 28 -12Q6 13 14 26Q19 16 26 18Q4 38 11 66Q14 61 19 60Q8 84 51 98Z"
              />
              <path
                fill="#ffb02b"
                d="M51 106Q-6 101 -7 48Q0 63 4 67Q0 36 11 23Q3 64 24 87L21 82Q40 96 51 98Z"
              />
              <path fill="#fff492" d="M51 106Q14 103 11 74Q23 92 32 91Q26 87 27 82Q35 93 51 98Z" />
            </g>
            <path className="af-ember" fill={mid} d="M10 15Q-1 14 8 1Q7 7 10 15" />
            <path className="af-ember af-late" fill={bright} d="M4 62Q-4 59 1 45Z" />
          </Pair>
        </>
      )
    case 'network':
      return (
        <>
          <g className="af-revolve">
            <circle
              cx="50"
              cy="50"
              r="57"
              fill="none"
              stroke={mid}
              strokeWidth="3"
              strokeDasharray="49 9 4 9 4 6 4 4.5"
            />
            <circle
              cx="50"
              cy="50"
              r="46"
              strokeWidth="1.4"
              strokeDasharray="2 6"
              fill="none"
              stroke={bright}
            />
          </g>
          <Pair>
            <path d="M-11 20H-4L4 33V67L-4 80H-11L-15 69V31Z" fill={low} />
            <path d="M-9 25L0 34V66L-9 75Z" fill={paint} />
            <path className="af-pulse" fill={bright} d="M-13 30H-10V70H-13ZM-5 41H3V49H-5ZM-5 52H3V60H-5Z" />
          </Pair>
        </>
      )
    case 'frost':
      return (
        <>
          <g className="af-twirl">
            <Repeat n={6} start={12}>
              <path fill={paint} d="M44 -1L50 -15L56 -1L50 7Z" />
              <path d="M50 -15L50 7M38 -10L50 1L62 -10" fill="none" stroke={bright} strokeWidth="2.5" />
            </Repeat>
            <Repeat n={6} start={42}>
              <g
                transform="translate(50 -2)"
                fill="none"
                stroke={bright}
                strokeWidth="2.3"
                strokeLinecap="round"
              >
                {[0, 60, 120].map((a) => (
                  <path key={a} transform={'rotate(' + a + ')'} d="M0 -12V12M-4 -9L0 -5L4 -9M-4 9L0 5L4 9" />
                ))}
              </g>
            </Repeat>
          </g>
          <Spark x={14} y={16} r={9} />
          <Spark x={98} y={64} late />
        </>
      )
    case 'laurel':
      return (
        <>
          <Pair>
            <g className="af-shimmer">
              <path fill="none" stroke={bright} strokeWidth="2.2" d="M53 109Q-21 98 -2 32" />
              {[0, 18, 36, 54, 72, 90, 108].map((a, i) => (
                <g key={a} transform={'rotate(' + (a - 85) + ' 50 50)'}>
                  <path
                    fill={i % 2 ? mid : paint}
                    d="M-4 55Q-16 51 -17 33Q-4 38 -4 55M-4 55Q-4 39 7 34Q7 47 -4 55"
                  />
                  <path fill={bright} d="M-4 55Q-16 51 -17 33Z" />
                </g>
              ))}
            </g>
          </Pair>
          <path fill={paint} d="M50 86L55 96L67 97L57 104L61 116L50 109L39 116L42 104L33 97L45 96Z" />
          <Spark x={49} y={99} r={10} />
        </>
      )
    case 'orbit':
      return (
        <>
          <g className="af-tilt">
            <g transform="rotate(-24 50 50)">
              <path
                d="M-21 51A71 15 0 0 1 2 39M98 39A71 15 0 0 1 121 51"
                strokeWidth="3"
                stroke={mid}
                fill="none"
              />
              <path d="M-21 50A71 17 0 0 0 121 50Q113 70 50 72Q-14 70 -21 50" fill={paint} />
              <path d="M-19 53A69 20 0 0 0 119 53" fill="none" stroke={bright} strokeWidth="1.5" />
            </g>
          </g>
          <g className="af-revolve">
            <circle fill={paint} cx="57" cy="-3" r="10" />
            <circle fill={bright} cx="60" cy="-7" r="3" />
            <circle fill={mid} cx="21" cy="96" r="5" />
          </g>
          <Spark x={94} y={32} color="#fff" />
          <Spark x={18} y={83} r={6} late />
        </>
      )
    case 'flora':
      return (
        <>
          <Repeat n={2} start={44}>
            <g className="af-sway">
              <path fill="#7aeaa5" d="M47 0Q28 -22 18 -8Q22 5 47 0M52 0Q68 -17 85 -7Q77 3 52 0" />
              <path fill="#15af97" d="M45 3Q35 -6 23 3Q18 13 45 3M57 3Q66 -8 77 5Q64 9 57 3" />
              {[0, 72, 144, 216, 288].map((a) => (
                <path
                  key={a}
                  fill={paint}
                  transform={'rotate(' + a + ' 50 0)'}
                  d="M50 3Q33 -11 46 -16L50 -12L54 -16Q68 -11 50 3"
                />
              ))}
              <circle cx="50" cy="0" r="5" fill="#ffdf72" />
              <circle cx="49" cy="-1" r="2" fill="#ffface" />
            </g>
          </Repeat>
          <g className="af-bubble">
            <path fill={mid} d="M5 41Q-9 35 -5 22Q5 26 5 41M92 65Q88 77 103 79Q107 62 92 65" />
          </g>
        </>
      )
    case 'flare':
      return (
        <>
          <g className="af-revolve">
            <Repeat n={2} start={12}>
              <path d="M-5 49C-5 2 40 -16 76 1C39 -11 -1 11 -1 49Z" fill={paint} />
              <Spark x={0} y={50} r={13} color="#fff" />
              <Spark x={3} y={65} r={6} late color={bright} />
              <path d="M14 13Q34 -9 58 2" fill="none" stroke={mid} strokeWidth="2" />
            </Repeat>
          </g>
        </>
      )
    case 'royal':
      return (
        <>
          <Pair>
            <path d="M4 70Q9 83 21 84L15 76L36 93L30 86L52 98L52 113Q24 104 4 70" fill={paint} />
          </Pair>
          <g className="af-drift">
            <path
              fill={paint}
              stroke={low}
              strokeWidth="1.2"
              d="M28 6L23 -14L39 -6L50 -20L61 -6L77 -14L72 6Z"
            />
            <path fill={mid} d="M27 -9L40 -1L50 -14L60 -1L73 -9L70 3L30 3Z" />
            <path fill="#ff4c74" d="M44 -4L50 -13L56 -4L50 2Z" />
            <path fill="#ffe2cf" d="M44 -4L50 -13L49 -4Z" />
            <path fill={bright} d="M28 2H72L71 5H29Z" />
            <circle cx="35" cy="-2" r="2.2" fill={bright} />
            <circle cx="65" cy="-2" r="2.2" fill={bright} />
            <Spark x={74} y={-10} color="#fff" />
            <Spark x={30} y={5} r={5} late />
          </g>
          <path d="M43 101L50 94L57 101L50 112Z" fill="#ff4463" />
          <Spark x={51} y={99} r={6} late />
        </>
      )
    default:
      return gameDesigns[key]?.({ paint, bright, mid, low, uid })
  }
}

export const AvatarFrame = memo(function AvatarFrame({
  frame,
  compact,
}: {
  frame: string
  compact: boolean
}) {
  const uid = useId()
  usePortal()
  const entry = frames.find(([id]) => id === frame)
  if (!entry) {
    const portalFrame = findPortalFrame(frame)
    return portalFrame ? <PortalAvatarFrame item={portalFrame} compact={compact} /> : null
  }
  const [id, , low, mid, bright] = entry
  const paint = 'url(#' + uid + ')'
  return (
    <svg
      viewBox="0 0 100 100"
      ref={pauseOffscreen}
      className="af-art"
      data-compact={compact}
      data-frame={id}
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id={uid} x1="25%" x2="65%" y1="0%" y2="100%">
          <stop offset="0%" stopColor={bright} />
          <stop offset="26%" stopColor={mid} />
          <stop offset="53%" stopColor={low} />
          <stop offset="80%" stopColor={mid} />
          <stop offset="100%" stopColor={bright} />
        </linearGradient>
      </defs>
      <g className="af-rail" fill="none">
        <circle cx="50" cy="50" r="51" stroke="#111221" strokeWidth={compact ? 8 : 6} />
        <circle
          cx="50"
          cy="50"
          r="51"
          stroke={id === 'flare' ? 'var(--dc-ink)' : paint}
          strokeWidth={compact ? 6 : 4}
        />
        {!compact && (
          <circle
            cx="50"
            cy="50"
            r="52"
            stroke={bright}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray="19 147"
            className="af-revolve"
          />
        )}
      </g>
      {design(id, paint, bright, mid, low, uid)}
    </svg>
  )
})
