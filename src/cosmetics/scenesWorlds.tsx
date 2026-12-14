import type { ReactNode } from 'react'
import {
  A,
  B,
  f,
  Flame,
  Glint,
  Glow,
  Linear,
  mix,
  Pan,
  pines,
  Rain,
  shade,
  Stars,
  time,
  tint,
  type Art,
  type Kit,
} from './scenesKit'

// Fantasy and wild-world banners. All artwork is original and drawn in an 800 by 250 view box.

function Crystal({
  x,
  y,
  h,
  w,
  tilt,
  fill,
}: {
  x: number
  y: number
  h: number
  w: number
  tilt: number
  fill: string
}) {
  const tip = f(-h - w * 1.6)
  return (
    <g transform={'translate(' + x + ' ' + y + ') rotate(' + tilt + ')'}>
      <path d={'M' + -w + ' 0V' + -h + 'L0 ' + tip + 'L' + w + ' ' + -h + 'V0Z'} fill={fill} />
      <path
        d={'M' + f(-w * 0.2) + ' 0V' + -h + 'L0 ' + tip + 'L' + f(w * 0.45) + ' ' + -h + 'V0Z'}
        fill="#fff"
        opacity="0.22"
      />
      <path
        d={'M' + f(-w * 0.7) + ' ' + f(-h * 0.2) + 'V' + f(-h * 0.9)}
        stroke="#fff"
        strokeOpacity="0.55"
        strokeWidth="1.2"
      />
    </g>
  )
}

function Island({ x, y, w, children }: { x: number; y: number; w: number; children?: ReactNode }) {
  const rock =
    'M' +
    f(x - w / 2) +
    ' ' +
    y +
    'L' +
    f(x - w * 0.34) +
    ' ' +
    f(y + w * 0.22) +
    'L' +
    f(x - w * 0.14) +
    ' ' +
    f(y + w * 0.42) +
    'L' +
    x +
    ' ' +
    f(y + w * 0.7) +
    'L' +
    f(x + w * 0.12) +
    ' ' +
    f(y + w * 0.45) +
    'L' +
    f(x + w * 0.32) +
    ' ' +
    f(y + w * 0.25) +
    'L' +
    f(x + w / 2) +
    ' ' +
    y +
    'Z'
  return (
    <>
      <path d={rock} fill={mix(B, 45, '#6b5a4e')} />
      <path
        d={
          'M' +
          f(x - w * 0.42) +
          ' ' +
          f(y + w * 0.1) +
          'H' +
          f(x + w * 0.38) +
          'M' +
          f(x - w * 0.24) +
          ' ' +
          f(y + w * 0.3) +
          'H' +
          f(x + w * 0.2) +
          'M' +
          f(x + w * 0.04) +
          ' ' +
          y +
          'L' +
          x +
          ' ' +
          f(y + w * 0.7)
        }
        stroke="#000"
        strokeOpacity="0.22"
        strokeWidth="2"
      />
      <path
        d={
          'M' +
          f(x - w / 2 - 4) +
          ' ' +
          (y + 2) +
          'Q' +
          x +
          ' ' +
          (y - 14) +
          ' ' +
          f(x + w / 2 + 4) +
          ' ' +
          (y + 2) +
          'Q' +
          x +
          ' ' +
          (y + 10) +
          ' ' +
          f(x - w / 2 - 4) +
          ' ' +
          (y + 2) +
          'Z'
        }
        fill={mix(A, 30, '#58c46c')}
      />
      {children}
    </>
  )
}

function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'}>
      <path d="M-1.5 0V-12h3V0Z" fill="#5b3b25" />
      <circle cy="-17" r="8" fill={mix(A, 25, '#2f8a4a')} />
      <circle cx="-4" cy="-14" r="5" fill={mix(A, 25, '#3fa35a')} />
    </g>
  )
}

function Embers({
  k,
  n,
  x,
  y,
  spread,
  color = '#ffb347',
  rise = 120,
}: {
  k: Kit
  n: number
  x: number
  y: number
  spread: number
  color?: string
  rise?: number
}) {
  return (
    <g fill={color}>
      {Array.from({ length: n }, (_, i) => (
        <circle
          key={i}
          className="sc-float"
          cx={f(x + (k.r() - 0.5) * spread)}
          cy={f(y - k.r() * 20)}
          r={f(0.8 + k.r() * 1.3)}
          style={time(2.4 + k.r() * 2.6, k.r() * 5, {
            '--x': f((k.r() - 0.5) * 50) + 'px',
            '--y': f(-rise * (0.6 + k.r() * 0.6)) + 'px',
          })}
        />
      ))}
    </g>
  )
}

