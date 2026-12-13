// Optional artwork build. Run with @napi-rs/canvas and gifenc in NODE_PATH.
// The Windows application ships the output under src/expressions.
const { createCanvas } = require('@napi-rs/canvas')
const { GIFEncoder, quantize, applyPalette } = require('gifenc')
const fs = require('node:fs'),
  path = require('node:path')
const folder = path.join(__dirname, '../src/expressions')
fs.mkdirSync(folder, { recursive: true })
const pals = [
  ['Pip', 'cat', 'ffb36b'],
  ['Lulu', 'rabbit', 'ffa4d2'],
  ['Moss', 'frog', 'acde6a'],
  ['Cloud', 'bear', 'f7eede'],
  ['Orbit', 'alien', 'ab9afc'],
  ['Dusk', 'bat', '8e89ed'],
  ['Aqua', 'axolotl', '90e3ff'],
  ['Mango', 'chick', 'ffd85b'],
  ['Snow', 'seal', 'e5f8ff'],
  ['Panda', 'panda', 'fff8f2'],
  ['Dash', 'tiger', 'ff9744'],
  ['Bean', 'sprout', '8decad'],
  ['Coral', 'octopus', 'ff8299'],
  ['Pixel', 'robot', '87bbef'],
  ['Nova', 'star', 'ffe887'],
  ['Boba', 'pig', 'ffb7bd'],
  ['Frost', 'penguin', '6584b6'],
  ['Pepper', 'fox', 'ff785a'],
  ['Tofu', 'ghost', 'fbf7f2'],
  ['Basil', 'dinosaur', '75dfc5'],
]
const moods = [
  'Happy',
  'Laugh',
  'Love',
  'Hype',
  'Wow',
  'Crying',
  'Angry',
  'Sleepy',
  'Cool',
  'Shy',
  'Oops',
  'Kiss',
  'Hungry',
  'Suspicious',
  'Dizzy',
  'Wink',
]
const phrases = [
  ['Hello!', 'Happy', 'hi wave hey welcome morning'],
  ['GG', 'Cool', 'game winner gaming'],
  ['Love you', 'Love', 'heart kiss adore'],
  ['LOOOL', 'Laugh', 'lol haha funny lmao'],
  ['Wait, what?', 'Wow', 'shocked why huh'],
  ['Nooo', 'Crying', 'sad miss tears'],
  ['Let’s go!', 'Hype', 'party win yay'],
  ['BRB', 'Sleepy', 'pause away nap'],
  ['Thanks!', 'Shy', 'ty thx grateful'],
  ['Oops…', 'Oops', 'sorry awkward'],
  ['High five', 'Wink', 'fist bump yes'],
  ['I’m hungry', 'Hungry', 'food snack dinner'],
  ['Good night', 'Sleepy', 'sleep bye gn'],
  ['Too easy', 'Cool', 'ez boss gaming'],
  ['Rage quit', 'Angry', 'mad gamer ragequit'],
  ['You sure?', 'Suspicious', 'really doubt sure'],
  ['Mind blown', 'Dizzy', 'wow crazy shocked'],
  ['Kisses', 'Kiss', 'love xoxo heart'],
  ['On my way', 'Happy', 'omw coming run'],
  ['Nice!', 'Hype', 'yes yay awesome'],
  ['NOPE', 'Suspicious', 'no nah decline'],
  ['ROFL', 'Laugh', 'lol haha fun'],
  ['Clutch!', 'Cool', 'gg game win rank'],
  ['I miss you', 'Crying', 'tears sad hug'],
  ['Amazing!', 'Hype', 'fire wow nice'],
  ['Hold up', 'Wow', 'confused delay what'],
  ['My bad', 'Oops', 'sorry mistake whoops'],
  ['Blushing', 'Shy', 'cute blush'],
  ['Sweet dreams', 'Sleepy', 'goodnight zzz tired'],
  ['Hugs', 'Love', 'heart cuddle love'],
  ['No way!', 'Wow', 'surprised shocked'],
  ['Yum', 'Hungry', 'eat food'],
  ['You got this', 'Wink', 'good luck glhf gl'],
  ['So done', 'Angry', 'mad rage'],
  ['Send help', 'Dizzy', 'sos lost'],
  ['Vibing', 'Cool', 'music chill'],
  ['Happy B-day', 'Happy', 'birthday party hb cake'],
  ['Bye!', 'Kiss', 'goodbye cya wave'],
  ['LOL', 'Laugh', 'laugh funny haha'],
  ['Victory!', 'Hype', 'gg win winner'],
]
const themes = [
  ['#3153b0', '#172353', '#91bfff'],
  ['#773aaf', '#31195d', '#e7acff'],
  ['#d34c7b', '#711c48', '#ffb9cf'],
  ['#f09348', '#912f4a', '#fff2ad'],
  ['#118b97', '#104057', '#98fff1'],
  ['#5674cf', '#323868', '#ffc9f1'],
  ['#6fa341', '#195743', '#ddff8d'],
]
const tau = 2 * Math.PI,
  ink = '#211d37',
  cream = '#fffcef',
  rose = '#ff4670'
