// Persian font comparison panel for tests/ui/fonts.html. Local preview only: nothing here ships in the app.
type Font = { name: string; family: string; css: string; note: string }

const google = (family: string, axis: string) =>
  'https://fonts.googleapis.com/css2?family=' + family.replace(/ /g, '+') + ':wght@' + axis + '&display=swap'
const rastikerdar = (repo: string) => `https://cdn.jsdelivr.net/gh/rastikerdar/${repo}/dist/font-face.css`

const fonts: Font[] = [
  { name: 'Vazirmatn', family: 'Vazirmatn', css: google('Vazirmatn', '100..900'), note: 'Modern Persian UI' },
  { name: 'Estedad', family: 'Estedad', css: '', note: 'Geometric, wide' },
  { name: 'Sahel', family: 'Sahel', css: rastikerdar('sahel-font@v3.4.0'), note: 'Clean UI' },
  { name: 'Samim', family: 'Samim', css: rastikerdar('samim-font@v4.0.5'), note: 'Soft, readable' },
  { name: 'Shabnam', family: 'Shabnam', css: rastikerdar('shabnam-font@v5.0.1'), note: 'Light, airy' },
  { name: 'Gandom', family: 'Gandom', css: rastikerdar('gandom-font@v0.8'), note: 'Sharp, compact' },
  {
    name: 'Noto Sans Arabic',
    family: 'Noto Sans Arabic',
    css: google('Noto Sans Arabic', '100..900'),
    note: 'Neutral',
  },
  {
    name: 'Noto Kufi Arabic',
    family: 'Noto Kufi Arabic',
    css: google('Noto Kufi Arabic', '100..900'),
    note: 'Kufi, techy',
  },
  {
    name: 'IBM Plex Sans Arabic',
    family: 'IBM Plex Sans Arabic',
    css: google('IBM Plex Sans Arabic', '300;400;500;600;700'),
    note: 'Corporate, technical',
  },
  { name: 'Readex Pro', family: 'Readex Pro', css: google('Readex Pro', '160..700'), note: 'Wide, modern' },
  { name: 'Rubik', family: 'Rubik', css: google('Rubik', '300..900'), note: 'Rounded corners' },
  { name: 'Cairo', family: 'Cairo', css: google('Cairo', '200..1000'), note: 'Compact, bold' },
  { name: 'Changa', family: 'Changa', css: google('Changa', '200..800'), note: 'Squared, esports' },
  { name: 'Alexandria', family: 'Alexandria', css: google('Alexandria', '100..900'), note: 'Geometric' },
  { name: 'Kufam', family: 'Kufam', css: google('Kufam', '400..900'), note: 'Kufi, headline' },
  { name: 'Mada', family: 'Mada', css: google('Mada', '200..900'), note: 'Plain, tight' },
  { name: 'Reem Kufi', family: 'Reem Kufi', css: google('Reem Kufi', '400..700'), note: 'Angular, gaming' },
  {
    name: 'Baloo Bhaijaan 2',
    family: 'Baloo Bhaijaan 2',
    css: google('Baloo Bhaijaan 2', '400..800'),
    note: 'Rounded, friendly',
  },
  { name: 'Tajawal', family: 'Tajawal', css: google('Tajawal', '300;400;500;700;800'), note: 'Slim, modern' },
  {
    name: 'Harmattan',
    family: 'Harmattan',
    css: google('Harmattan', '400;500;600;700'),
    note: 'Naskh, formal',
  },
]

// Estedad publishes a variable font without a stylesheet on the CDN.
const extra = document.createElement('style')
extra.textContent = `@font-face { font-family: 'Estedad'; font-weight: 100 900; font-display: swap;
  src: url('https://cdn.jsdelivr.net/gh/aminabedi68/Estedad@8.5/fonts/Estedad%5Bwght%5D.woff2') format('woff2'); }`
document.head.append(extra)
const sheets: Promise<unknown>[] = []
for (const font of fonts) {
  if (!font.css) continue
  const link = document.createElement('link')
  sheets.push(new Promise((done) => ((link.onload = done), (link.onerror = done))))
  link.rel = 'stylesheet'
  link.href = font.css
  document.head.append(link)
}