export const fantasyArt: Record<string, Art> = {
  lootvault: (k) => {
    const rays = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2
      const p = (d: number) => f(400 + 320 * Math.cos(a + d)) + ' ' + f(165 + 320 * Math.sin(a + d))
      return <path key={i} d={'M400 165L' + p(-0.07) + 'L' + p(0.07) + 'Z'} />
    })
    const pile = (cx: number) =>
      Array.from({ length: 16 }, (_, i) => (
        <ellipse key={i} cx={f(cx + (k.r() - 0.5) * 90)} cy={f(206 + k.r() * 14)} rx="7" ry="3" />
      ))
    return (
      <>
        <defs>
          <radialGradient id={k.id('bg')} cy="0.75">
            <stop stopColor={mix(A, 40, '#ffb347')} />
            <stop offset="0.5" stopColor={shade(B, 45)} />
            <stop offset="1" stopColor={shade(B, 22)} />
          </radialGradient>
          <Glow id={k.id('ray')} color="#ffd56b" opacity={0.5} at={[400, 165, 320]} />
          <Glow id={k.id('light')} color="#ffe39a" opacity={0.9} />
          <Linear
            id={k.id('gold')}
            stops={[
              [0, '#ffe7a0'],
              [1, '#c98a1e'],
            ]}
          />
          <Linear
            id={k.id('wood')}
            stops={[
              [0, mix(B, 30, '#8a5228')],
              [1, mix(B, 30, '#4a2a16')],
            ]}
          />
          <Linear
            id={k.id('gem')}
            x2={1}
            y2={1}
            stops={[
              [0, tint(A, 80)],
              [1, A],
            ]}
          />
        </defs>
        <rect x="-100" y="-275" width="1000" height="800" fill={k.url('bg')} />
        <path d="M190 250V96Q400 -30 610 96V250" fill="none" stroke={shade(B, 30)} strokeWidth="22" />
        <path
          d="M190 250V96Q400 -30 610 96V250"
          fill="none"
          stroke="#fff"
          strokeOpacity="0.06"
          strokeWidth="22"
          strokeDasharray="2 34"
        />
        {[70, 690].map((x) => (
          <g key={x} fill={shade(B, 35)}>
            <rect x={x} y="40" width="40" height="210" />
            <rect x={x - 8} y="32" width="56" height="12" />
          </g>
        ))}
        <g className="sc-turn" style={time(50, 0, { transformOrigin: '400px 165px' })} fill={k.url('ray')}>
          {rays}
        </g>
        <ellipse
          cx="400"
          cy="170"
          rx="150"
          ry="80"
          fill={k.url('light')}
          className="sc-pulse"
          style={time(3)}
        />
        <path d="M200 228Q240 186 300 196Q330 204 340 228Z" fill={k.url('gold')} />
        <path d="M460 228Q470 200 520 194Q580 188 610 228Z" fill={k.url('gold')} />
        <g fill="#ffd25e" stroke="#a8711c" strokeWidth="0.8">
          {pile(270)}
          {pile(540)}
        </g>
        <path
          d="M352 172L364 128Q400 118 436 128L448 172Z"
          fill={shade(B, 30)}
          stroke={mix(A, 40, '#ffd36b')}
          strokeWidth="3"
        />
        <ellipse cx="400" cy="172" rx="46" ry="9" fill="#fff1c0" opacity="0.9" />
        <rect x="350" y="170" width="100" height="46" rx="4" fill={k.url('wood')} />
        <g fill={mix(A, 40, '#ffd36b')}>
          <rect x="364" y="170" width="8" height="46" />
          <rect x="428" y="170" width="8" height="46" />
          <rect x="350" y="170" width="100" height="6" />
          <rect x="391" y="180" width="18" height="16" rx="2" />
        </g>
        <circle cx="400" cy="187" r="2.4" fill={shade(B, 30)} />
        <g className="sc-bob" style={time(3, 0, { '--a': '5px' })}>
          <path d="M400 76L418 94L400 120L382 94Z" fill={k.url('gem')} />
          <path d="M400 76L408 94L400 120L392 94Z" fill="#fff" opacity="0.35" />
          <path d="M382 94H418" stroke="#fff" strokeOpacity="0.6" />
        </g>
        <Glint x={330} y={120} size={8} t={2.8} />
        <Glint x={470} y={110} size={7} t={3.2} d={1} />
        <Glint x={262} y={196} size={6} t={2.6} d={2} color="#fff3c4" />
        <Glint x={556} y={198} size={7} t={3} d={0.5} color="#fff3c4" />
        <Glint x={418} y={70} size={5} t={2.2} d={1.4} />
        <Glint x={300} y={60} size={5} t={3.6} d={2.4} />
        <Glint x={510} y={150} size={5} t={2.9} d={0.8} />
      </>
    )
  },

  bossgate: (k) => {
    const runes = Array.from({ length: 12 }, (_, i) => {
      const glyphs = [
        'M-3 -4L3 4M3 -4L-3 4',
        'M0 -5V5M-4 -1H4',
        'M-4 4L0 -4L4 4Z',
        'M-4 -4H4L0 4Z',
        'M-3 -5V5M-3 0L3 -5M-3 0L3 5',
      ]
      return (
        <path
          key={i}
          d={glyphs[i % glyphs.length]}
          transform={'rotate(' + i * 30 + ' 400 120) translate(400 79)'}
        />
      )
    })
    return (
      <>
        <defs>
          <Linear
            id={k.id('bg')}
            stops={[
              [0, shade(B, 25)],
              [1, mix(B, 45, '#3a0d1a')],
            ]}
          />
          <Glow id={k.id('glow')} color={A} opacity={0.6} />
          <Linear
            id={k.id('stone')}
            stops={[
              [0, mix(B, 30, '#4a4554')],
              [1, mix(B, 30, '#24212b')],
            ]}
          />
          <Linear
            id={k.id('fog')}
            stops={[
              [0, '#fff', 0],
              [1, '#fff', 0.12],
            ]}
          />
        </defs>
        <rect width="800" height="250" fill={k.url('bg')} />
        <ellipse
          cx="400"
          cy="120"
          rx="260"
          ry="140"
          fill={k.url('glow')}
          className="sc-pulse"
          style={time(3.5)}
        />
        <path d="M282 214V78Q400 -6 518 78V214Z" fill={k.url('stone')} />
        <path d="M300 214V86Q400 16 500 86V214Z" fill={shade(B, 20)} />
        <g fill="none" stroke="#fff" strokeOpacity="0.08" strokeWidth="2">
          <path d="M314 200V96Q350 66 388 56V200ZM412 200V56Q450 66 486 96V200Z" />
        </g>
        <path
          d="M400 30V214"
          stroke={A}
          strokeWidth="9"
          opacity="0.25"
          className="sc-pulse"
          style={time(2)}
        />
        <path d="M400 30V214" stroke={tint(A, 60)} strokeWidth="2" />
        <circle cx="400" cy="120" r="50" fill={k.url('glow')} />
        <g
          className="sc-turn"
          style={time(30, 0, { transformOrigin: '400px 120px' })}
          fill="none"
          stroke={tint(A, 50)}
          strokeWidth="2"
        >
          <circle cx="400" cy="120" r="46" />
          {runes}
        </g>
        <g
          className="sc-turn sc-back"
          style={time(40, 0, { transformOrigin: '400px 120px' })}
          fill="none"
          stroke={A}
          strokeWidth="1.6"
        >
          <circle cx="400" cy="120" r="32" strokeDasharray="6 5" />
          <path d="M400 92L424 134H376ZM400 148L376 106H424Z" />
        </g>
        <circle cx="400" cy="120" r="7" fill={tint(A, 70)} className="sc-pulse" style={time(1.6)} />
        <path d="M250 250L270 236H530L550 250Z" fill={shade(B, 40)} />
        <path d="M280 236L296 224H504L520 236Z" fill={shade(B, 50)} />
        <path d="M306 224L318 214H482L494 224Z" fill={shade(B, 60)} />
        {[210, 590].map((x, i) => (
          <g key={x}>
            <rect x={x - 18} y="78" width="36" height="172" fill={k.url('stone')} />
            <rect x={x - 26} y="70" width="52" height="10" fill={shade(B, 40)} />
            <path
              d={'M' + (x - 22) + ' 60H' + (x + 22) + 'L' + (x + 14) + ' 72H' + (x - 14) + 'Z'}
              fill={shade(B, 50)}
            />
            <circle cx={x} cy="40" r="44" fill={k.url('glow')} className="sc-flicker" style={time(2.4, i)} />
            <g transform={'translate(' + x + ' 62)'}>
              <Flame s={0.9} t={1.2} d={i * 0.6} />
            </g>
          </g>
        ))}
        <Embers k={k} n={8} x={210} y={50} spread={20} />
        <Embers k={k} n={8} x={590} y={50} spread={20} />
        <Pan t={36}>
          <g fill={k.url('fog')}>
            <ellipse cx="120" cy="240" rx="180" ry="22" />
            <ellipse cx="480" cy="246" rx="220" ry="20" />
          </g>
        </Pan>
      </>
    )
  },

  dungeon: (k) => {
    const torches = [190, 610]
    const chain = (x: number, d: number) => (
      <g className="sc-sway" style={time(4, d, { transformOrigin: x + 'px 0px', '--a': '2.5deg' })}>
        <g fill="none" stroke={mix(B, 30, '#55525e')} strokeWidth="1.6">
          {Array.from({ length: 9 }, (_, i) => (
            <ellipse key={i} cx={x} cy={4 + i * 8} rx={i % 2 ? 1.2 : 2.6} ry="4.5" />
          ))}
        </g>
      </g>
    )
    return (
      <>
        <defs>
          <pattern id={k.id('bricks')} width="40" height="20" patternUnits="userSpaceOnUse">
            <rect width="40" height="20" fill={mix(B, 35, '#3a3440')} />
            <path d="M0 0.5H40M0 10.5H40M20 0V10M0.5 10V20" stroke="#000" strokeOpacity="0.45" />
          </pattern>
          <radialGradient id={k.id('shadow')}>
            <stop offset="0.3" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.75" />
          </radialGradient>
          <Glow id={k.id('torch')} color="#ffa64d" opacity={0.6} />
          <Glow id={k.id('deep')} color={A} opacity={0.6} />
          <clipPath id={k.id('door')}>
            <path d="M340 250V124Q400 62 460 124V250Z" />
          </clipPath>
        </defs>
        <rect width="800" height="250" fill={k.url('bricks')} />
        {torches.map((x, i) => (
          <circle
            key={x}
            cx={x}
            cy="96"
            r="150"
            fill={k.url('torch')}
            className="sc-flicker"
            style={time(2.2 + i * 0.5, i)}
          />
        ))}
        <rect x="-100" y="-200" width="1000" height="650" fill={k.url('shadow')} />
        <path d="M326 250V122Q400 46 474 122V250Z" fill={mix(B, 30, '#4b4552')} />
        <path d="M340 250V124Q400 62 460 124V250Z" fill="#05040a" />
        <g clipPath={k.url('door')}>
          <ellipse
            cx="400"
            cy="210"
            rx="70"
            ry="70"
            fill={k.url('deep')}
            className="sc-pulse"
            style={time(3)}
          />
          <g stroke={mix(B, 30, '#2b2a33')} strokeWidth="4">
            {Array.from({ length: 8 }, (_, i) => (
              <path key={i} d={'M' + (346 + i * 15) + ' 60V250'} />
            ))}
            <path d="M330 150H470M330 200H470" />
          </g>
        </g>
        {[80, 690].map((x, i) => (
          <g
            key={x}
            className="sc-sway"
            style={time(5, i * 2, { transformOrigin: x + 15 + 'px 20px', '--a': '1.5deg' })}
          >
            <path d={'M' + x + ' 20h30v80l-15-10-15 10Z'} fill={mix(A, 55, '#5a1020')} />
            <path d={'M' + (x + 15) + ' 40l8 14-8 14-8-14Z'} fill={tint(A, 60)} />
          </g>
        ))}
        {chain(280, 0)}
        {chain(520, 1.5)}
        {torches.map((x, i) => (
          <g key={x}>
            <path d={'M' + (x - 8) + ' 120h16l-4 22h-8Z'} fill={mix(B, 30, '#2b2a33')} />
            <path d={'M' + (x - 11) + ' 112h22l-3 8h-16Z'} fill={mix(B, 30, '#55525e')} />
            <g transform={'translate(' + x + ' 113)'}>
              <Flame s={0.8} t={1.1 + i * 0.2} d={i * 0.5} />
            </g>
          </g>
        ))}
        <path
          d="M0 236H800M0 244H800M90 236L70 250M250 236 240 250M560 236 570 250M720 236 740 250"
          stroke="#000"
          strokeOpacity="0.4"
        />
        <Embers k={k} n={10} x={400} y={200} spread={700} color="#f3e2c0" rise={60} />
      </>
    )
  },

  crystalcave: (k) => {
    const cluster = (x: number, y: number, n: number, max: number, flip = false) =>
      Array.from({ length: n }, (_, i) => {
        const tilt = (flip ? 180 : 0) + (i - (n - 1) / 2) * 16 + (k.r() - 0.5) * 8
        const h = f(max * (0.4 + k.r() * 0.6) * (i === Math.floor(n / 2) ? 1.2 : 0.85))
        return (
          <Crystal
            key={i}
            x={f(x + (i - (n - 1) / 2) * 10)}
            y={y}
            h={h}
            w={f(6 + k.r() * 6)}
            tilt={f(tilt)}
            fill={k.url(i % 2 ? 'c1' : 'c2')}
          />
        )
      })
    return (
      <>
        <defs>
          <Linear
            id={k.id('bg')}
            stops={[
              [0, shade(B, 22)],
              [1, mix(B, 55, A)],
            ]}
          />
          <Linear
            id={k.id('c1')}
            stops={[
              [0, tint(A, 65)],
              [0.5, A],
              [1, shade(A, 45)],
            ]}
          />
          <Linear
            id={k.id('c2')}
            stops={[
              [0, tint(mix(A, 50, '#b47bff'), 60)],
              [0.5, mix(A, 50, '#b47bff')],
              [1, shade(A, 35)],
            ]}
          />
          <Glow id={k.id('glow')} color={A} opacity={0.55} />
          <Glow id={k.id('violet')} color={mix(A, 40, '#9d6bff')} opacity={0.5} />
        </defs>
        <rect width="800" height="250" fill={k.url('bg')} />
        <ellipse
          cx="200"
          cy="200"
          rx="200"
          ry="110"
          fill={k.url('glow')}
          className="sc-pulse"
          style={time(3.4)}
        />
        <ellipse
          cx="610"
          cy="180"
          rx="210"
          ry="120"
          fill={k.url('violet')}
          className="sc-pulse"
          style={time(4.2, 1)}
        />
        <path
          d="M0 0H800V26L770 50 750 22 724 58 700 24 670 40 640 18 600 46 572 20 540 34 500 16 470 44 440 22 400 36 360 18 330 48 300 20 260 40 230 16 200 52 170 22 140 44 110 18 80 50 50 24 20 46 0 30Z"
          fill="#07060d"
        />
        <path
          d="M0 250V214L40 206 90 220 150 210 230 224 330 216 420 226 520 214 600 222 700 208 760 218 800 210V250Z"
          fill="#07060d"
        />
        {cluster(150, 236, 5, 90)}
        {cluster(640, 232, 6, 100)}
        {cluster(400, 240, 3, 44)}
        {cluster(300, 22, 3, 46, true)}
        {cluster(560, 24, 4, 54, true)}
        <Glint x={150} y={110} size={8} t={3} />
        <Glint x={646} y={100} size={9} t={3.4} d={1.2} />
        <Glint x={402} y={180} size={6} t={2.6} d={0.6} />
        <Glint x={300} y={78} size={6} t={3.8} d={2} />
        <Glint x={566} y={90} size={6} t={2.9} d={1.8} />
        <Embers k={k} n={16} x={400} y={230} spread={760} color={tint(A, 70)} rise={140} />
      </>
    )
  },

  skyislands: (k) => {
    const cloud = (x: number, y: number, s: number) => (
      <g transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'}>
        <circle cx="0" cy="0" r="18" />
        <circle cx="22" cy="-8" r="22" />
        <circle cx="46" cy="0" r="16" />
        <rect x="0" y="-2" width="46" height="18" />
      </g>
    )
    return (
      <>
        <defs>
          <Linear
            id={k.id('sky')}
            stops={[
              [0, mix(B, 45, '#3f73d8')],
              [1, tint(A, 70)],
            ]}
          />
          <Glow id={k.id('sun')} color="#fff6d6" opacity={0.9} />
          <pattern id={k.id('fall')} width="14" height="24" patternUnits="userSpaceOnUse">
            <rect width="14" height="24" fill={mix(A, 30, '#8fd8ff')} />
            <rect x="3" width="2" height="12" fill="#fff" opacity="0.7" />
            <rect x="9" y="10" width="2" height="10" fill="#fff" opacity="0.5" />
          </pattern>
          <clipPath id={k.id('stream')}>
            <rect x="448" y="128" width="14" height="140" />
          </clipPath>
        </defs>
        <rect width="800" height="250" fill={k.url('sky')} />
        <circle cx="150" cy="50" r="90" fill={k.url('sun')} />
        <Pan t={150}>
          <g fill="#fff" opacity="0.5">
            {cloud(60, 60, 0.8)}
            {cloud(420, 40, 0.6)}
            {cloud(660, 90, 0.9)}
          </g>
        </Pan>
        <g className="sc-bob" style={time(7, 0, { '--a': '4px' })}>
          <Island x={150} y={100} w={100}>
            <Tree x={130} y={98} s={0.9} />
            <Tree x={160} y={96} s={1.1} />
          </Island>
        </g>
        <g className="sc-bob" style={time(8, 2, { '--a': '5px' })}>
          <Island x={650} y={70} w={120}>
            <Tree x={630} y={68} />
            <Tree x={672} y={67} s={0.8} />
            <path d="M650 66v-22l12 6-12 6" stroke="#5b3b25" strokeWidth="1.5" fill={tint(A, 40)} />
          </Island>
        </g>
        <g className="sc-bob" style={time(9, 1, { '--a': '5px' })}>
          <g clipPath={k.url('stream')}>
            <rect
              className="sc-move"
              x="448"
              y="104"
              width="14"
              height="168"
              fill={k.url('fall')}
              style={time(0.6, 0, { '--y': '24px' })}
            />
          </g>
          <Island x={400} y={124} w={180}>
            <Tree x={350} y={122} s={1.2} />
            <Tree x={380} y={118} s={1.4} />
            <Tree x={420} y={119} />
            <path d="M398 120h16v-14l-8-7-8 7Z" fill={mix(B, 30, '#e8e0d0')} />
            <path d="M396 106l10-9 10 9" stroke={mix(A, 50, '#c0392b')} strokeWidth="3" fill="none" />
          </Island>
        </g>
        <g className="sc-bob" style={time(6, 3, { '--a': '3px' })}>
          <Island x={560} y={172} w={50} />
        </g>
        <g
          className="sc-move"
          style={time(16, 4, { '--x': '960px' })}
          fill="none"
          stroke={shade(B, 40)}
          strokeWidth="1.6"
          strokeLinecap="round"
        >
          <path d="M-60 60l6 4 6-4M-40 52l5 3 5-3M-30 68l5 3 5-3" />
        </g>
        <Pan t={70} back>
          <g fill="#fff" opacity="0.85">
            {cloud(0, 240, 1.3)}
            {cloud(170, 236, 1)}
            {cloud(300, 244, 1.4)}
            {cloud(480, 238, 1.1)}
            {cloud(640, 244, 1.3)}
            {cloud(760, 240, 1)}
          </g>
        </Pan>
      </>
    )
  },

  forestglade: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('sky')}
          stops={[
            [0, shade(B, 30)],
            [1, mix(B, 50, '#1d4a50')],
          ]}
        />
        <Glow id={k.id('moon')} color={tint(A, 70)} opacity={0.45} />
        <Glow id={k.id('shroom')} color={A} opacity={0.7} />
        <Glow id={k.id('fly')} color="#f4ffa8" opacity={0.8} />
      </defs>
      <rect width="800" height="250" fill={k.url('sky')} />
      <Stars k={k} n={40} h={110} />
      <circle cx="620" cy="56" r="80" fill={k.url('moon')} />
      <circle cx="620" cy="56" r="20" fill="#f6f4e8" />
      <path d={pines(k, 190, 40, 80, 26)} fill={mix(B, 45, '#2f5a5c')} opacity="0.7" />
      <rect y="188" width="800" height="62" fill={mix(B, 45, '#2f5a5c')} opacity="0.7" />
      <Pan t={60}>
        <g fill="#fff" opacity="0.07">
          <ellipse cx="200" cy="196" rx="260" ry="16" />
          <ellipse cx="620" cy="206" rx="220" ry="12" />
        </g>
      </Pan>
      <path d={pines(k, 222, 60, 110, 34)} fill={shade(mix(B, 50, '#1d3b3f'), 60)} />
      <rect y="220" width="800" height="30" fill={shade(mix(B, 50, '#1d3b3f'), 60)} />
      <path d={pines(k, 252, 110, 170, 40, -40, 190)} fill="#040608" />
      <path d={pines(k, 252, 110, 170, 40, 620, 840)} fill="#040608" />
      <rect y="240" width="800" height="10" fill="#040608" />
      {[
        [262, 238, 1],
        [290, 242, 0.7],
        [524, 240, 0.9],
        [548, 243, 0.6],
      ].map(([x, y, s], i) => (
        <g key={i}>
          <circle
            cx={x}
            cy={y - 6 * s}
            r={22 * s}
            fill={k.url('shroom')}
            className="sc-pulse"
            style={time(2.6, i)}
          />
          <path
            d={'M' + (x - 1.5 * s) + ' ' + y + 'v' + -8 * s + 'h' + 3 * s + 'v' + 8 * s + 'Z'}
            fill="#e8e2d0"
          />
          <path
            d={'M' + (x - 8 * s) + ' ' + (y - 7 * s) + 'q' + 8 * s + ' ' + -12 * s + ' ' + 16 * s + ' 0Z'}
            fill={tint(A, 35)}
          />
        </g>
      ))}
      {Array.from({ length: 20 }, (_, i) => (
        <g
          key={i}
          className="sc-firefly"
          style={time(5 + k.r() * 5, k.r() * 9, {
            '--x': f(10 + k.r() * 24) + 'px',
            '--y': f(8 + k.r() * 16) + 'px',
          })}
        >
          <circle cx={f(40 + k.r() * 720)} cy={f(120 + k.r() * 110)} r="5" fill={k.url('fly')} />
        </g>
      ))}
    </>
  ),

  portal: (k) => {
    const arcs = Array.from({ length: 9 }, (_, i) => {
      const r = 30 + i * 8
      const a = k.r() * Math.PI * 2
      const b = a + 1.2 + k.r() * 2
      return (
        <path
          key={i}
          d={
            'M' +
            f(r * Math.cos(a)) +
            ' ' +
            f(r * Math.sin(a)) +
            'A' +
            r +
            ' ' +
            r +
            ' 0 0 1 ' +
            f(r * Math.cos(b)) +
            ' ' +
            f(r * Math.sin(b))
          }
          stroke={i % 3 ? tint(A, 50) : '#fff'}
          strokeWidth={f(2 + k.r() * 3)}
          strokeOpacity={f(0.5 + k.r() * 0.5)}
          fill="none"
          strokeLinecap="round"
        />
      )
    })
    return (
      <>
        <defs>
          <Linear
            id={k.id('bg')}
            stops={[
              [0, shade(B, 22)],
              [1, shade(B, 45)],
            ]}
          />
          <radialGradient id={k.id('core')}>
            <stop stopColor="#05030a" />
            <stop offset="0.55" stopColor={mix(A, 40, '#1a0b33')} />
            <stop offset="1" stopColor={tint(A, 40)} />
          </radialGradient>
          <Glow id={k.id('glow')} color={A} opacity={0.6} />
          <Linear
            id={k.id('stone')}
            stops={[
              [0, mix(B, 30, '#5a5566')],
              [1, mix(B, 30, '#26232d')],
            ]}
          />
        </defs>
        <rect width="800" height="250" fill={k.url('bg')} />
        <Stars k={k} n={40} h={120} />
        <ellipse
          cx="400"
          cy="118"
          rx="150"
          ry="150"
          fill={k.url('glow')}
          className="sc-pulse"
          style={time(2.6)}
        />
        <ellipse cx="400" cy="228" rx="190" ry="20" fill={mix(B, 30, '#3a3644')} />
        <ellipse
          cx="400"
          cy="226"
          rx="140"
          ry="12"
          fill={A}
          opacity="0.3"
          className="sc-pulse"
          style={time(2.6, 1)}
        />
        <g transform="translate(400 120) scale(0.62 1)">
          <circle r="98" fill={k.url('core')} />
          <g className="sc-spin" style={time(7)}>
            <circle r="100" fill="none" />
            {arcs.slice(0, 5)}
          </g>
          <g className="sc-spin sc-back" style={time(11)}>
            <circle r="100" fill="none" />
            {arcs.slice(5)}
          </g>
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2
            return (
              <circle
                key={i}
                className="sc-float"
                cx={f(150 * Math.cos(a))}
                cy={f(120 * Math.sin(a))}
                r="2.2"
                fill={tint(A, 70)}
                style={time(2.4, i * 0.24, {
                  '--x': f(-150 * Math.cos(a)) + 'px',
                  '--y': f(-120 * Math.sin(a)) + 'px',
                })}
              />
            )
          })}
        </g>
        <ellipse cx="400" cy="120" rx="64" ry="102" fill="none" stroke={tint(A, 60)} strokeWidth="3" />
        {[220, 580].map((x, i) => (
          <g key={x}>
            <path
              d={
                'M' +
                (x - 24) +
                ' 232L' +
                (x - 18) +
                ' 60L' +
                x +
                ' 46L' +
                (x + 18) +
                ' 62L' +
                (x + 24) +
                ' 232Z'
              }
              fill={k.url('stone')}
            />
            <path
              d={
                'M' +
                x +
                ' 90v20M' +
                (x - 6) +
                ' 100h12M' +
                (x - 6) +
                ' 140l6 -10 6 10M' +
                x +
                ' 170v14M' +
                (x - 5) +
                ' 184h10'
              }
              stroke={tint(A, 50)}
              strokeWidth="2.4"
              fill="none"
              className="sc-pulse"
              style={time(2, i)}
            />
          </g>
        ))}
      </>
    )
  },
}

