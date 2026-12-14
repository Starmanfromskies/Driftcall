import type { ReactNode } from 'react'
import {
  A,
  B,
  f,
  Glint,
  Glow,
  Linear,
  mix,
  Pan,
  Rain,
  shade,
  Sprite,
  Stars,
  time,
  tint,
  type Art,
} from './scenesKit'

// Retro neon, cyber and deep-space banners. All artwork is original and drawn in an 800 by 250 view box.
export const retroArt: Record<string, Art> = {
  synthgrid: (k) => {
    const horizon = 168
    const depth = 250 - horizon
    return (
      <>
        <defs>
          <Linear
            id={k.id('sky')}
            stops={[
              [0, shade(B, 55)],
              [0.6, mix(B, 45, A)],
              [1, tint(A, 55)],
            ]}
          />
          <Linear
            id={k.id('sun')}
            stops={[
              [0, '#fff7cf'],
              [0.5, tint(A, 45)],
              [1, mix(A, 70, '#ff3d8b')],
            ]}
          />
          <Linear
            id={k.id('floor')}
            stops={[
              [0, shade(B, 45)],
              [1, '#05040c'],
            ]}
          />
          <Glow id={k.id('halo')} color={tint(A, 40)} opacity={0.6} />
          <mask id={k.id('cut')}>
            <rect width="800" height="250" fill="#fff" />
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <rect key={i} x="300" y={f(128 + i * 8 + i * i * 0.8)} width="200" height={f(1.4 + i * 1.1)} />
            ))}
          </mask>
        </defs>
        <rect width="800" height={horizon} fill={k.url('sky')} />
        <Stars k={k} n={44} h={110} />
        <ellipse
          className="sc-pulse"
          style={time(6)}
          cx="400"
          cy="140"
          rx="230"
          ry="120"
          fill={k.url('halo')}
        />
        <circle cx="400" cy="126" r="76" fill={k.url('sun')} mask={k.url('cut')} />
        <g fill={shade(B, 50)} stroke={A} strokeWidth="1.3" strokeLinejoin="round">
          <path d="M-10 168 48 132 92 150 158 100 214 146 252 126 318 168Z" />
          <path d="M480 168 534 138 578 152 640 104 700 144 742 120 810 168Z" />
        </g>
        <path
          d="M158 100 170 168M158 100 120 168M640 104 628 168M640 104 676 168M48 132 60 168M742 120 730 168"
          stroke={A}
          strokeWidth="0.8"
          opacity="0.5"
        />
        <rect y={horizon} width="800" height={depth} fill={k.url('floor')} />
        <g stroke={A} strokeWidth="1.1" opacity="0.75">
          {Array.from({ length: 23 }, (_, i) => (
            <line key={i} x1={400 + (i - 11) * 16} y1={horizon} x2={400 + (i - 11) * 120} y2="250" />
          ))}
          {Array.from({ length: 8 }, (_, i) => {
            const y = f(horizon + depth * ((i + 1) / 8) ** 2)
            return (
              <line
                key={'h' + i}
                className="sc-approach"
                x1="0"
                x2="800"
                y1={y}
                y2={y}
                style={time(4.8, (4.8 * i) / 8, {
                  '--from': f(horizon - y) + 'px',
                  '--to': f(250 - y) + 'px',
                })}
              />
            )
          })}
        </g>
        <rect y={horizon - 1.5} width="800" height="3" fill={tint(A, 60)} />
      </>
    )
  },

  neoncity: (k) => {
    const far: ReactNode[] = []
    for (let x = -10; x < 810;) {
      const w = 22 + k.r() * 30
      const h = 50 + k.r() * 70
      far.push(<rect key={x} x={f(x)} y={f(205 - h)} width={f(w)} height={f(h + 50)} />)
      x += w + 2
    }
    const near: ReactNode[] = []
    const warm: ReactNode[] = []
    const cool: ReactNode[] = []
    for (let x = -20, i = 0; x < 820; i++) {
      const w = 46 + k.r() * 44
      const top = 250 - (70 + k.r() * 100)
      near.push(<rect key={i} x={f(x)} y={f(top)} width={f(w)} height={f(250 - top)} />)
      for (let wy = top + 10; wy < 240; wy += 14)
        for (let wx = x + 7; wx < x + w - 8; wx += 12) {
          const lit = k.r()
          if (lit < 0.7) continue
          const blink = lit > 0.96
          ;(lit > 0.86 ? cool : warm).push(
            <rect
              key={f(wx) + '-' + f(wy)}
              x={f(wx)}
              y={f(wy)}
              width="5"
              height="6"
              className={blink ? 'sc-blink' : undefined}
              style={blink ? time(4 + k.r() * 6, k.r() * 8) : undefined}
            />,
          )
        }
      x += w + 4 + k.r() * 10
    }
    const cars = Array.from({ length: 9 }, (_, i) => {
      const y = f(64 + k.r() * 96)
      const left = i % 3 === 0
      const t = 6 + k.r() * 8
      return (
        <g
          key={i}
          className={left ? 'sc-move sc-back' : 'sc-move'}
          style={time(t, k.r() * t, { '--x': '980px' })}
        >
          <rect x="-90" y={y} width="34" height="2" rx="1" fill={k.url(left ? 'tailL' : 'tail')} />
          <circle cx={left ? -90 : -56} cy={y + 1} r="1.8" fill={left ? '#ff5c7a' : '#fff'} />
        </g>
      )
    })
    return (
      <>
        <defs>
          <Linear
            id={k.id('sky')}
            stops={[
              [0, shade(B, 35)],
              [0.7, mix(B, 55, A)],
              [1, tint(A, 35)],
            ]}
          />
          <Linear
            id={k.id('tail')}
            x2={1}
            y2={0}
            stops={[
              [0, '#fff', 0],
              [1, '#fff', 0.9],
            ]}
          />
          <Linear
            id={k.id('tailL')}
            x2={1}
            y2={0}
            stops={[
              [0, '#ff5c7a', 0.9],
              [1, '#ff5c7a', 0],
            ]}
          />
          <Glow id={k.id('moon')} color={tint(A, 70)} opacity={0.5} />
          <Linear
            id={k.id('haze')}
            stops={[
              [0, A, 0],
              [1, A, 0.35],
            ]}
          />
        </defs>
        <rect width="800" height="250" fill={k.url('sky')} />
        <Stars k={k} n={30} h={90} />
        <circle cx="640" cy="58" r="70" fill={k.url('moon')} />
        <circle cx="640" cy="58" r="24" fill={tint(A, 80)} opacity="0.92" />
        <g fill={mix(B, 55, A)} opacity="0.55">
          {far}
        </g>
        {cars.slice(0, 5)}
        <g fill={shade(B, 30)}>{near}</g>
        <g fill="#ffd98a" opacity="0.85">
          {warm}
        </g>
        <g fill={tint(A, 45)} opacity="0.9">
          {cool}
        </g>
        <g fill="none" strokeWidth="2.2" strokeLinejoin="round">
          <rect
            className="sc-flicker"
            style={time(5)}
            x="118"
            y="196"
            width="48"
            height="16"
            rx="5"
            stroke={A}
          />
          <rect
            className="sc-flicker"
            style={time(7, 3)}
            x="596"
            y="188"
            width="16"
            height="44"
            rx="5"
            stroke="#ff5c9a"
          />
          <path className="sc-flicker" style={time(6, 1)} d="M380 206h40M380 214h26" stroke={tint(A, 50)} />
        </g>
        {cars.slice(5)}
        <rect y="200" width="800" height="50" fill={k.url('haze')} />
      </>
    )
  },

  arcade: (k) => {
    const bulbs: [number, number][] = []
    for (let x = 180; x <= 620; x += 22) bulbs.push([x, 30], [x, 158])
    for (let y = 52; y <= 136; y += 21) bulbs.push([172, y], [628, y])
    const heart = ['.XX.XX.', 'XWXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...']
    const star = [
      '....X....',
      '...XXX...',
      '...XWX...',
      'XXXXWXXXX',
      '.XXXXXXX.',
      '..XXXXX..',
      '..XX.XX..',
      '.XX...XX.',
      '.X.....X.',
    ]
    const coin = ['..XXX..', '.XWYYX.', 'XWYXYYX', 'XWYXYYX', 'XWYXYYX', 'XYYXYYX', '.XYYYX.', '..XXX..']
    return (
      <>
        <defs>
          <Linear
            id={k.id('wall')}
            stops={[
              [0, shade(B, 30)],
              [1, shade(B, 55)],
            ]}
          />
          <Linear
            id={k.id('board')}
            x2={1}
            y2={1}
            stops={[
              [0, mix(A, 55, '#ff3d81')],
              [1, mix(B, 45, '#5b2bd6')],
            ]}
          />
          <Linear
            id={k.id('panel')}
            stops={[
              [0, shade(B, 25)],
              [1, mix(B, 55, A)],
            ]}
          />
          <Glow id={k.id('glow')} color={A} opacity={0.5} />
          <clipPath id={k.id('tick')}>
            <rect x="200" y="176" width="400" height="16" rx="3" />
          </clipPath>
        </defs>
        <rect width="800" height="250" fill={k.url('wall')} />
        <g stroke={A} strokeOpacity="0.07" strokeWidth="6">
          {Array.from({ length: 20 }, (_, i) => (
            <path key={i} d={'M' + (i * 42 + 10) + ' 0V250'} />
          ))}
        </g>
        <ellipse
          cx="400"
          cy="100"
          rx="330"
          ry="130"
          fill={k.url('glow')}
          className="sc-pulse"
          style={time(5)}
        />
        <rect x="170" y="28" width="460" height="132" rx="16" fill={k.url('board')} />
        <rect x="190" y="46" width="420" height="96" rx="8" fill={k.url('panel')} />
        <Stars k={k} n={22} top={50} h={86} />
        <g className="sc-bob" style={time(1.6, 0, { '--a': '4px' })}>
          <Sprite x={236} y={72} size={8} rows={heart} colors={{ X: '#ff4f7b', W: '#ffd0dc' }} />
        </g>
        <g className="sc-bob" style={time(1.6, 0.8, { '--a': '5px' })}>
          <Sprite x={364} y={56} size={8} rows={star} colors={{ X: '#ffd84f', W: '#fff8d2' }} />
        </g>
        <g className="sc-bob" style={time(1.6, 0.4, { '--a': '4px' })}>
          <Sprite x={506} y={66} size={7} rows={coin} colors={{ X: '#b9731a', Y: '#ffc43d', W: '#fff2b0' }} />
        </g>
        <g fill="#fff2b3">
          {bulbs.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="3.3" className="sc-chase" style={time(1.2, (i % 3) * 0.4)} />
          ))}
        </g>
        <rect x="200" y="176" width="400" height="16" rx="3" fill={shade(B, 30)} />
        <g clipPath={k.url('tick')}>
          <g className="sc-move" style={time(1.1, 0, { '--x': '-24px' })} fill={A} opacity="0.85">
            {Array.from({ length: 19 }, (_, i) => (
              <path key={i} d={'M' + (192 + i * 24) + ' 192l8 -16h10l-8 16z'} />
            ))}
          </g>
        </g>
        {[0, 1].map((side) => (
          <g key={side} transform={side ? 'translate(800 0) scale(-1 1)' : undefined}>
            <path d="M28 250V86l14-24h64l8 40-14 10v138Z" fill={shade(B, 25)} />
            <rect
              x="46"
              y="74"
              width="54"
              height="40"
              rx="3"
              fill={mix(A, 60, '#16182a')}
              className="sc-pulse"
              style={time(2.4, side)}
            />
            <path d="M40 150h70l6 14H36Z" fill={mix(B, 40, '#2b2d3a')} />
            <path d="M60 150v-10" stroke="#c9cbd6" strokeWidth="2.5" />
            <circle cx="60" cy="138" r="4" fill="#ff4f7b" />
            <circle cx="84" cy="156" r="3" fill={tint(A, 40)} />
            <circle cx="96" cy="156" r="3" fill="#ffd84f" />
          </g>
        ))}
        <ellipse cx="400" cy="236" rx="260" ry="12" fill={A} opacity="0.18" />
      </>
    )
  },

  pixelhills: (k) => {
    const layer = (base: number, amp: number, f1: number, f2: number, phase: number, w: number) => {
      const heights: number[] = []
      let d = 'M0 250'
      for (let x = 0; x < 800; x += w) {
        const a = (x / 800) * Math.PI * 2
        const y = base + amp * (Math.sin(a * f1 + phase) * 0.6 + Math.sin(a * f2 + phase * 2) * 0.4)
        const q = Math.round(y / 8) * 8
        heights.push(q)
        d += 'V' + q + 'H' + (x + w)
      }
      return { d: d + 'V250Z', heights }
    }
    const far = layer(140, 26, 2, 5, 0.4, 20)
    const mid = layer(176, 22, 3, 7, 1.7, 20)
    const near = layer(212, 16, 4, 9, 2.9, 20)
    const tree = ['..X..', '.XXX.', 'XXXXX', '.XXX.', 'XXXXX', '..T..', '..T..']
    const cloud = ['..XXX....', '.XXXXXXX.', 'XXXXXXXXX']
    const sun = [
      '..XXXX..',
      '.XXXXXX.',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      '.XXXXXX.',
      '..XXXX..',
    ]
    return (
      <>
        <defs>
          <Linear
            id={k.id('sky')}
            stops={[
              [0, mix(B, 45, '#2f6fd8')],
              [1, tint(A, 55)],
            ]}
          />
        </defs>
        <rect width="800" height="250" fill={k.url('sky')} />
        <g className="sc-pulse" style={time(3)}>
          <Sprite x={610} y={34} size={8} rows={sun} colors={{ X: tint(A, 75) }} />
        </g>
        <Pan t={140}>
          {[60, 330, 560].map((x, i) => (
            <Sprite key={x} x={x} y={30 + i * 18} size={7} rows={cloud} colors={{ X: '#ffffff' }} />
          ))}
        </Pan>
        <Pan t={110}>
          <path d={far.d} fill={mix(B, 35, '#7fb6c9')} shapeRendering="crispEdges" />
        </Pan>
        <Pan t={70}>
          <path d={mid.d} fill={mix(B, 40, '#4f9a6a')} shapeRendering="crispEdges" />
        </Pan>
        <Pan t={40}>
          <path d={near.d} fill={mix(B, 45, '#2d6b3f')} shapeRendering="crispEdges" />
          {near.heights.map((h, i) =>
            i % 5 === 2 ? (
              <Sprite
                key={i}
                x={i * 20}
                y={h - 42}
                size={6}
                rows={tree}
                colors={{ X: mix(B, 30, '#1f5a2f'), T: '#5b3b25' }}
              />
            ) : null,
          )}
        </Pan>
      </>
    )
  },

  nightrace: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('sky')}
          stops={[
            [0, shade(B, 35)],
            [0.85, mix(B, 55, A)],
            [1, tint(A, 40)],
          ]}
        />
        <Linear
          id={k.id('road')}
          stops={[
            [0, '#14151f'],
            [1, '#05060b'],
          ]}
        />
        <Glow id={k.id('glow')} color={A} opacity={0.6} />
      </defs>
      <rect width="800" height="250" fill={k.url('sky')} />
      <Stars k={k} n={30} h={80} />
      <ellipse cx="400" cy="140" rx="300" ry="60" fill={k.url('glow')} className="sc-pulse" style={time(4)} />
      <g fill={shade(B, 40)}>
        {Array.from({ length: 34 }, (_, i) => {
          const h = 8 + k.r() * 34
          return <rect key={i} x={i * 24} y={f(140 - h)} width="20" height={f(h)} />
        })}
      </g>
      <path d="M0 140H800V250H0Z" fill={shade(B, 25)} />
      <path d="M392 140H408L900 250H-100Z" fill={k.url('road')} />
      <path d="M392 140-100 250M408 140 900 250" stroke={A} strokeWidth="2.5" />
      <path d="M394 140 160 250M406 140 640 250" stroke="#fff" strokeOpacity="0.18" strokeWidth="1.5" />
      <g fill="#fff">
        {Array.from({ length: 6 }, (_, i) => (
          <rect
            key={i}
            className="sc-rush"
            x="398.5"
            y="142"
            width="3"
            height="4"
            style={time(1.8, (1.8 * i) / 6, { '--x': '0px', '--y': '104px', '--s': '7' })}
          />
        ))}
      </g>
      {[-1, 1].map((side) =>
        Array.from({ length: 6 }, (_, i) => (
          <rect
            key={side + '-' + i}
            className="sc-rush"
            x={side < 0 ? 389 : 409}
            y="136"
            width="2"
            height="4"
            fill={side < 0 ? '#ff5c7a' : tint(A, 50)}
            style={time(1.4, (1.4 * i) / 6, { '--x': side * 500 + 'px', '--y': '122px', '--s': '6' })}
          />
        )),
      )}
      <g opacity="0.7">
        {Array.from({ length: 4 }, (_, i) => (
          <rect
            key={i}
            className="sc-move"
            x="-200"
            y={f(212 + i * 9)}
            width="160"
            height="1.6"
            fill={i % 2 ? '#ff5c7a' : tint(A, 50)}
            style={time(1.2 + i * 0.3, k.r() * 2, { '--x': '1200px' })}
          />
        ))}
      </g>
    </>
  ),

  rooftops: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('sky')}
          stops={[
            [0, shade(B, 30)],
            [0.8, mix(B, 55, A)],
            [1, tint(A, 30)],
          ]}
        />
        <Glow id={k.id('sign')} color={A} opacity={0.55} />
        <Glow id={k.id('pink')} color="#ff4f9a" opacity={0.5} />
      </defs>
      <rect width="800" height="250" fill={k.url('sky')} />
      <g fill={mix(B, 50, A)} opacity="0.45">
        {Array.from({ length: 26 }, (_, i) => {
          const h = 60 + k.r() * 90
          return <rect key={i} x={i * 32} y={f(190 - h)} width="28" height={f(h + 60)} />
        })}
      </g>
      <g fill="#ffd98a" opacity="0.5">
        {Array.from({ length: 50 }, (_, i) => (
          <rect key={i} x={f(k.r() * 800)} y={f(70 + k.r() * 110)} width="3" height="4" />
        ))}
      </g>
      <ellipse
        cx="190"
        cy="120"
        rx="90"
        ry="60"
        fill={k.url('sign')}
        className="sc-flicker"
        style={time(6)}
      />
      <ellipse
        cx="620"
        cy="110"
        rx="70"
        ry="70"
        fill={k.url('pink')}
        className="sc-flicker"
        style={time(8, 2)}
      />
      <path
        d="M0 250V170H120V150H190V176H260V160H330V186H470V168H520V140H560V168H640V156H700V176H800V250Z"
        fill={shade(B, 20)}
      />
      <g fill={shade(B, 15)}>
        <path d="M540 140V96h40v44M544 96l16-14 16 14" />
        <path d="M542 140l-6 30M578 140l6 30M560 140v30" stroke={shade(B, 15)} strokeWidth="3" />
        <rect x="140" y="138" width="30" height="12" />
        <rect x="380" y="174" width="40" height="12" />
        <path d="M300 160V112M292 124h16M296 136h8" stroke={shade(B, 15)} strokeWidth="2" />
      </g>
      <circle cx="300" cy="110" r="2.4" fill="#ff4f5f" className="sc-blink" style={time(2.2)} />
      <circle cx="560" cy="80" r="2.4" fill="#ff4f5f" className="sc-blink" style={time(2.6, 1)} />
      <g fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <g className="sc-flicker" style={time(6)} stroke={A}>
          <rect x="150" y="102" width="82" height="34" rx="8" />
          <circle cx="172" cy="119" r="7" />
          <path d="M188 113h30M188 125h22" />
        </g>
        <g className="sc-flicker" style={time(8, 2)} stroke="#ff4f9a">
          <rect x="606" y="72" width="28" height="70" rx="8" />
          <path d="M620 84v18M614 112l6 8 6-8M620 126v6" />
        </g>
      </g>
      <g className="sc-pulse" style={time(3)} opacity="0.35">
        <rect x="150" y="214" width="84" height="5" rx="2.5" fill={A} />
        <rect x="604" y="226" width="34" height="4" rx="2" fill="#ff4f9a" />
      </g>
      {Array.from({ length: 5 }, (_, i) => (
        <ellipse
          key={i}
          className="sc-steam"
          cx="400"
          cy="170"
          rx="9"
          ry="6"
          fill="#d8dcef"
          style={time(5, i, { '--x': '14px', '--y': '-70px', '--o': '0.3' })}
        />
      ))}
      <Rain k={k} n={70} color={tint(A, 60)} t={0.9} len={14} opacity={0.35} />
      <Rain k={k} n={40} color="#ffffff" t={0.6} len={20} opacity={0.25} />
    </>
  ),
}