let c
function begin(x, y, angle = 0, k = 1) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(k, k)
}
function end() {
  c.restore()
}
function paint(fill, stroke = 0, color = ink) {
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (stroke) {
    c.lineWidth = stroke
    c.strokeStyle = color
    c.stroke()
  }
}
function ellipse(x, y, w, h, fill, stroke = 0, color) {
  c.beginPath()
  c.ellipse(x, y, w, h, 0, 0, tau)
  paint(fill, stroke, color)
}
function line(x, y, x2, y2, width, color = ink) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(x2, y2)
  paint(null, width, color)
}
function curve(x, y, w, h, a, b, width, color = ink) {
  c.beginPath()
  c.moveTo(x, y)
  c.quadraticCurveTo(w, h, a, b)
  paint(null, width, color)
}
function poly(points, fill, stroke = 0, color) {
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  c.closePath()
  paint(fill, stroke, color)
}
function star(x, y, r, fill, n = 4) {
  const pts = []
  for (let j = 0; j < n * 2; j++) {
    const v = (tau * j) / 2 / n - Math.PI / 2,
      d = r * (j % 2 ? 0.4 : 1)
    pts.push(x + d * Math.cos(v), y + d * Math.sin(v))
  }
  poly(pts, fill)
}
function heart(x, y, k) {
  begin(x, y, 0, k)
  c.beginPath()
  c.moveTo(0, 12)
  c.bezierCurveTo(-26, -3, -9, -18, 0, -8)
  c.bezierCurveTo(9, -18, 26, -3, 0, 12)
  paint(rose, 1.5, '#952b59')
  ellipse(-6, -6, 2.4, 1.7, cream)
  end()
}
function draw(index, m, t) {
  const [, kind, hex] = pals[index],
    color = '#' + hex
  const beat = Math.sin(t * tau),
    jump = (1 - Math.cos(t * tau)) / 2
  const b = m === 'Angry' ? 4 * Math.sin(t * tau * 4) : 0
  begin(b, (m === 'Sleepy' ? 2 : 7) * beat, 0.08 * beat)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  const animal = (...args) => args.includes(kind)
  for (const dir of [-1, 1]) {
    begin(0, 0)
    c.scale(dir, 1)
    if (animal('cat', 'tiger', 'fox', 'pig', 'bat')) poly([19, -43, 54, -66, 53, -15], color, 5)
    if (animal('cat', 'tiger', 'fox', 'pig', 'bat')) poly([32, -42, 49, -55, 48, -31], '#f77787')
    if (animal('bear', 'panda', 'frog')) {
      ellipse(39, -38, 22, 22, animal('panda') ? ink : color, 5)
      ellipse(39, -38, 11, 11, animal('panda') ? '#655b80' : animal('frog') ? '#d9f9a0' : '#ff9b98')
    }
    if (animal('rabbit')) {
      begin(28, -45, 0.3 + beat * 0.1)
      ellipse(0, -7, 14, 34, color, 5)
      ellipse(0, -10, 6, 23, '#f872b6')
      end()
    }
    if (animal('alien', 'robot')) {
      line(26, -38, 36, -63, 5)
      ellipse(36, -63, 9, 9, '#ff577c', 4)
    }
    if (animal('bat')) poly([50, -9, 87, -35, 81, -3, 72, -9, 65, 10, 57, 9], color, 4)
    if (animal('axolotl'))
      for (let j = -1; j < 2; j++) {
        line(44, -10, 74, -12 + j * 23, 14)
        line(44, -10, 74, -12 + j * 23, 7, '#ff7b99')
      }
    if (animal('octopus', 'ghost'))
      for (let j = 0; j < 2; j++) ellipse(14 + 28 * j, 34, 15, 20 + 6 * Math.cos(t * tau + j), color, 4)
    end()
  }
  if (animal('dinosaur'))
    for (let i = -1; i <= 1; i++)
      poly([i * 26 - 14, -39, i * 28, -70 + 8 * Math.abs(i), i * 26 + 14, -39], '#ffb762', 4)
  if (animal('sprout', 'chick')) {
    line(0, -34, 0, -66, 5)
    for (let i of [-1, 1]) {
      begin(i * 13, -68, i * 0.5)
      ellipse(0, 0, 16, 8, animal('sprout') ? '#7ddb52' : color, 4)
      end()
    }
  }
  if (animal('star')) {
    const pts = []
    for (let i = 0; i < 10; i++) {
      let a = (tau * i) / 10 - Math.PI / 2,
        r = i % 2 ? 54 : 82
      pts.push(Math.cos(a) * r, Math.sin(a) * r)
    }
    poly(pts, color, 6)
  } else if (animal('robot')) {
    c.beginPath()
    c.roundRect(-63, -51, 126, 101, 28)
    paint(color, 5)
    c.beginPath()
    c.roundRect(-52, -34, 104, 68, 22)
    paint('#dffaff')
  } else {
    ellipse(0, 0, 63, 53, color, 5)
    curve(-59, 9, -45, 60, 10, 48, 5, '#15133a20')
  }
  if (animal('penguin', 'fox')) {
    ellipse(-20, 5, 32, 36, cream)
    ellipse(20, 5, 32, 36, cream)
  }
  if (animal('tiger', 'cat'))
    for (let i = -1; i <= 1; i++) line(i * 13, -46 + Math.abs(i) * 2, i * 11, -34 + Math.abs(i), 6, '#a95944')
  if (animal('alien')) ellipse(0, -33, 9, 5, '#e1cdff')
  if (animal('seal', 'cat', 'fox', 'tiger'))
    for (const d of [-1, 1])
      for (const offset of [1, -1]) line(d * 44, 10 + offset * 4, d * 69, 13 + offset * 8, 3)
  if (animal('pig')) ellipse(0, 12, 16, 11, '#ff879e', 2)
  if (animal('chick', 'penguin')) poly([-11, 11, 0, 5, 11, 11, 0, 23], '#ff9c2a', 3)
  for (let i of [-1, 1]) {
    begin(i * 25, -4)
    ellipse(i * 11, 16, 10, 5, '#f75984aa')
    if (animal('panda')) ellipse(0, 0, 16, 16, '#645a77')
    if (m === 'Love' || m === 'Kiss') heart(0, 0, 0.83 + 0.17 * jump)
    else if (m === 'Hype') star(0, 0, 15 + jump * 3, '#ea6426', 5)
    else if (m === 'Oops') {
      line(-7, -6, 7, 6, 4)
      line(-7, 6, 7, -6, 4)
    } else if (m === 'Laugh' || m === 'Shy' || (m === 'Wink' && i === 1)) curve(-9, 2, 0, -12, 9, 2, 4.6)
    else if (m === 'Sleepy' || m === 'Crying') {
      curve(-9, 0, 0, 9, 9, 0, 4)
      if (m === 'Crying') {
        line(0, 7, 0, 28 + i * beat * 6, 7, '#37acfb')
        ellipse(0, 31 + i * beat * 6, 5, 6, '#76daff')
      }
    } else if (m === 'Cool') {
      c.beginPath()
      c.roundRect(-20, -13, 40, 26, 10)
      paint(ink)
      line(-9, 6, 0, -8, 3, '#6ed8f9')
      line(-2, 6, 7, -8, 2, cream)
      line(0, -9, -25 * i, -9, 5)
    } else if (m === 'Dizzy') {
      c.beginPath()
      for (let j = 0; j <= 60; j++) {
        const a = j / 5 + tau * t
        c.lineTo((Math.cos(a) * j) / 5, (Math.sin(a) * j) / 5)
      }
      paint(null, 3.8)
    } else {
      if (m === 'Wow') ellipse(0, 0, 13, 16, cream, 3)
      const h = m === 'Wow' ? 8 : m === 'Suspicious' ? 5 : t > 0.82 && t < 0.94 ? 2 : 11
      ellipse(i * 2, 0, 7, h, ink)
      if (h > 4) ellipse(i * 2 - 2, -h / 3, 2, 2, cream)
      if (m === 'Angry' || m === 'Suspicious')
        line(-i * 9, -9, i * 9, -17 + (m === 'Suspicious' ? i * 7 : 0), 4)
    }
    end()
  }
  if (['Happy', 'Love', 'Hype', 'Laugh', 'Hungry', 'Wink'].includes(m)) {
    ellipse(0, 17, 13, 8 + jump * 4, ink)
    ellipse(0, 21, 8, 4, '#ff6081')
    if (m === 'Hungry') ellipse(7, 24, 7, 9, '#ff739d', 2)
  } else if (['Angry', 'Crying', 'Oops'].includes(m)) curve(-9, 20, 0, 10, 9, 20, 4)
  else if (m === 'Wow' || m === 'Dizzy') ellipse(0, 19, 7, 8 + jump * 3, ink)
  else if (m === 'Kiss') {
    curve(-5, 9, 8, 12, 0, 17, 4)
    curve(0, 17, 8, 21, -4, 23, 4)
  } else if (m === 'Suspicious' || m === 'Sleepy') line(-6, 16, 6, 16, 4)
  else curve(-8, 13, 0, 23, 9, 13, 4)
  for (let i of [-1, 1]) {
    const wave = m === 'Happy' || m === 'Wink' || m === 'Hype',
      y = wave && i === 1 ? 10 + 19 * beat : 35 - 4 * beat
    ellipse(i * (wave && i === 1 ? 68 : 47), y, 13, 13, color, 4)
  }
  if (m === 'Kiss' || m === 'Love') heart(64, -38 - 18 * jump, 0.65 + jump * 0.35)
  else if (m === 'Sleepy') {
    c.font = '900 23px Arial'
    c.fillStyle = ink
    c.fillText('z', 60, -12 - jump * 10)
    c.fillText('Z', 66, -31 - jump * 10)
  } else if (m === 'Angry') {
    for (let i of [-1, 1]) {
      line(-68 + i * 8, -41, -68 + i * 3, -46, 4, rose)
      line(-68 + i * 8, -56, -68 + i * 3, -51, 4, rose)
    }
  } else star(-68, -37, 7 + 6 * jump, '#fff9ae')
  end()
}
function animate(name, index, m, text, theme) {
  const emoji = !text,
    w = emoji ? 96 : 300,
    h = emoji ? 96 : 222,
    frames = 18,
    canvas = createCanvas(w, h)
  c = canvas.getContext('2d')
  const encoder = GIFEncoder()
  for (let n = 0; n < frames; n++) {
    const t = n / frames,
      b = Math.sin(t * tau)
    c.clearRect(0, 0, w, h)
    if (!emoji) {
      const [top, bottom, glow] = theme,
        gradient = c.createLinearGradient(0, 0, w, h)
      gradient.addColorStop(0, top)
      gradient.addColorStop(1, bottom)
      c.fillStyle = gradient
      c.fillRect(0, 0, w, h)
      for (let j = 0; j < 22; j++) {
        const y = (((j * 43 - t * 222) % 222) + 222) % 222,
          x = (j * 97) % 300
        if (j % 3) ellipse(x, y, 3, 3, glow)
        else star(x, y, 6 + 3 * Math.sin(j + tau * t), glow)
      }
      ellipse(150, 154, 50 + b * 6, 6, '#20193544')
    }
    begin(w / 2, emoji ? 50 : 98, 0, emoji ? 0.455 : 0.965)
    draw(index, m, t)
    end()
    if (!emoji) {
      begin(w / 2, 186, b * 0.033)
      c.font = '900 37px Arial Black'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.lineWidth = 9
      c.lineJoin = 'round'
      c.strokeStyle = ink
      c.strokeText(text, 0, 3, 270)
      c.lineWidth = 6
      c.strokeText(text, 0, 0, 270)
      c.fillStyle = cream
      c.fillText(text, 0, 0, 270)
      end()
    }
    const bytes = c.getImageData(0, 0, w, h).data
    const format = emoji ? 'rgba4444' : 'rgb565'
    const palette = quantize(bytes, emoji ? 64 : 96, { format, oneBitAlpha: true })
    const pix = applyPalette(bytes, palette, format)
    encoder.writeFrame(pix, w, h, {
      palette,
      delay: 80,
      repeat: 0,
      transparent: emoji,
      transparentIndex: emoji ? palette.findIndex((v) => !v[3]) : 0,
      dispose: 2,
    })
  }
  encoder.finish()
  fs.writeFileSync(path.join(folder, name + '.gif'), encoder.bytes())
}
const size = 192
const chart = createCanvas(size * moods.length, size * pals.length)
c = chart.getContext('2d')
for (let i = 0; i < pals.length; i++)
  for (let j = 0; j < moods.length; j++) {
    begin((j + 0.5) * size, (i + 0.54) * size, 0, 0.95)
    draw(i, moods[j], 0.35)
    end()
  }
fs.writeFileSync(path.join(folder, 'stickers.webp'), chart.toBuffer('image/webp', 94))
const catalog = { characters: pals.map(([name, kind]) => name + ' ' + kind), moods, phrases }
fs.writeFileSync(path.join(folder, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n')
moods.forEach((m, j) => animate('emoji-' + j, (j * 7) % pals.length, m))
phrases.forEach(([text, m], i) =>
  animate('gif-' + i, (i * 7 + 3) % pals.length, m, text, themes[i % themes.length]),
)
