// Synchronizes site/releases.json, site/index.html and site/app.js fallback snapshot
// from published GitHub Releases for Starmanfromskies/Lucid.
const fs = require('node:fs')
const path = require('node:path')

const REPO = process.env.LUCID_REPO || 'Starmanfromskies/Lucid'
const API_URL = `https://api.github.com/repos/${REPO}/releases?per_page=20`

function parseVersion(tag) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(tag || '').trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

function compareVersions(a, b) {
  const va = parseVersion(a)
  const vb = parseVersion(b)
  if (!va && !vb) return 0
  if (!va) return -1
  if (!vb) return 1
  for (let i = 0; i < 3; i++) {
    if (va[i] !== vb[i]) return va[i] - vb[i]
  }
  return 0
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  return Math.max(1, Math.round(bytes / 1024)) + ' KB'
}

function toPersianDigits(str) {
  return String(str).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])
}

function safeAsset(asset, repo = REPO) {
  if (!asset || typeof asset.name !== 'string') return null
  const url = String(asset.browser_download_url || '')
  if (!url.startsWith(`https://github.com/${repo}/releases/download/`)) return null
  return {
    name: asset.name,
    size: Number(asset.size) || 0,
    browser_download_url: url,
  }
}

function selectReleases(rawReleases, repo = REPO) {
  const clean = (Array.isArray(rawReleases) ? rawReleases : [])
    .filter((r) => r && !r.draft && !r.prerelease && parseVersion(r.tag_name) && Array.isArray(r.assets))
    .map((r) => ({
      tag_name: r.tag_name,
      published_at: r.published_at || '',
      html_url: r.html_url || `https://github.com/${repo}/releases/tag/${r.tag_name}`,
      assets: r.assets.map((a) => safeAsset(a, repo)).filter(Boolean),
    }))
    .filter((r) => r.assets.length > 0)
    .sort((a, b) => compareVersions(b.tag_name, a.tag_name))

  let win = null
  let linux = null
  for (const rel of clean) {
    if (!win) {
      const setup = rel.assets.find((a) => /^Lucid-Setup-.*\.exe$/i.test(a.name))
      if (setup) {
        const update = rel.assets.find((a) => /^Lucid-Update-.*\.exe$/i.test(a.name)) || null
        win = { tag_name: rel.tag_name, published_at: rel.published_at, setup, update }
      }
    }
    if (!linux) {
      const deb = rel.assets.find((a) => /\.deb$/i.test(a.name)) || null
      const appImage = rel.assets.find((a) => /\.AppImage$/i.test(a.name)) || null
      if (deb || appImage) {
        const sums = rel.assets.find((a) => /SHA256SUMS\.txt$/i.test(a.name)) || null
        const manifest = rel.assets.find((a) => /-linux-update\.json$/i.test(a.name)) || null
        linux = { tag_name: rel.tag_name, published_at: rel.published_at, deb, appImage, sums, manifest }
      }
    }
    if (win && linux) break
  }

  const latestTag =
    win && linux
      ? compareVersions(win.tag_name, linux.tag_name) >= 0
        ? win.tag_name
        : linux.tag_name
      : win?.tag_name || linux?.tag_name || clean[0]?.tag_name || ''

  const compact = []
  const seen = new Set()
  for (const candidate of [win?.tag_name, linux?.tag_name]) {
    if (!candidate || seen.has(candidate)) continue
    seen.add(candidate)
    const full = clean.find((r) => r.tag_name === candidate)
    if (full) {
      compact.push({
        tag_name: full.tag_name,
        published_at: full.published_at,
        assets: full.assets.filter((a) =>
          /^(Lucid-Setup-.*\.exe|Lucid-Update-.*\.exe|Lucid-.*-linux-.*\.(deb|AppImage)|Lucid-.*-linux-(SHA256SUMS\.txt|update\.json))$/i.test(
            a.name,
          ),
        ),
      })
    }
  }
  compact.sort((a, b) => compareVersions(b.tag_name, a.tag_name))

  return {
    generated_at: new Date().toISOString(),
    repo,
    latest_tag: latestTag,
    windows: win,
    linux,
    releases: compact,
  }
}