const saved = JSON.parse(localStorage.getItem('fontLab') || '{}')
const lab = {
  index: Math.min(Math.max(Number(saved.index ?? -1), -1), fonts.length - 1),
  latin: Boolean(saved.latin),
  open: saved.open !== false,
}
const applied = document.createElement('style')
document.head.append(applied)

const panel = document.createElement('div')
panel.innerHTML = `
<style>
  .font-lab, .font-lab * { box-sizing: border-box; }
  .font-lab { position: fixed; z-index: 99999; right: 110px; top: 40px;
    width: 212px; padding: 8px 9px; border-radius: 12px; background: #1d1e24f2; border: 1px solid #34363e;
    box-shadow: 0 10px 30px #0008; color: #e9eaee; font: 12px 'Inter Variable', sans-serif; direction: ltr; }
  .font-lab[data-open='false'] .font-lab-body { display: none; }
  .font-lab header { display: flex; align-items: center; gap: 8px; font-weight: 650; }
  .font-lab header span { flex: 1; color: #b5f369; }
  .font-lab button, .font-lab select { background: #2a2b33; color: inherit; border: 1px solid #3a3c45;
    border-radius: 7px; padding: 4px 8px; font: inherit; cursor: pointer; }
  .font-lab button:hover { background: #34363f; }
  .font-lab-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-top: 8px; }
  .font-lab-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .font-lab-row select { flex: 1; min-width: 0; }
  .font-lab-row input[type=range] { flex: 1; min-width: 80px; }
  .font-lab-row:first-child { flex-wrap: nowrap; }
  .font-lab-sample { direction: rtl; text-align: right; font-size: 15px; line-height: 1.6; color: #fff;
    padding: 6px 8px; border-radius: 8px; background: #ffffff08; }
  .font-lab small { color: #989ba7; }
  .status-lab { display: grid; gap: 6px; padding-top: 8px; border-top: 1px solid #34363e; }
  .status-lab b { color: #b5f369; font-size: 12px; }
  .status-lab div { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
  .status-lab button[aria-pressed='true'] { background: #b5f36933; border-color: #b5f369; color: #fff; }
  .status-lab .run { grid-column: 1 / -1; }
</style>
<div class="font-lab">
  <header><span class="font-lab-title"></span>
    <button data-act="toggle" title="Show or hide the panel"></button></header>
  <div class="font-lab-body">
    <div class="font-lab-row">
      <button data-act="prev" title="Previous font">◀</button>
      <select aria-label="Persian font"></select>
      <button data-act="next" title="Next font">▶</button>
    </div>
    <div class="font-lab-row">
      <label><input type="checkbox" /> Latin text too</label>
    </div>
    <div class="font-lab-sample">سلام! امشب ساعت ۲۱:۰۰ رنکد داریم؛ پینگ، گرافیک و ژست‌ها چطورن؟ 1234567890</div>
    <small class="font-lab-desc"></small>
    <small class="font-lab-note"></small>
    <small>Alt + ↑ / ↓ switches fonts</small>
    <section class="status-lab" aria-label="Lucid Status Line preview">
      <b>Lucid Status Line</b>
      <div>
        <button data-line="">Live</button>
        <button data-line="idle">Idle</button>
        <button data-line="joining">Joining</button>
        <button data-line="connected">Connected</button>
        <button data-line="interrupted">Interrupted</button>
        <button data-line="error">Error</button>
        <button class="run" data-act="sequence">Play full sequence</button>
      </div>
      <small class="status-lab-now">Following the real call</small>
    </section>
  </div>
</div>`
document.body.append(panel)
const root = panel.querySelector('.font-lab') as HTMLElement
const select = panel.querySelector('select') as HTMLSelectElement
const latin = panel.querySelector('input[type=checkbox]') as HTMLInputElement
const sample = panel.querySelector('.font-lab-sample') as HTMLElement
select.innerHTML =
  '<option value="-1">0. App (Rubik)</option>' +
  fonts.map((f, i) => `<option value="${i}">${i + 1}. ${f.name}</option>`).join('')