export const cyberArt: Record<string, Art> = {
  circuit: (k) => {
    // Left half of the board; the right half is its mirror image.
    const sides = 'M0 44H180L200 64H300M0 108H330M0 172H140L170 142H330M0 206H210L240 176H300'
    const pulses: [number, number, string][] = [
      [-40, 42.8, '230px'],
      [-40, 106.8, '330px'],
      [-40, 170.8, '170px'],
      [-40, 204.8, '240px'],
    ]
    return (
      <>
        <defs>
          <pattern id={k.id('grid')} width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" fill="none" stroke={A} strokeOpacity="0.08" />
          </pattern>
          <Linear
            id={k.id('pulse')}
            x2={1}
            y2={0}
            stops={[
              [0, tint(A, 70), 0],
              [1, tint(A, 70)],
            ]}
          />
          <Linear
            id={k.id('pulseV')}
            stops={[
              [0, tint(A, 70), 0],
              [1, tint(A, 70)],
            ]}
          />
          <Glow id={k.id('die')} color={A} opacity={0.75} />
        </defs>
        <rect width="800" height="250" fill={shade(mix(B, 60, '#0b3a2c'), 55)} />
        <rect width="800" height="250" fill={k.url('grid')} />
        <g fill="none" stroke={A} strokeOpacity="0.4" strokeWidth="2.2" strokeLinejoin="round">
          <path d={sides} />
          <path d={sides} transform="translate(800 0) scale(-1 1)" />
          <path d="M360 0V80M400 0V80M440 0V80M360 250V170M400 250V170M440 250V170" />
        </g>
        <g fill={shade(A, 60)} stroke={A} strokeOpacity="0.6">
          {[
            [300, 64],
            [500, 64],
            [300, 206],
            [500, 206],
            [180, 108],
            [620, 108],
          ].map(([x, y]) => (
            <circle key={x + '-' + y} cx={x} cy={y} r="4" />
          ))}
        </g>
        {pulses.map(([x, y, dx], i) => (
          <g key={i}>
            <rect
              className="sc-float"
              x={x}
              y={y}
              width="36"
              height="2.4"
              fill={k.url('pulse')}
              style={time(2.6 + i * 0.4, i * 0.9, { '--x': dx })}
            />
            <g transform="translate(800 0) scale(-1 1)">
              <rect
                className="sc-float"
                x={x}
                y={y}
                width="36"
                height="2.4"
                fill={k.url('pulse')}
                style={time(2.8 + i * 0.3, i * 0.6 + 1.2, { '--x': dx })}
              />
            </g>
          </g>
        ))}
        {[360, 400, 440].map((x, i) => (
          <g key={x}>
            <rect
              className="sc-float"
              x={x - 1.2}
              y="-30"
              width="2.4"
              height="26"
              fill={k.url('pulseV')}
              style={time(1.8, i * 0.6, { '--y': '100px' })}
            />
          </g>
        ))}
        <g fill={mix(B, 40, '#2c3b38')} stroke={A} strokeOpacity="0.25">
          {Array.from({ length: 14 }, (_, i) => {
            const x = i % 2 ? 40 + k.r() * 220 : 520 + k.r() * 240
            return <rect key={i} x={f(x)} y={f(14 + k.r() * 220)} width={8 + (i % 3) * 4} height="6" rx="1" />
          })}
        </g>
        <g fill="#c9cbd6">
          {Array.from({ length: 10 }, (_, i) => (
            <g key={i}>
              <rect x={340 + i * 12} y="74" width="5" height="6" />
              <rect x={340 + i * 12} y="170" width="5" height="6" />
            </g>
          ))}
          {Array.from({ length: 6 }, (_, i) => (
            <g key={i}>
              <rect x="324" y={90 + i * 13} width="6" height="5" />
              <rect x="470" y={90 + i * 13} width="6" height="5" />
            </g>
          ))}
        </g>
        <rect x="330" y="80" width="140" height="90" rx="6" fill="#0a0d13" stroke={A} strokeOpacity="0.5" />
        <rect
          x="350"
          y="96"
          width="100"
          height="58"
          rx="4"
          fill={k.url('die')}
          className="sc-pulse"
          style={time(2.4)}
        />
        <rect
          x="372"
          y="108"
          width="56"
          height="34"
          rx="2"
          fill="none"
          stroke={tint(A, 60)}
          strokeOpacity="0.8"
        />
        <path
          d="M380 116h40M380 125h28M380 134h36"
          stroke={tint(A, 70)}
          strokeOpacity="0.6"
          strokeWidth="2"
        />
        {[
          [60, 30],
          [740, 220],
          [120, 230],
          [690, 24],
          [560, 128],
          [240, 128],
        ].map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="3"
            fill={i % 2 ? '#7dff9a' : tint(A, 50)}
            className="sc-blink"
            style={time(2 + i * 0.7, i)}
          />
        ))}
      </>
    )
  },

  glitchterm: (k) => {
    const columns = Array.from({ length: 18 }, (_, i) => {
      const x = f(14 + i * 44 + k.r() * 18)
      const t = 4 + k.r() * 7
      return (
        <g key={i} opacity={f(0.35 + k.r() * 0.6)}>
          <rect
            className="sc-move"
            x={x}
            y="-260"
            width="6"
            height="520"
            fill={k.url(i % 3 ? 'bits' : 'bits2')}
            style={time(t, k.r() * t, { '--y': '260px' })}
          />
          <rect
            className="sc-float"
            x={x}
            y="-16"
            width="6"
            height="6"
            fill={tint(A, 75)}
            style={time(t / 2, k.r() * t, { '--y': '280px' })}
          />
        </g>
      )
    })
    return (
      <>
        <defs>
          <pattern id={k.id('bits')} width="8" height="26" patternUnits="userSpaceOnUse">
            <rect width="6" height="4" fill={A} />
            <rect y="9" width="4" height="3" fill={A} opacity="0.6" />
            <rect y="17" width="6" height="5" fill={A} opacity="0.8" />
          </pattern>
          <pattern id={k.id('bits2')} width="8" height="20" patternUnits="userSpaceOnUse">
            <rect width="3" height="6" fill={A} opacity="0.7" />
            <rect y="11" width="6" height="3" fill={A} />
          </pattern>
          <pattern id={k.id('lines')} width="4" height="3" patternUnits="userSpaceOnUse">
            <rect width="4" height="1" fill="#000" opacity="0.35" />
          </pattern>
          <Linear
            id={k.id('fade')}
            stops={[
              [0, '#fff', 0.1],
              [0.55, '#fff', 1],
              [1, '#fff', 0.45],
            ]}
          />
          <mask id={k.id('mask')}>
            <rect width="800" height="250" fill={k.url('fade')} />
          </mask>
          <Linear
            id={k.id('scan')}
            stops={[
              [0, A, 0],
              [0.5, A, 0.22],
              [1, A, 0],
            ]}
          />
          <radialGradient id={k.id('vignette')}>
            <stop offset="0.55" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.7" />
          </radialGradient>
        </defs>
        <rect width="800" height="250" fill={shade(mix(B, 30, '#062014'), 45)} />
        <g mask={k.url('mask')}>{columns}</g>
        <g>
          <rect
            x="40"
            y="48"
            width="250"
            height="124"
            rx="8"
            fill={shade(B, 18)}
            opacity="0.92"
            stroke={A}
            strokeOpacity="0.55"
          />
          <path d="M40 66h250" stroke={A} strokeOpacity="0.4" />
          <g fill={A} opacity="0.8">
            <circle cx="52" cy="57" r="3" />
            <circle cx="62" cy="57" r="3" opacity="0.6" />
            <circle cx="72" cy="57" r="3" opacity="0.35" />
          </g>
          <g fill={tint(A, 40)} opacity="0.75">
            {[120, 84, 160, 60, 140, 96].map((w, i) => (
              <rect key={i} x="54" y={78 + i * 13} width={w} height="5" rx="1" />
            ))}
          </g>
          <rect
            x="54"
            y="156"
            width="8"
            height="10"
            fill={tint(A, 70)}
            className="sc-blink"
            style={time(1.1)}
          />
        </g>
        <g>
          <rect
            x="560"
            y="150"
            width="200"
            height="40"
            rx="6"
            fill={shade(B, 18)}
            opacity="0.92"
            stroke={A}
            strokeOpacity="0.55"
          />
          <rect x="572" y="164" width="176" height="12" rx="2" fill={A} opacity="0.15" />
          <rect
            className="sc-load"
            x="572"
            y="164"
            width="176"
            height="12"
            rx="2"
            fill={tint(A, 40)}
            style={time(5)}
          />
        </g>
        {Array.from({ length: 7 }, (_, i) => (
          <rect
            key={i}
            className="sc-glitch"
            x={f(k.r() * 700)}
            y={f(k.r() * 230)}
            width={f(40 + k.r() * 140)}
            height={f(3 + k.r() * 10)}
            fill={['#ff3d7f', '#3df2ff', A][i % 3]}
            opacity="0"
            style={time(3 + k.r() * 4, k.r() * 6)}
          />
        ))}
        <rect
          className="sc-move"
          y="-40"
          width="800"
          height="40"
          fill={k.url('scan')}
          style={time(5, 0, { '--y': '330px' })}
        />
        <rect width="800" height="250" fill={k.url('lines')} />
        <rect x="-100" y="-120" width="1000" height="490" fill={k.url('vignette')} />
      </>
    )
  },

  datastream: (k) => {
    const edges: [number, number][] = []
    for (let x = 0; x <= 800; x += 80) edges.push([x, 0], [x, 250])
    for (let y = 50; y < 250; y += 50) edges.push([0, y], [800, y])
    return (
      <>
        <defs>
          <radialGradient id={k.id('bg')}>
            <stop stopColor={tint(A, 30)} stopOpacity="0.9" />
            <stop offset="0.25" stopColor={mix(A, 45, B)} />
            <stop offset="1" stopColor={shade(B, 30)} />
          </radialGradient>
        </defs>
        <rect x="-100" y="-275" width="1000" height="800" fill={k.url('bg')} />
        <g stroke={A} strokeOpacity="0.22">
          {edges.map(([x, y], i) => (
            <path key={i} d={'M400 125L' + x + ' ' + y} />
          ))}
        </g>
        <g fill="none" stroke={tint(A, 40)} strokeWidth="2">
          {Array.from({ length: 7 }, (_, i) => {
            const s = f(0.08 + 0.92 * (i / 7) ** 2)
            return (
              <rect
                key={i}
                className="sc-zoom"
                x="80"
                y="25"
                width="640"
                height="200"
                rx="4"
                vectorEffect="non-scaling-stroke"
                transform={'translate(400 125) scale(' + s + ') translate(-400 -125)'}
                style={time(4.2, (4.2 * i) / 7, { transformOrigin: '400px 125px' })}
              />
            )
          })}
        </g>
        {Array.from({ length: 26 }, (_, i) => {
          const angle = f(k.r() * 360)
          const start = f(20 + k.r() * 90)
          return (
            <g key={i} transform={'rotate(' + angle + ' 400 125)'}>
              <rect
                className="sc-streak"
                x={400 + start}
                y="124"
                width={f(10 + k.r() * 20)}
                height="2"
                rx="1"
                fill={i % 3 ? tint(A, 70) : '#fff'}
                style={time(1.6 + k.r() * 1.4, k.r() * 3, { '--go': f(300 + k.r() * 120) + 'px' })}
              />
            </g>
          )
        })}
        <path d="M400 108l14 17-14 17-14-17Z" fill="#fff" className="sc-pulse" style={time(1.6)} />
        <path d="M400 114l8 11-8 11-8-11Z" fill={A} />
      </>
    )
  },

  mechhangar: (k) => {
    const half = (
      <>
        <path d="M362 150h30v40h-30z" />
        <path d="M356 190h36v38h-36z" />
        <path d="M346 226h54v8h-54z" />
        <path d="M318 70h36v36h-36z" />
        <path d="M322 106h24v36h-24z" />
        <path d="M316 140h34v36h-34z" />
        <path d="M320 176h26v10h-26z" />
      </>
    )
    return (
      <>
        <defs>
          <Linear
            id={k.id('wall')}
            stops={[
              [0, shade(B, 45)],
              [1, shade(B, 22)],
            ]}
          />
          <Linear
            id={k.id('bay')}
            stops={[
              [0, mix(A, 35, B)],
              [1, shade(B, 18)],
            ]}
          />
          <pattern
            id={k.id('hazard')}
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="16" height="16" fill="#1a1b22" />
            <rect width="8" height="16" fill="#f5c542" />
          </pattern>
          <pattern id={k.id('panels')} width="80" height="50" patternUnits="userSpaceOnUse">
            <path d="M80 0H0V50" fill="none" stroke="#fff" strokeOpacity="0.05" strokeWidth="2" />
          </pattern>
          <Linear
            id={k.id('beam')}
            x2={1}
            y2={0}
            stops={[
              [0, '#ffb020', 0.55],
              [1, '#ffb020', 0],
            ]}
          />
          <Linear
            id={k.id('metal')}
            stops={[
              [0, mix(B, 35, '#7d8597')],
              [1, mix(B, 35, '#3a3f4c')],
            ]}
          />
          <Glow id={k.id('weld')} color="#ffe0a0" opacity={0.9} />
        </defs>
        <rect width="800" height="250" fill={k.url('wall')} />
        <rect width="800" height="250" fill={k.url('panels')} />
        <rect x="210" y="12" width="380" height="12" fill={k.url('hazard')} />
        <rect x="220" y="24" width="360" height="206" fill={k.url('bay')} />
        <path d="M250 24v206M536 24v206" stroke={shade(B, 30)} strokeWidth="14" />
        <path
          d="M243 40l14 30M257 40l-14 30M529 40l14 30M543 40l-14 30M243 90l14 30M257 90l-14 30M529 90l14 30M543 90l-14 30"
          stroke={shade(B, 45)}
          strokeWidth="2"
        />
        <rect x="220" y="150" width="360" height="5" fill={shade(B, 35)} />
        <path
          d="M220 136h360M240 136v14M300 136v14M500 136v14M560 136v14"
          stroke={shade(B, 40)}
          strokeWidth="2"
        />
        <g fill={k.url('metal')} stroke={A} strokeOpacity="0.45" strokeWidth="0.8">
          {half}
          <g transform="translate(800 0) scale(-1 1)">{half}</g>
          <path d="M368 138h64v18h-64z" />
          <path d="M352 76h96l10 34-22 30h-72l-22-30Z" />
          <path d="M384 50h32l6 20h-44Z" />
        </g>
        <path d="M412 50l8-12" stroke={mix(B, 35, '#7d8597')} strokeWidth="2" />
        <rect
          x="386"
          y="58"
          width="28"
          height="6"
          rx="2"
          fill={tint(A, 50)}
          className="sc-pulse"
          style={time(1.8)}
        />
        <circle cx="400" cy="104" r="20" fill={A} opacity="0.25" className="sc-pulse" style={time(2.4)} />
        <circle cx="400" cy="104" r="8" fill={tint(A, 55)} />
        <path
          d="M540 80l-40 10-22 6"
          stroke={shade(B, 50)}
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="474" cy="96" r="14" fill={k.url('weld')} className="sc-flicker" style={time(0.9)} />
        {Array.from({ length: 10 }, (_, i) => (
          <circle
            key={i}
            className="sc-float"
            cx="474"
            cy="97"
            r="1.3"
            fill="#ffd27a"
            style={time(0.9 + k.r() * 0.8, k.r() * 2, {
              '--x': f(-30 + k.r() * 60) + 'px',
              '--y': f(50 + k.r() * 80) + 'px',
            })}
          />
        ))}
        {[232, 568].map((x, i) => (
          <g key={x}>
            <path
              className="sc-turn"
              d={'M' + x + ' 30L' + (x + 120) + ' 12L' + (x + 120) + ' 48Z'}
              fill={k.url('beam')}
              style={time(2.2, i * 1.1, { transformOrigin: x + 'px 30px' })}
            />
            <circle cx={x} cy="30" r="5.5" fill="#ffb020" />
          </g>
        ))}
        <rect y="230" width="800" height="20" fill={shade(B, 25)} />
        <g fill={A}>
          {Array.from({ length: 10 }, (_, i) => (
            <rect
              key={i}
              x={226 + i * 36}
              y="238"
              width="22"
              height="3"
              rx="1.5"
              className="sc-chase"
              style={time(1.5, i * 0.15)}
            />
          ))}
        </g>
      </>
    )
  },

  arena: (k) => {
    const beams = [100, 250, 400, 550, 700]
    const crowd = Array.from({ length: 54 }, (_, i) => [f(i * 15.4 + k.r() * 6), f(220 + k.r() * 8)])
    return (
      <>
        <defs>
          <Linear
            id={k.id('bg')}
            stops={[
              [0, shade(B, 20)],
              [1, mix(B, 60, A)],
            ]}
          />
          <Linear
            id={k.id('beam')}
            stops={[
              [0, '#fff', 0.5],
              [1, '#fff', 0],
            ]}
          />
          <Linear
            id={k.id('beamA')}
            stops={[
              [0, tint(A, 40), 0.55],
              [1, tint(A, 40), 0],
            ]}
          />
          <Linear
            id={k.id('screen')}
            stops={[
              [0, mix(A, 55, '#000')],
              [1, shade(B, 30)],
            ]}
          />
          <Linear
            id={k.id('bar')}
            stops={[
              [0, tint(A, 70)],
              [1, A],
            ]}
          />
          <Glow id={k.id('stage')} color={A} opacity={0.6} />
        </defs>
        <rect width="800" height="250" fill={k.url('bg')} />
        <path d="M0 120Q400 60 800 120V160Q400 110 0 160Z" fill={shade(B, 32)} />
        <path d="M0 160Q400 110 800 160V200Q400 160 0 200Z" fill={shade(B, 40)} />
        <g fill="#fff" opacity="0.35">
          {Array.from({ length: 40 }, (_, i) => (
            <circle key={i} cx={f(k.r() * 800)} cy={f(130 + k.r() * 60)} r="1" />
          ))}
        </g>
        <path d="M0 8H800" stroke={shade(B, 50)} strokeWidth="6" />
        <rect
          x="310"
          y="30"
          width="180"
          height="72"
          rx="4"
          fill={k.url('screen')}
          stroke={A}
          strokeOpacity="0.6"
        />
        {Array.from({ length: 14 }, (_, i) => (
          <rect
            key={i}
            className="sc-eq"
            x={322 + i * 12}
            y="44"
            width="8"
            height="50"
            rx="1"
            fill={k.url('bar')}
            style={time(0.5 + k.r() * 0.7, k.r())}
          />
        ))}
        {[180, 520].map((x, i) => (
          <g key={x}>
            <rect
              x={x}
              y="48"
              width="100"
              height="40"
              rx="3"
              fill={mix(A, 35, '#0b0c16')}
              className="sc-pulse"
              style={time(1.6, i)}
            />
            <circle cx={x + 28} cy="68" r="10" fill="none" stroke={tint(A, 60)} strokeWidth="3" />
            <path d={'M' + (x + 48) + ' 62h36M' + (x + 48) + ' 74h24'} stroke={tint(A, 60)} strokeWidth="3" />
          </g>
        ))}
        {beams.map((x, i) => (
          <path
            key={x}
            className="sc-sway"
            d={'M' + x + ' 6L' + (x - 60) + ' 260H' + (x + 60) + 'Z'}
            fill={k.url(i % 2 ? 'beamA' : 'beam')}
            style={time(5 + i * 0.9, i * 1.7, { transformOrigin: x + 'px 6px', '--a': 16 + i * 2 + 'deg' })}
          />
        ))}
        <g fill="#fff">
          {beams.map((x) => (
            <circle key={x} cx={x} cy="8" r="4" />
          ))}
        </g>
        <ellipse
          cx="400"
          cy="208"
          rx="220"
          ry="40"
          fill={k.url('stage')}
          className="sc-pulse"
          style={time(2)}
        />
        <path d="M250 222L270 200H530L550 222Z" fill={shade(B, 30)} />
        <path d="M270 200H530" stroke={tint(A, 50)} strokeWidth="2" />
        <g fill="#04050a">
          {crowd.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="7" />
          ))}
          <rect y="226" width="800" height="24" />
        </g>
        <g fill="#fff">
          {Array.from({ length: 14 }, (_, i) => (
            <rect
              key={i}
              x={f(k.r() * 780)}
              y={f(206 + k.r() * 14)}
              width="2.5"
              height="4"
              className="sc-twinkle"
              style={time(1.5 + k.r() * 2, k.r() * 3)}
            />
          ))}
        </g>
      </>
    )
  },
}