function updateSiteFiles(rootDir, snapshot) {
  const siteDir = path.join(rootDir, 'site')
  const jsonPath = path.join(siteDir, 'releases.json')
  fs.writeFileSync(jsonPath, JSON.stringify(snapshot, null, 2) + '\n')

  const topTag = snapshot.latest_tag || 'v1.0.29'
  const topVersion = topTag.replace(/^v/, '')
  const win = snapshot.windows
  const linux = snapshot.linux

  const indexPath = path.join(siteDir, 'index.html')
  let html = fs.readFileSync(indexPath, 'utf8')
  html = html.replace(/(<span class="version-pill" id="nav-version">)[^<]*(<\/span>)/, `$1${topTag} Beta$2`)
  html = html.replace(
    /(<span data-i18n="hero\.badge">)[^<]*(<\/span>)/,
    `$1نسخه ${toPersianDigits(topVersion)} منتشر شد · ویندوز و لینوکس x64$2`,
  )
  if (win?.setup) {
    html = html.replace(
      /(<span id="hero-file-meta">)[^<]*(<\/span>)/,
      `$1${win.setup.name} · ${formatBytes(win.setup.size)} · Beta$2`,
    )
    html = html.replace(
      /(<p class="dl-ver" id="win-version-line">)[^<]*(<\/p>)/,
      `$1${win.tag_name} Beta · Windows x64$2`,
    )
    html = html.replace(/(id="dl-win-full" href=")[^"]*(")/, `$1${win.setup.browser_download_url}$2`)
    html = html.replace(
      /(<small id="dl-win-full-size">)[^<]*(<\/small>)/,
      `$1${formatBytes(win.setup.size)}$2`,
    )
  }
  if (win?.update) {
    html = html.replace(/(id="dl-win-update" href=")[^"]*(")/, `$1${win.update.browser_download_url}$2`)
    html = html.replace(
      /(<small id="dl-win-update-size">)[^<]*(<\/small>)/,
      `$1${formatBytes(win.update.size)}$2`,
    )
  }
  if (linux) {
    html = html.replace(
      /(<p class="dl-ver" id="linux-version-line">)[^<]*(<\/p>)/,
      `$1${linux.tag_name} · Debian / Ubuntu &amp; AppImage$2`,
    )
    if (linux.deb) {
      html = html.replace(/(id="dl-linux-deb" href=")[^"]*(")/, `$1${linux.deb.browser_download_url}$2`)
      html = html.replace(
        /(<small id="dl-linux-deb-size">)[^<]*(<\/small>)/,
        `$1${formatBytes(linux.deb.size)}$2`,
      )
      html = html.replace(
        /(<code id="linux-cmd">)[^<]*(<\/code>)/,
        `$1sudo apt install ./${linux.deb.name}$2`,
      )
    }
    if (linux.appImage) {
      html = html.replace(
        /(id="dl-linux-appimage" href=")[^"]*(")/,
        `$1${linux.appImage.browser_download_url}$2`,
      )
      html = html.replace(
        /(<small id="dl-linux-appimage-size">)[^<]*(<\/small>)/,
        `$1${formatBytes(linux.appImage.size)}$2`,
      )
    }
    if (linux.sums) {
      html = html.replace(/(id="dl-linux-sums" href=")[^"]*(")/, `$1${linux.sums.browser_download_url}$2`)
    }
  }
  fs.writeFileSync(indexPath, html)

  const appPath = path.join(siteDir, 'app.js')
  let appJs = fs.readFileSync(appPath, 'utf8')
  const markerStart = '// AUTO-FALLBACK-START'
  const markerEnd = '// AUTO-FALLBACK-END'
  const startIdx = appJs.indexOf(markerStart)
  const endIdx = appJs.indexOf(markerEnd)
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const serialized = JSON.stringify(snapshot.releases, null, 2)
      .split('\n')
      .map((line, i) => (i === 0 ? line : '  ' + line))
      .join('\n')
    const replacement = `${markerStart}\n  const FALLBACK_RELEASES = ${serialized}\n  ${markerEnd}`
    appJs = appJs.slice(0, startIdx) + replacement + appJs.slice(endIdx + markerEnd.length)
    fs.writeFileSync(appPath, appJs)
  }
}

async function run() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Lucid-Site-Sync',
  }
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  if (token) headers.Authorization = 'Bearer ' + token

  const res = await fetch(API_URL, { headers, signal: AbortSignal.timeout(20000) })
  if (!res.ok) throw Error('GitHub Releases API returned HTTP ' + res.status)
  const raw = await res.json()
  const snapshot = selectReleases(raw, REPO)
  if (!snapshot.releases.length) throw Error('No published releases with assets found.')
  updateSiteFiles(path.resolve(__dirname, '..'), snapshot)
  console.log(
    'Synced site/ to',
    snapshot.latest_tag,
    'Windows:',
    snapshot.windows?.tag_name || 'none',
    'Linux:',
    snapshot.linux?.tag_name || 'none',
  )
}

module.exports = { parseVersion, compareVersions, selectReleases, updateSiteFiles }
if (require.main === module) {
  run().catch((err) => {
    console.error(err.message)
    process.exitCode = 1
  })
}