const stack = (font?: Font) => {
  const persian = font ? `'${font.family}', ` : ''
  return lab.latin ? `${persian}'Inter Variable', sans-serif` : `'Inter Variable', ${persian}sans-serif`
}
const render = () => {
  const font = fonts[lab.index]
  // The app itself uses Inter with Rubik for Persian. Option 0 leaves that untouched.
  applied.textContent = font ? `:root { font-family: ${stack(font)} !important; }` : ''
  sample.style.fontFamily = font ? stack(font) : ''
  select.value = String(lab.index)
  latin.checked = lab.latin
  root.dataset.open = String(lab.open)
  ;(panel.querySelector('[data-act=toggle]') as HTMLElement).textContent = lab.open ? 'Hide' : 'Lab'
  ;(panel.querySelector('.font-lab-title') as HTMLElement).textContent = font
    ? `${lab.index + 1}/${fonts.length}`
    : 'App font'
  ;(panel.querySelector('.font-lab-desc') as HTMLElement).textContent = font
    ? 'Style: ' + font.note
    : 'Inter with system fallback'
  const note = panel.querySelector('.font-lab-note') as HTMLElement
  note.textContent = 'Checking Persian glyphs…'
  const family = font?.family
  if (!family) note.textContent = 'The app font: Inter for Latin, bundled Rubik for Persian.'
  else
    Promise.all(sheets)
      .then(() => document.fonts.load(`16px '${family}'`, 'گپچژی'))
      .then((faces) => {
        if (fonts[lab.index]?.family === family)
          note.textContent = faces.length
            ? 'Loaded with Persian glyphs.'
            : 'Not loaded or no Persian glyphs: check your connection.'
      })
  localStorage.setItem('fontLab', JSON.stringify(lab))
}
const step = (delta: number) => {
  lab.index = ((lab.index + 1 + delta + fonts.length + 1) % (fonts.length + 1)) - 1
  render()
}
// Lucid Status Line preview. Development builds of StatusLine listen for this event;
// Live (empty) hands control back to the real call state.
let sequence = 0
const showLine = (state: string) => {
  window.dispatchEvent(new CustomEvent('lucid-status-line-preview', { detail: state || null }))
  for (const b of panel.querySelectorAll<HTMLElement>('[data-line]'))
    b.ariaPressed = String(b.dataset.line === state)
  ;(panel.querySelector('.status-lab-now') as HTMLElement).textContent = state
    ? 'Preview: ' + state
    : 'Following the real call'
}
const playSequence = async () => {
  const run = ++sequence
  const steps: [string, number][] = [
    ['idle', 3000],
    ['joining', 3000],
    ['connected', 8000],
    ['interrupted', 4000],
    ['connected', 4000],
    ['idle', 4000],
    ['joining', 2500],
    ['error', 4000],
    ['idle', 0],
  ]
  for (const [state, ms] of steps) {
    if (run !== sequence) return
    showLine(state)
    await new Promise((done) => setTimeout(done, ms))
  }
}
panel.addEventListener('click', (e) => {
  const line = (e.target as HTMLElement).closest<HTMLElement>('[data-line]')
  if (line) {
    sequence++
    showLine(line.dataset.line || '')
    return
  }
  if ((e.target as HTMLElement).closest('[data-act=sequence]')) {
    void playSequence()
    return
  }
  const act = (e.target as HTMLElement).closest('button')?.dataset.act
  if (act === 'prev') step(-1)
  else if (act === 'next') step(1)
  else if (act === 'toggle') ((lab.open = !lab.open), render())
})
select.onchange = () => ((lab.index = Number(select.value)), render())
latin.onchange = () => ((lab.latin = latin.checked), render())
addEventListener('keydown', (e) => {
  if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
  e.preventDefault()
  step(e.key === 'ArrowDown' ? 1 : -1)
})
render()