export const wildArt: Record<string, Art> = {
  lavacavern: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('bg')}
          stops={[
            [0, shade(mix(B, 50, '#3a0d0a'), 30)],
            [1, mix(B, 30, '#a2311a')],
          ]}
        />
        <Linear
          id={k.id('lava')}
          stops={[
            [0, '#ffe36b'],
            [0.3, '#ff8a2a'],
            [1, '#c2261a'],
          ]}
        />
        <Glow id={k.id('glow')} color="#ff6a2a" opacity={0.6} />
        <pattern id={k.id('flow')} width="40" height="24" patternUnits="userSpaceOnUse">
          <rect width="40" height="24" fill="#ff7a24" />
          <rect x="6" width="6" height="14" fill="#ffd25a" opacity="0.8" />
          <rect x="24" y="8" width="5" height="12" fill="#ffe89a" opacity="0.7" />
        </pattern>
        <clipPath id={k.id('fall')}>
          <path d="M600 40Q610 30 630 40V210H600Z" />
        </clipPath>
      </defs>
      <rect width="800" height="250" fill={k.url('bg')} />
      <ellipse
        cx="400"
        cy="250"
        rx="460"
        ry="140"
        fill={k.url('glow')}
        className="sc-pulse"
        style={time(3)}
      />
      <path
        d="M0 0H800V40L760 70 740 40 700 90 680 50 640 60 600 30 560 70 530 40 480 80 450 40 400 66 360 34 320 74 290 40 250 86 220 50 180 70 140 36 100 80 70 40 30 66 0 50Z"
        fill="#100607"
      />
      <path
        d="M0 250V110L50 120 90 160 120 150 150 200 170 250ZM800 250V96L760 110 720 150 690 160 670 210 660 250Z"
        fill="#180808"
      />
      <g clipPath={k.url('fall')}>
        <rect
          className="sc-move"
          x="600"
          y="16"
          width="30"
          height="220"
          fill={k.url('flow')}
          style={time(0.8, 0, { '--y': '24px' })}
        />
      </g>
      <ellipse
        cx="615"
        cy="206"
        rx="40"
        ry="10"
        fill="#ffd25a"
        opacity="0.6"
        className="sc-pulse"
        style={time(1.2)}
      />
      <path d="M0 206Q100 196 200 204T400 202T600 206T800 200V250H0Z" fill={k.url('lava')} />
      <Pan t={26}>
        <g fill="#ffe89a" opacity="0.5">
          {Array.from({ length: 9 }, (_, i) => (
            <ellipse key={i} cx={i * 92 + 30} cy={214 + (i % 3) * 10} rx={22 + (i % 4) * 8} ry="2" />
          ))}
        </g>
        <g fill="#8a1a10" opacity="0.5">
          {Array.from({ length: 6 }, (_, i) => (
            <ellipse key={i} cx={i * 140 + 80} cy={232 + (i % 2) * 8} rx="30" ry="4" />
          ))}
        </g>
      </Pan>
      <Embers k={k} n={22} x={400} y={210} spread={760} rise={170} />
    </>
  ),

  frozenpeaks: (k) => {
    const far: [number, number][] = [
      [70, 120],
      [200, 90],
      [330, 105],
      [470, 100],
      [620, 85],
      [760, 110],
    ]
    const near: [number, number][] = [
      [120, 140],
      [300, 126],
      [520, 134],
      [700, 120],
    ]
    const ridge = (peaks: [number, number][], base: number) =>
      'M0 ' +
      base +
      peaks.map(([x, y]) => 'L' + (x - 70) + ' ' + (base - 10) + 'L' + x + ' ' + y).join('') +
      'L800 ' +
      base +
      'V250H0Z'
    const caps = (peaks: [number, number][]) =>
      peaks
        .map(
          ([x, y]) =>
            'M' +
            (x - 16) +
            ' ' +
            (y + 16) +
            'L' +
            x +
            ' ' +
            y +
            'L' +
            (x + 16) +
            ' ' +
            (y + 16) +
            'L' +
            (x + 7) +
            ' ' +
            (y + 11) +
            'L' +
            x +
            ' ' +
            (y + 18) +
            'L' +
            (x - 7) +
            ' ' +
            (y + 11) +
            'Z',
        )
        .join('')
    const ribbon =
      'M-60 90C120 40 260 120 420 70S700 30 860 80L860 130C700 90 560 150 420 120S120 100 -60 140Z'
    return (
      <>
        <defs>
          <Linear
            id={k.id('sky')}
            stops={[
              [0, shade(B, 25)],
              [0.7, mix(B, 50, '#1d3b6b')],
              [1, mix(B, 40, '#6d8fc0')],
            ]}
          />
          <Linear
            id={k.id('a1')}
            stops={[
              [0, mix(A, 40, '#4dffb5'), 0],
              [0.5, mix(A, 40, '#4dffb5'), 0.6],
              [1, mix(A, 40, '#4dffb5'), 0],
            ]}
          />
          <Linear
            id={k.id('a2')}
            stops={[
              [0, mix(A, 40, '#c070ff'), 0],
              [0.5, mix(A, 40, '#c070ff'), 0.45],
              [1, mix(A, 40, '#c070ff'), 0],
            ]}
          />
          <Linear
            id={k.id('lake')}
            stops={[
              [0, mix(B, 40, '#8fb4e0')],
              [1, shade(B, 40)],
            ]}
          />
        </defs>
        <rect width="800" height="250" fill={k.url('sky')} />
        <Stars k={k} n={60} h={150} />
        <path className="sc-aurora" d={ribbon} fill={k.url('a1')} style={time(11)} />
        <g transform="translate(0 -26) scale(1 0.8)">
          <path className="sc-aurora" d={ribbon} fill={k.url('a2')} style={time(14, 5)} />
        </g>
        <g transform="translate(60 18) scale(1 0.7)">
          <path className="sc-aurora" d={ribbon} fill={k.url('a1')} style={time(9, 3)} />
        </g>
        <path d={ridge(far, 190)} fill={mix(B, 50, '#6a86b4')} />
        <path d={caps(far)} fill="#f2f7ff" opacity="0.9" />
        <path d={ridge(near, 206)} fill={mix(B, 55, '#2f4670')} />
        <path d={caps(near)} fill="#ffffff" />
        <rect y="206" width="800" height="44" fill={k.url('lake')} />
        <Pan t={30}>
          <g stroke="#fff" strokeOpacity="0.3" strokeWidth="1.4">
            <path d="M40 216h60M180 226h90M360 218h50M520 232h80M660 220h60" />
          </g>
        </Pan>
        <path d={pines(k, 210, 14, 26, 18, 0, 160)} fill={shade(B, 30)} />
        <path d={pines(k, 210, 14, 30, 18, 620, 800)} fill={shade(B, 30)} />
        <g fill="#fff">
          {Array.from({ length: 28 }, (_, i) => (
            <circle
              key={i}
              className="sc-float"
              cx={f(k.r() * 800)}
              cy={f(k.r() * 120 - 20)}
              r={f(0.8 + k.r() * 1.4)}
              style={time(6 + k.r() * 6, k.r() * 12, {
                '--x': f(-20 + k.r() * 40) + 'px',
                '--y': '150px',
                '--o': '0.85',
              })}
            />
          ))}
        </g>
      </>
    )
  },

  sunkenruins: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('water')}
          stops={[
            [0, mix(A, 35, '#3fd0d8')],
            [0.45, mix(B, 55, '#0b4a5c')],
            [1, shade(B, 30)],
          ]}
        />
        <Linear
          id={k.id('ray')}
          stops={[
            [0, '#fff', 0.3],
            [1, '#fff', 0],
          ]}
        />
        <Linear
          id={k.id('stone')}
          stops={[
            [0, mix(B, 40, '#5e8f92')],
            [1, mix(B, 40, '#24474d')],
          ]}
        />
      </defs>
      <rect width="800" height="250" fill={k.url('water')} />
      {[120, 270, 430, 580, 700].map((x, i) => (
        <path
          key={x}
          className="sc-sway"
          d={'M' + (x - 10) + ' 0H' + (x + 14) + 'L' + (x + 70) + ' 250H' + (x - 40) + 'Z'}
          fill={k.url('ray')}
          style={time(6 + i, i * 1.3, { transformOrigin: x + 'px 0px', '--a': '4deg' })}
        />
      ))}
      <Pan t={18}>
        <path
          d="M0 6Q25 0 50 6T100 6T150 6T200 6T250 6T300 6T350 6T400 6T450 6T500 6T550 6T600 6T650 6T700 6T750 6T800 6V0H0Z"
          fill="#fff"
          opacity="0.25"
        />
      </Pan>
      <g fill={k.url('stone')}>
        <path d="M200 250V150H180V138H260V150H240V250Z" />
        <path d="M330 250V170L340 160 352 176 364 164 370 172V250Z" />
        <path d="M480 250V120Q560 60 640 120V250H612V130Q560 92 508 130V250Z" />
        <path d="M470 118H650V106H470Z" />
        <path d="M80 250L110 214 190 232 170 250Z" />
      </g>
      <g fill="#000" opacity="0.2">
        <path d="M224 250V150H240V250ZM620 250V124H640V250Z" />
      </g>
      <path d="M0 236Q100 224 200 236T400 232T600 238T800 230V250H0Z" fill={mix(B, 35, '#c9b98a')} />
      {[60, 150, 290, 420, 460, 700, 740].map((x, i) => (
        <path
          key={x}
          className="sc-sway"
          d={
            'M' + x + ' 240Q' + (x - 10) + ' 200 ' + (x + 2) + ' 170Q' + (x + 8) + ' 200 ' + (x + 6) + ' 240Z'
          }
          fill={mix(A, 25, '#3fbf7f')}
          style={time(3 + (i % 3), i * 0.7, { transformOrigin: x + 3 + 'px 240px', '--a': '7deg' })}
        />
      ))}
      <g className="sc-move" style={time(30, 8, { '--x': '-980px' })} fill={shade(B, 40)} opacity="0.7">
        <path d="M860 90q14 -8 28 0l8 -6v12l-8 -6q-14 8 -28 0Z" />
        <path d="M900 104q10 -6 20 0l6 -4v8l-6 -4q-10 6 -20 0Z" />
        <path d="M884 76q10 -6 20 0l6 -4v8l-6 -4q-10 6 -20 0Z" />
      </g>
      <g fill="none" stroke="#fff" strokeOpacity="0.7">
        {Array.from({ length: 14 }, (_, i) => (
          <circle
            key={i}
            className="sc-float"
            cx={f(100 + k.r() * 600)}
            cy={f(200 + k.r() * 40)}
            r={f(1.5 + k.r() * 3)}
            style={time(4 + k.r() * 4, k.r() * 8, {
              '--x': f(-10 + k.r() * 20) + 'px',
              '--y': '-200px',
              '--o': '0.9',
            })}
          />
        ))}
      </g>
    </>
  ),

  blossomdojo: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('sky')}
          stops={[
            [0, mix(B, 70, '#2a1840')],
            [0.55, mix(A, 45, '#ff8a6b')],
            [1, '#ffd2a1'],
          ]}
        />
        <Glow id={k.id('sun')} color="#fff0c8" opacity={0.85} />
        <Glow id={k.id('lamp')} color="#ffb35c" opacity={0.8} />
      </defs>
      <rect width="800" height="250" fill={k.url('sky')} />
      <circle cx="360" cy="140" r="130" fill={k.url('sun')} />
      <circle cx="360" cy="140" r="56" fill="#fff3d6" opacity="0.9" />
      <path
        d="M0 180Q120 130 220 160T440 150T640 140T800 156V250H0Z"
        fill={mix(B, 45, '#b0607a')}
        opacity="0.6"
      />
      <path d="M0 200Q160 170 300 196T560 186T800 190V250H0Z" fill={mix(B, 60, '#5a2c4a')} opacity="0.85" />
      <g fill={shade(B, 25)}>
        <rect x="470" y="200" width="220" height="14" />
        <rect x="500" y="152" width="160" height="48" />
        <path d="M456 154Q520 146 540 128H620Q640 146 704 154L694 162Q580 148 466 162Z" />
        <rect x="535" y="104" width="90" height="26" />
        <path d="M498 106Q550 98 565 80H595Q610 98 662 106L652 112Q580 100 508 112Z" />
        <path d="M578 80V66h4v14Z" />
        <rect y="212" width="800" height="38" />
      </g>
      <g fill="#ffd59a" opacity="0.75">
        <rect x="514" y="164" width="34" height="28" />
        <rect x="612" y="164" width="34" height="28" />
        <rect x="548" y="112" width="64" height="14" />
      </g>
      <path
        d="M531 164v28M514 178h34M629 164v28M612 178h34M580 112v14"
        stroke={shade(B, 25)}
        strokeWidth="1.5"
      />
      {[482, 678].map((x, i) => (
        <g key={x}>
          <path d={'M' + x + ' 158v8'} stroke={shade(B, 25)} />
          <circle cx={x} cy="174" r="22" fill={k.url('lamp')} className="sc-pulse" style={time(2.4, i)} />
          <rect x={x - 5} y="166" width="10" height="14" rx="4" fill="#ffb35c" />
        </g>
      ))}
      <path
        d="M40 250C60 200 70 150 120 100S220 40 300 30M96 130Q60 100 20 96M160 76Q170 40 210 20"
        stroke={shade(B, 20)}
        strokeWidth="9"
        fill="none"
        strokeLinecap="round"
      />
      <g fill={mix('#ffb7d5', 75, A)}>
        {Array.from({ length: 34 }, (_, i) => (
          <circle
            key={i}
            cx={f(10 + k.r() * 320)}
            cy={f(k.r() * 120 - 6)}
            r={f(8 + k.r() * 14)}
            opacity={f(0.65 + k.r() * 0.35)}
          />
        ))}
      </g>
      <g fill="#fff">
        {Array.from({ length: 16 }, (_, i) => (
          <circle key={i} cx={f(20 + k.r() * 300)} cy={f(k.r() * 110)} r="1.6" opacity="0.8" />
        ))}
      </g>
      <g fill={mix('#ffc4dc', 80, A)}>
        {Array.from({ length: 16 }, (_, i) => (
          <ellipse
            key={i}
            className="sc-float"
            cx={f(80 + k.r() * 560)}
            cy={f(k.r() * 120)}
            rx="3.4"
            ry="2"
            style={time(6 + k.r() * 6, k.r() * 12, {
              '--x': f(-80 - k.r() * 120) + 'px',
              '--y': f(110 + k.r() * 60) + 'px',
              '--rot': '320deg',
            })}
          />
        ))}
      </g>
    </>
  ),

  sandstorm: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('sky')}
          stops={[
            [0, mix(B, 50, '#a8673a')],
            [0.55, mix(A, 30, '#e8b07a')],
            [1, '#f2c48d'],
          ]}
        />
        <Linear
          id={k.id('ruin')}
          stops={[
            [0, mix(B, 40, '#a0704a')],
            [1, mix(B, 40, '#5a3a22')],
          ]}
        />
        <Glow id={k.id('dust')} color="#f6d7a6" opacity={0.5} />
      </defs>
      <rect width="800" height="250" fill={k.url('sky')} />
      <circle cx="600" cy="70" r="32" fill="#fff4dc" opacity="0.55" />
      <path d="M0 180Q140 140 300 170T600 160T800 170V250H0Z" fill={mix(B, 35, '#c98a55')} />
      <g fill={k.url('ruin')}>
        <path d="M200 190V100H216V190ZM290 190V100H306V190ZM196 102Q253 60 310 102V114Q253 76 196 114Z" />
        <path d="M360 190V128L366 120 372 130 378 122V190Z" />
        <path d="M520 196V60L532 40 544 60V196Z" />
        <path d="M600 196V150H640V196ZM596 152H644V144H596Z" />
      </g>
      <path d="M0 212Q180 180 380 206T800 198V250H0Z" fill={mix(B, 30, '#e0a66a')} />
      <Pan t={22}>
        <g fill={k.url('dust')}>
          <ellipse cx="160" cy="150" rx="200" ry="60" />
          <ellipse cx="560" cy="190" rx="240" ry="50" />
        </g>
      </Pan>
      <Pan t={5}>
        <g fill="#fff4dc" opacity="0.4">
          {Array.from({ length: 22 }, (_, i) => (
            <rect
              key={i}
              x={f(k.r() * 800)}
              y={f(40 + k.r() * 200)}
              width={f(30 + k.r() * 70)}
              height="1.2"
              rx="0.6"
            />
          ))}
        </g>
      </Pan>
      <Pan t={2.8}>
        <g fill="#fff8e8" opacity="0.5">
          {Array.from({ length: 14 }, (_, i) => (
            <rect
              key={i}
              x={f(k.r() * 800)}
              y={f(80 + k.r() * 160)}
              width={f(40 + k.r() * 80)}
              height="1.6"
              rx="0.8"
            />
          ))}
        </g>
      </Pan>
    </>
  ),

  stormsky: (k) => {
    const clouds = (y: number, amp: number) => {
      let d = 'M0 ' + y
      for (let x = 0; x < 800; x += 50)
        d += 'Q' + (x + 25) + ' ' + (y - amp - (x % 150 === 0 ? amp : 0)) + ' ' + (x + 50) + ' ' + y
      return d + 'V0H0Z'
    }
    return (
      <>
        <defs>
          <Linear
            id={k.id('sky')}
            stops={[
              [0, shade(mix(B, 50, '#1a2033'), 40)],
              [1, mix(B, 45, '#3a4560')],
            ]}
          />
        </defs>
        <rect width="800" height="250" fill={k.url('sky')} />
        <rect
          width="800"
          height="250"
          fill={tint(A, 60)}
          opacity="0"
          className="sc-flash"
          style={time(7, 0, { '--o': '0.35' })}
        />
        <g
          className="sc-flash"
          opacity="0"
          style={time(7, 0, { '--o': '1' })}
          fill="none"
          strokeLinejoin="round"
        >
          <path
            d="M520 40L500 92 518 96 490 160 508 164 478 230"
            stroke={A}
            strokeWidth="7"
            strokeOpacity="0.4"
          />
          <path
            d="M520 40L500 92 518 96 490 160 508 164 478 230M500 92 470 120M490 160 520 190"
            stroke="#fff"
            strokeWidth="2.2"
          />
        </g>
        <g className="sc-flash" opacity="0" style={time(9, 4, { '--o': '0.9' })} fill="none">
          <path d="M210 50L196 100 210 104 186 170" stroke="#fff" strokeWidth="1.8" />
        </g>
        <Pan t={160}>
          <path d={clouds(70, 18)} fill={mix(B, 40, '#2a3048')} />
        </Pan>
        <Pan t={110} back>
          <path d={clouds(50, 14)} fill={mix(B, 40, '#3a4258')} />
        </Pan>
        <Pan t={80}>
          <path d={clouds(30, 12)} fill={mix(B, 35, '#4a5470')} />
        </Pan>
        <path d="M0 214Q120 196 240 210T480 204T800 206V250H0Z" fill="#0b0d16" />
        <path d={pines(k, 216, 16, 34, 20)} fill="#0b0d16" />
        <path d="M650 210V140M640 160h20M644 180h12" stroke="#0b0d16" strokeWidth="3" />
        <circle cx="650" cy="138" r="2.4" fill="#ff4f5f" className="sc-blink" style={time(2)} />
        <Rain k={k} n={90} color="#cfd8ff" t={0.7} len={18} opacity={0.35} />
      </>
    )
  },

  campfire: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('sky')}
          stops={[
            [0, shade(B, 28)],
            [0.75, mix(B, 55, '#2a3a5c')],
            [1, mix(A, 25, '#5a3a3a')],
          ]}
        />
        <Linear
          id={k.id('band')}
          x2={1}
          y2={1}
          stops={[
            [0, '#fff', 0],
            [0.5, '#fff', 0.12],
            [1, '#fff', 0],
          ]}
        />
        <Glow id={k.id('fire')} color="#ff9a3c" opacity={0.65} />
      </defs>
      <rect width="800" height="250" fill={k.url('sky')} />
      <ellipse cx="400" cy="70" rx="460" ry="36" fill={k.url('band')} transform="rotate(-10 400 70)" />
      <Stars k={k} n={90} h={170} />
      <path
        className="sc-shoot"
        d="M140 30h50"
        stroke="#fff"
        strokeWidth="1.5"
        strokeLinecap="round"
        style={time(8, 3, { '--x': '200px', '--y': '60px' })}
      />
      <path
        d="M0 190L90 140 160 170 260 120 360 168 460 130 560 170 650 126 800 176V250H0Z"
        fill={mix(B, 40, '#1f2a40')}
      />
      <path d={pines(k, 214, 30, 60, 24)} fill={shade(B, 18)} />
      <path d="M0 214Q200 204 400 212T800 210V250H0Z" fill={shade(B, 18)} />
      <circle cx="430" cy="210" r="150" fill={k.url('fire')} className="sc-flicker" style={time(1.8)} />
      <path d="M200 230L250 160 300 230Z" fill={mix(B, 35, '#c9743a')} />
      <path d="M250 160L300 230H270Z" fill="#000" opacity="0.3" />
      <path d="M250 230L240 196 262 230Z" fill="#1a0e08" />
      <path d="M520 230h70v-10h-70Z" fill="#3a2414" />
      <g fill="#3a2414">
        <rect x="404" y="226" width="56" height="7" rx="3" transform="rotate(14 432 229)" />
        <rect x="404" y="226" width="56" height="7" rx="3" transform="rotate(-14 432 229)" />
      </g>
      <g fill="#4a4550">
        {[-34, -20, -6, 8, 22, 34].map((dx) => (
          <ellipse key={dx} cx={432 + dx} cy="236" rx="7" ry="4" />
        ))}
      </g>
      <g transform="translate(432 228)">
        <Flame s={1.2} t={1.1} />
        <g transform="translate(-10 2)">
          <Flame s={0.75} t={0.9} d={0.4} />
        </g>
        <g transform="translate(11 2)">
          <Flame s={0.8} t={1} d={0.7} />
        </g>
      </g>
      <Embers k={k} n={14} x={432} y={200} spread={30} rise={150} />
    </>
  ),
}