export const spaceArt: Record<string, Art> = {
  warp: (k) => (
    <>
      <defs>
        <radialGradient id={k.id('bg')}>
          <stop stopColor={mix(A, 45, B)} />
          <stop offset="0.4" stopColor={shade(B, 45)} />
          <stop offset="1" stopColor={shade(B, 18)} />
        </radialGradient>
        <Glow id={k.id('core')} color={tint(A, 60)} opacity={0.9} />
      </defs>
      <rect x="-100" y="-275" width="1000" height="800" fill={k.url('bg')} />
      <Stars k={k} n={50} h={250} />
      {Array.from({ length: 44 }, (_, i) => {
        const angle = f(k.r() * 360)
        const start = f(14 + k.r() * 150)
        return (
          <g key={i} transform={'rotate(' + angle + ' 400 125)'}>
            <rect
              className="sc-streak"
              x={400 + start}
              y="124.4"
              width={f(18 + k.r() * 36)}
              height={f(1 + k.r() * 1.2)}
              rx="0.6"
              fill={i % 3 ? '#fff' : tint(A, 50)}
              style={time(1.1 + k.r() * 1.3, k.r() * 3, { '--go': f(340 + k.r() * 120) + 'px' })}
            />
          </g>
        )
      })}
      <circle cx="400" cy="125" r="70" fill={k.url('core')} className="sc-pulse" style={time(1.4)} />
      <circle cx="400" cy="125" r="6" fill="#fff" />
    </>
  ),

  nebula: (k) => (
    <>
      <defs>
        <Glow id={k.id('a')} color={A} opacity={0.6} />
        <Glow id={k.id('b')} color={mix(A, 40, '#ff4fa3')} opacity={0.5} />
        <Glow id={k.id('c')} color={mix(A, 40, '#3fd4ff')} opacity={0.45} />
        <Glow id={k.id('d')} color="#fff6e8" opacity={0.7} />
        <Glow id={k.id('dark')} color="#05040b" opacity={0.75} />
        <Linear
          id={k.id('planet')}
          x2={1}
          y2={1}
          stops={[
            [0, tint(A, 60)],
            [0.6, mix(A, 50, B)],
            [1, shade(B, 30)],
          ]}
        />
      </defs>
      <rect width="800" height="250" fill={shade(B, 30)} />
      <g className="sc-turn" style={time(220, 0, { transformOrigin: '400px 125px' })}>
        <ellipse cx="300" cy="110" rx="280" ry="100" fill={k.url('a')} />
        <ellipse cx="540" cy="140" rx="250" ry="90" fill={k.url('b')} />
        <ellipse cx="420" cy="80" rx="220" ry="70" fill={k.url('c')} />
      </g>
      <g className="sc-turn sc-back" style={time(160, 0, { transformOrigin: '400px 125px' })}>
        <ellipse cx="460" cy="120" rx="160" ry="50" fill={k.url('d')} className="sc-pulse" style={time(7)} />
        <ellipse cx="380" cy="140" rx="200" ry="26" fill={k.url('dark')} transform="rotate(-8 380 140)" />
      </g>
      <Stars k={k} n={80} h={250} />
      <Glint x={210} y={60} size={9} t={4} />
      <Glint x={600} y={46} size={7} t={5} d={2} color={tint(A, 70)} />
      <Glint x={690} y={180} size={8} t={4.5} d={1} />
      <Glint x={330} y={200} size={6} t={3.6} d={3} />
      <g className="sc-bob" style={time(10, 0, { '--a': '3px' })}>
        <circle cx="120" cy="196" r="22" fill={k.url('planet')} />
        <ellipse
          cx="120"
          cy="196"
          rx="38"
          ry="8"
          fill="none"
          stroke={tint(A, 60)}
          strokeOpacity="0.7"
          strokeWidth="2"
          transform="rotate(-16 120 196)"
        />
      </g>
    </>
  ),

  spacestation: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('planet')}
          stops={[
            [0, tint(A, 40)],
            [0.15, mix(A, 55, B)],
            [1, shade(B, 30)],
          ]}
        />
        <Glow id={k.id('rim')} color={A} opacity={0.5} />
        <Linear
          id={k.id('panel')}
          x2={1}
          y2={1}
          stops={[
            [0, mix(A, 40, '#2f4a8a')],
            [1, shade(B, 40)],
          ]}
        />
        <Glow id={k.id('engine')} color={tint(A, 60)} opacity={1} />
      </defs>
      <rect width="800" height="250" fill={shade(B, 18)} />
      <Stars k={k} n={70} h={250} />
      <ellipse cx="400" cy="450" rx="560" ry="300" fill={k.url('rim')} />
      <circle cx="400" cy="560" r="380" fill={k.url('planet')} />
      <circle
        cx="400"
        cy="560"
        r="380"
        fill="none"
        stroke={tint(A, 50)}
        strokeOpacity="0.6"
        strokeWidth="3"
      />
      <path
        d="M120 250Q260 200 420 212T760 230"
        stroke="#fff"
        strokeOpacity="0.15"
        strokeWidth="10"
        fill="none"
      />
      <g className="sc-bob" style={time(9, 0, { '--a': '3px' })}>
        <rect
          x="470"
          y="96"
          width="62"
          height="10"
          fill={k.url('panel')}
          stroke={tint(A, 50)}
          strokeOpacity="0.5"
        />
        <rect
          x="588"
          y="96"
          width="62"
          height="10"
          fill={k.url('panel')}
          stroke={tint(A, 50)}
          strokeOpacity="0.5"
        />
        <path
          d="M482 96v10M494 96v10M506 96v10M518 96v10M600 96v10M612 96v10M624 96v10M636 96v10"
          stroke={shade(B, 40)}
        />
        <g className="sc-turn" style={time(40, 0, { transformOrigin: '560px 101px' })}>
          <circle cx="560" cy="101" r="46" fill="none" stroke={mix(B, 30, '#c9d3e8')} strokeWidth="7" />
          <circle
            cx="560"
            cy="101"
            r="46"
            fill="none"
            stroke={shade(B, 40)}
            strokeWidth="1.5"
            strokeDasharray="4 8"
          />
          <path
            d="M560 55V147M514 101H606M528 69l64 64M592 69l-64 64"
            stroke={mix(B, 30, '#9aa6c0')}
            strokeWidth="1.5"
          />
          {[0, 90, 180, 270].map((a) => (
            <rect
              key={a}
              x="553"
              y="50"
              width="14"
              height="10"
              rx="2"
              fill={mix(B, 30, '#dfe5f2')}
              transform={'rotate(' + a + ' 560 101)'}
            />
          ))}
        </g>
        <rect x="532" y="94" width="56" height="14" rx="4" fill={mix(B, 30, '#dfe5f2')} />
        <circle cx="560" cy="101" r="11" fill={mix(B, 30, '#b9c3d8')} stroke={tint(A, 40)} />
        <circle cx="470" cy="101" r="2.4" fill="#ff4f5f" className="sc-blink" style={time(1.6)} />
        <circle cx="650" cy="101" r="2.4" fill="#5fff8f" className="sc-blink" style={time(1.6, 0.8)} />
      </g>
      <g className="sc-float" style={time(9, 0, { '--x': '330px', '--y': '-50px', '--o': '1' })}>
        <circle cx="150" cy="160" r="10" fill={k.url('engine')} />
        <path d="M150 156l18 4-18 4-4-4Z" fill="#e6ebf7" />
      </g>
      <Glint x={300} y={40} size={7} t={4} />
    </>
  ),

  planetrise: (k) => (
    <>
      <defs>
        <Linear
          id={k.id('planet')}
          x2={1}
          y2={1}
          stops={[
            [0, tint(A, 55)],
            [0.45, A],
            [1, shade(B, 25)],
          ]}
        />
        <Linear
          id={k.id('ground')}
          stops={[
            [0, mix(B, 25, '#9aa0b0')],
            [1, mix(B, 25, '#3b3f4a')],
          ]}
        />
        <clipPath id={k.id('ball')}>
          <circle cx="430" cy="215" r="140" />
        </clipPath>
        <Glow id={k.id('rim')} color={A} opacity={0.45} />
      </defs>
      <rect width="800" height="250" fill={shade(B, 16)} />
      <Stars k={k} n={70} h={250} />
      <g className="sc-bob" style={time(12, 0, { '--a': '4px' })}>
        <circle cx="430" cy="215" r="185" fill={k.url('rim')} />
        <ellipse
          cx="430"
          cy="215"
          rx="250"
          ry="40"
          fill="none"
          stroke={tint(A, 50)}
          strokeOpacity="0.5"
          strokeWidth="8"
          transform="rotate(-12 430 215)"
        />
        <circle cx="430" cy="215" r="140" fill={k.url('planet')} />
        <g clipPath={k.url('ball')}>
          <g fill="#fff" opacity="0.13">
            <ellipse cx="430" cy="110" rx="160" ry="9" />
            <ellipse cx="430" cy="138" rx="160" ry="5" />
            <ellipse cx="400" cy="162" rx="160" ry="13" />
          </g>
          <circle cx="540" cy="250" r="150" fill="#000" opacity="0.32" />
        </g>
        <path
          d="M180 215A250 40 0 0 0 680 215"
          fill="none"
          stroke={tint(A, 60)}
          strokeOpacity="0.85"
          strokeWidth="8"
          transform="rotate(-12 430 215)"
        />
      </g>
      <circle
        cx="680"
        cy="58"
        r="11"
        fill={tint(B, 70)}
        className="sc-bob"
        style={time(7, 0, { '--a': '3px' })}
      />
      <path d="M0 204Q120 188 230 200T470 206T800 194V250H0Z" fill={k.url('ground')} />
      <g fill="#000" opacity="0.22">
        <ellipse cx="90" cy="222" rx="26" ry="5" />
        <ellipse cx="320" cy="232" rx="40" ry="6" />
        <ellipse cx="610" cy="218" rx="30" ry="5" />
        <ellipse cx="720" cy="238" rx="22" ry="4" />
      </g>
      <g fill={mix(B, 25, '#c5cad6')} stroke={shade(B, 30)}>
        <path d="M150 194h30l-4-14h-22Z" />
        <path d="M152 194l-8 12M178 194l8 12M165 180v-12" fill="none" />
      </g>
      <circle cx="165" cy="167" r="2.2" fill="#ff4f5f" className="sc-blink" style={time(1.8)} />
      <path
        className="sc-shoot"
        d="M120 30h60"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinecap="round"
        style={time(9, 2, { '--x': '260px', '--y': '70px' })}
      />
    </>
  ),

  blackhole: (k) => {
    const arcs = Array.from({ length: 18 }, (_, i) => {
      const r = 70 + k.r() * 170
      const a = k.r() * Math.PI * 2
      const b = a + 0.6 + k.r() * 1.6
      return (
        <path
          key={i}
          d={
            'M' +
            f(r * Math.cos(a)) +
            ' ' +
            f(r * Math.sin(a)) +
            'A' +
            f(r) +
            ' ' +
            f(r) +
            ' 0 0 1 ' +
            f(r * Math.cos(b)) +
            ' ' +
            f(r * Math.sin(b))
          }
          stroke={['#fff', tint(A, 60), '#ffb36b'][i % 3]}
          strokeOpacity={f(0.35 + k.r() * 0.5)}
          strokeWidth={f(1.5 + k.r() * 4)}
          fill="none"
          strokeLinecap="round"
        />
      )
    })
    const disk = (
      <g transform="translate(400 130) rotate(-9) scale(1 0.26)">
        <circle r="250" fill={k.url('disk')} />
        <g className="sc-spin" style={time(18)}>
          <circle r="250" fill="none" />
          {arcs}
        </g>
      </g>
    )
    return (
      <>
        <defs>
          <radialGradient id={k.id('disk')}>
            <stop offset="0.16" stopColor="#fff4d6" stopOpacity="0" />
            <stop offset="0.2" stopColor="#fff4d6" />
            <stop offset="0.36" stopColor={tint(A, 40)} />
            <stop offset="0.62" stopColor={mix(A, 60, '#ff5c3a')} stopOpacity="0.45" />
            <stop offset="1" stopColor={A} stopOpacity="0" />
          </radialGradient>
          <Glow id={k.id('glow')} color={A} opacity={0.4} />
          <Linear
            id={k.id('lens')}
            x2={1}
            y2={0}
            stops={[
              [0, tint(A, 50), 0.2],
              [0.5, '#fff8e6'],
              [1, tint(A, 50), 0.2],
            ]}
          />
          <clipPath id={k.id('front')}>
            <rect y="128" width="800" height="122" />
          </clipPath>
        </defs>
        <rect width="800" height="250" fill={shade(B, 14)} />
        <Stars k={k} n={80} h={250} />
        <ellipse
          cx="400"
          cy="130"
          rx="330"
          ry="150"
          fill={k.url('glow')}
          className="sc-pulse"
          style={time(5)}
        />
        {disk}
        <path
          d="M328 132A72 66 0 0 1 472 128"
          fill="none"
          stroke={k.url('lens')}
          strokeWidth="9"
          opacity="0.8"
        />
        <circle cx="400" cy="130" r="44" fill="#000" />
        <circle
          cx="400"
          cy="130"
          r="47"
          fill="none"
          stroke={tint(A, 70)}
          strokeWidth="2.5"
          className="sc-pulse"
          style={time(2.2)}
        />
        <g clipPath={k.url('front')}>{disk}</g>
      </>
    )
  },
}
