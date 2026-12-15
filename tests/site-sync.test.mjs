import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compareVersions, selectReleases, updateSiteFiles } from '../ops/sync-site.cjs'

test('site release sync selects highest semver independently for Windows and Linux and updates site files', (t) => {
  assert.ok(compareVersions('v1.0.29', 'v1.0.25') > 0)
  assert.ok(compareVersions('v1.0.9', 'v1.0.10') < 0)
  assert.equal(compareVersions('v1.0.29', '1.0.29'), 0)

  const repo = 'Starmanfromskies/Lucid'
  const asset = (tag, name, size) => ({
    name,
    size,
    browser_download_url: `https://github.com/${repo}/releases/download/${tag}/${name}`,
  })
  const raw = [
    {
      tag_name: 'v1.0.30',
      draft: true,
      assets: [asset('v1.0.30', 'Lucid-Setup-1.0.30.exe', 100)],
    },
    {
      tag_name: 'v1.0.28',
      assets: [
        asset('v1.0.28', 'Lucid-1.0.28-linux-amd64.deb', 130000000),
        asset('v1.0.28', 'Lucid-1.0.28-linux-x86_64.AppImage', 155000000),
        asset('v1.0.28', 'Lucid-1.0.28-linux-SHA256SUMS.txt', 196),
      ],
    },
    {
      tag_name: 'v1.0.29',
      assets: [
        asset('v1.0.29', 'Lucid-Setup-1.0.29.exe', 150000000),
        asset('v1.0.29', 'Lucid-Update-1.0.29.exe', 28000000),
        { name: 'evil.exe', size: 10, browser_download_url: 'https://evil.example/evil.exe' },
      ],
    },
  ]

  const snapshot = selectReleases(raw, repo)
  assert.equal(snapshot.latest_tag, 'v1.0.29')
  assert.equal(snapshot.windows?.tag_name, 'v1.0.29')
  assert.equal(snapshot.windows?.setup.name, 'Lucid-Setup-1.0.29.exe')
  assert.equal(snapshot.windows?.update?.name, 'Lucid-Update-1.0.29.exe')
  assert.equal(snapshot.linux?.tag_name, 'v1.0.28')
  assert.equal(snapshot.linux?.deb?.name, 'Lucid-1.0.28-linux-amd64.deb')
  assert.equal(snapshot.linux?.appImage?.name, 'Lucid-1.0.28-linux-x86_64.AppImage')
  assert.ok(!JSON.stringify(snapshot).includes('evil.example'))

  const root = mkdtempSync(join(tmpdir(), 'lucid-site-sync-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'site'))
  writeFileSync(
    join(root, 'site', 'index.html'),
    [
      '<span class="version-pill" id="nav-version">v1.0.1 Beta</span>',
      '<span data-i18n="hero.badge">old</span>',
      '<span id="hero-file-meta">old</span>',
      '<p class="dl-ver" id="win-version-line">old</p>',
      '<a id="dl-win-full" href="old"><small id="dl-win-full-size">0</small></a>',
      '<a id="dl-win-update" href="old"><small id="dl-win-update-size">0</small></a>',
      '<p class="dl-ver" id="linux-version-line">old</p>',
      '<a id="dl-linux-deb" href="old"><small id="dl-linux-deb-size">0</small></a>',
      '<a id="dl-linux-appimage" href="old"><small id="dl-linux-appimage-size">0</small></a>',
      '<code id="linux-cmd">old</code>',
      '<a id="dl-linux-sums" href="old">SHA256SUMS.txt</a>',
    ].join('\n'),
  )
  writeFileSync(
    join(root, 'site', 'app.js'),
    '  // AUTO-FALLBACK-START\n  const FALLBACK_RELEASES = []\n  // AUTO-FALLBACK-END\n',
  )

  updateSiteFiles(root, snapshot)
  const html = readFileSync(join(root, 'site', 'index.html'), 'utf8')
  const app = readFileSync(join(root, 'site', 'app.js'), 'utf8')
  const json = JSON.parse(readFileSync(join(root, 'site', 'releases.json'), 'utf8'))
  assert.equal(json.latest_tag, 'v1.0.29')
  assert.match(html, /v1\.0\.29 Beta/)
  assert.match(html, /Lucid-Setup-1\.0\.29\.exe/)
  assert.match(html, /Lucid-1\.0\.28-linux-amd64\.deb/)
  assert.match(app, /Lucid-Setup-1\.0\.29\.exe/)
  assert.match(app, /Lucid-1\.0\.28-linux-x86_64\.AppImage/)
})
