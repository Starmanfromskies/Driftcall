import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import posixPath from 'node:path'
import {
  DEFAULT_LAUNCH_INTERVAL_MS,
  buildLaunchSequence,
  getLaunchPhrasePlan,
  phrases,
} from '../src/launchPhrases.ts'
import {
  checkAnnouncementDismissed,
  extractPortalGames,
  findPortalItemInManifest,
  isAnnouncementActive,
  isPortalItemNew,
  isSafePortalAssetUrl,
  normalizePortalManifest,
  writeDismissedAnnouncement,
} from '../src/portalModel.ts'

const require = createRequire(import.meta.url)
const { detect } = require('../desktop/games.cjs')

function seededRng(seed = 1234567) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

test('buildLaunchSequence supports sequential ordering and custom intervalMs', () => {
  const manifest = normalizePortalManifest({
    revision: 4,
    updatedAt: 1700000000000,
    launch: {
      mode: 'sequential',
      intervalMs: 2400,
      phrases: [
        { id: 'c', text: 'Third line', weight: 1, sortOrder: 30 },
        { id: 'a', text: 'First line', weight: 1, sortOrder: 10 },
        { id: 'b', text: 'Second line', weight: 1, sortOrder: 20 },
      ],
    },
  })
  assert.ok(manifest)
  const plan = buildLaunchSequence(manifest)
  assert.deepEqual(plan.lines, ['First line', 'Second line', 'Third line'])
  assert.equal(plan.intervalMs, 2400)
  assert.deepEqual(getLaunchPhrasePlan(manifest), plan)
})

test('buildLaunchSequence weighted random shuffle places high-weight phrases near front far more often', () => {
  const manifest = normalizePortalManifest({
    revision: 5,
    updatedAt: 1700000000001,
    launch: {
      mode: 'random',
      intervalMs: 1200,
      phrases: [
        { id: 'heavy', text: 'Headline drop', weight: 50, sortOrder: 1 },
        { id: 'l1', text: 'Light A', weight: 1, sortOrder: 2 },
        { id: 'l2', text: 'Light B', weight: 1, sortOrder: 3 },
        { id: 'l3', text: 'Light C', weight: 1, sortOrder: 4 },
        { id: 'l4', text: 'Light D', weight: 1, sortOrder: 5 },
      ],
    },
  })
  const rng = seededRng(42)
  const trials = 600
  let heavyFirst = 0
  let lightAFirst = 0
  let heavyRankSum = 0
  let lightARankSum = 0

  for (let i = 0; i < trials; i++) {
    const { lines, intervalMs } = buildLaunchSequence(manifest, rng)
    assert.equal(intervalMs, 1200)
    assert.equal(lines.length, 5)
    assert.equal(new Set(lines).size, 5)
    const heavyIdx = lines.indexOf('Headline drop')
    const lightIdx = lines.indexOf('Light A')
    if (heavyIdx === 0) heavyFirst++
    if (lightIdx === 0) lightAFirst++
    heavyRankSum += heavyIdx
    lightARankSum += lightIdx
  }

  // Theoretical P(heavyFirst) = 50 / 54 ~= 92.6% vs P(lightAFirst) = 1 / 54 ~= 1.85%.
  assert.ok(heavyFirst > trials * 0.8, `Expected heavy phrase first >80% of runs, got ${heavyFirst}/${trials}`)
  assert.ok(lightAFirst < trials * 0.1, `Expected weight-1 phrase first <10% of runs, got ${lightAFirst}/${trials}`)
  assert.ok(heavyRankSum / trials < 0.35, 'Expected average rank of heavy phrase very close to index 0')
  assert.ok(lightARankSum / trials > 2.0, 'Expected average rank of weight-1 phrase well behind heavy phrase')
})

test('buildLaunchSequence falls back to the 53 built-in phrases and 1700ms interval when empty', () => {
  const fromNull = buildLaunchSequence(null, seededRng(7))
  assert.equal(fromNull.intervalMs, DEFAULT_LAUNCH_INTERVAL_MS)
  assert.equal(fromNull.lines.length, 53)
  assert.deepEqual(new Set(fromNull.lines), new Set(phrases))

  const emptyManifest = normalizePortalManifest({
    revision: 1,
    updatedAt: 100,
    launch: { mode: 'sequential', intervalMs: 900, phrases: [] },
  })
  const fromEmpty = buildLaunchSequence(emptyManifest, seededRng(9))
  assert.equal(fromEmpty.intervalMs, 1700)
  assert.equal(fromEmpty.lines.length, 53)
})

test('Portal cosmetic lookups, safe asset URLs, and NEW badge expiration work accurately', () => {
  const now = 1_750_000_000_000
  const manifest = normalizePortalManifest({
    revision: 12,
    updatedAt: now,
    launch: { mode: 'random', intervalMs: 1700, phrases: [] },
    frames: [
      {
        id: 'portal-halo',
        section: 'frame',
        label: 'Solar Halo',
        group: 'Seasonal',
        config: { template: 'prism-halo', low: '#5511aa', mid: '#aa44ff', bright: '#ffeeaa' },
        isNew: true,
        newUntil: now + 60_000,
        sortOrder: 1,
      },
      {
        id: 'portal-old',
        section: 'frame',
        label: 'Expired Frame',
        group: 'Seasonal',
        config: { template: 'orbit-ring' },
        isNew: true,
        newUntil: now - 1000,
        sortOrder: 2,
      },
    ],
    scenes: [
      {
        id: 'portal-aurora',
        section: 'scene',
        label: 'Northern Drift',
        group: 'Portal',
        config: { template: 'aurora-ribbons', colorA: '#0b1024', colorB: '#3b42c4', colorC: '#72f7d4' },
        isNew: true,
        sortOrder: 1,
      },
    ],
    nameStyles: [
      {
        id: 'portal-prism-wave',
        section: 'nameStyle',
        label: 'Prism Wave',
        group: 'Portal',
        config: { animation: 'wave-glow', colors: ['#b5f369', '#6ae7ff'] },
        vip: true,
        isNew: false,
        newUntil: now + 60_000,
        sortOrder: 1,
      },
    ],
    effects: [
      {
        id: 'portal-snowfall',
        section: 'effect',
        label: 'Winter Drift',
        group: 'Seasonal',
        config: { template: 'snow', colorA: '#ffffff', colorB: '#a5e8ff', density: 20 },
        assetUrl: '/portal/asset/snow-01.png',
        sortOrder: 1,
      },
    ],
  })
  assert.ok(manifest)

  const activeFrame = findPortalItemInManifest(manifest, 'frames', 'portal-halo')
  const expiredFrame = findPortalItemInManifest(manifest, 'frames', 'portal-old')
  const scene = findPortalItemInManifest(manifest, 'scenes', 'portal-aurora')
  const nameStyle = findPortalItemInManifest(manifest, 'nameStyles', 'portal-prism-wave')
  const effect = findPortalItemInManifest(manifest, 'effects', 'portal-snowfall')

  assert.equal(activeFrame?.label, 'Solar Halo')
  assert.equal(isPortalItemNew(activeFrame, now), true)
  assert.equal(isPortalItemNew(activeFrame, now + 60_001), false)

  assert.equal(expiredFrame?.label, 'Expired Frame')
  assert.equal(isPortalItemNew(expiredFrame, now), false)

  assert.equal(scene?.label, 'Northern Drift')
  assert.equal(isPortalItemNew(scene, now), true)

  assert.equal(nameStyle?.vip, true)
  assert.equal(isPortalItemNew(nameStyle, now), false)

  assert.equal(effect?.assetUrl, '/portal/asset/snow-01.png')
  assert.equal(isSafePortalAssetUrl('/portal/asset/abc_123.webp'), true)
  assert.equal(isSafePortalAssetUrl('/portal/asset/abc.png?v=2'), true)
  assert.equal(isSafePortalAssetUrl('https://evil.example/a.png'), false)
  assert.equal(isSafePortalAssetUrl('/portal/asset/../secret'), false)
})

test('Portal announcements respect dismissal and schedule windows, and Portal games merge into detection', () => {
  const mem = new Map()
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      mem.set(k, String(v))
    },
  }
  const now = 1_750_000_000_000
  const manifest = normalizePortalManifest({
    revision: 9,
    updatedAt: now,
    launch: { mode: 'random', intervalMs: 1700, phrases: [] },
    announcements: [
      {
        id: 'ann-1',
        section: 'announcement',
        label: 'Weekend Drop',
        group: 'News',
        config: { body: 'New frames are live!', expiresAt: now + 60_000 },
        isNew: true,
        sortOrder: 1,
      },
      {
        id: 'ann-expired',
        section: 'announcement',
        label: 'Old Event',
        group: 'News',
        config: { body: 'Ended', expiresAt: new Date(now - 10).toISOString() },
        sortOrder: 2,
      },
    ],
    games: [
      {
        id: 'g-hades2',
        section: 'game',
        label: 'Hades II',
        group: 'Games',
        config: { exe: 'Hades2.exe', executables: ['hades2-linux'] },
        sortOrder: 1,
      },
    ],
  })
  assert.ok(manifest)

  const ann = manifest.announcements[0]
  const expired = manifest.announcements[1]
  assert.equal(isAnnouncementActive(ann, now, storage), true)
  assert.equal(isAnnouncementActive(expired, now, storage), false)
  assert.equal(checkAnnouncementDismissed('ann-1', storage), false)
  assert.equal(writeDismissedAnnouncement('ann-1', storage), true)
  assert.equal(checkAnnouncementDismissed('ann-1', storage), true)
  assert.equal(isAnnouncementActive(ann, now, storage), false)

  const portalGames = extractPortalGames(manifest)
  assert.deepEqual(portalGames, { 'hades2.exe': 'Hades II', 'hades2-linux': 'Hades II' })
  // Windows detection (case-insensitive custom keys)
  assert.equal(detect(['D:\\Games\\Hades2.EXE'], new Map(), portalGames), 'Hades II')
  // Linux detection (POSIX path without .exe suffix matching Portal .exe entry)
  assert.equal(detect(['/home/user/games/hades2'], new Map(), portalGames, posixPath.posix), 'Hades II')
})

test('launch softlock regression: Workspace checks !chatOpen in useLaunchReady and desktop/main.cjs keeps splash fail-safe timeout', () => {
  const workspaceSrc = readFileSync(
    fileURLToPath(new URL('../src/Workspace.tsx', import.meta.url)),
    'utf8',
  )
  const launchReadyLine = workspaceSrc.match(/useLaunchReady\(([^\n]+)\)/)?.[1] ?? ''
  assert.ok(launchReadyLine.length > 0, 'Expected useLaunchReady(...) call in src/Workspace.tsx')
  assert.match(
    launchReadyLine,
    /!chatOpen\b/,
    'src/Workspace.tsx must include !chatOpen inside useLaunchReady(...) so closing chat cannot softlock launch',
  )

  const mainSrc = readFileSync(
    fileURLToPath(new URL('../desktop/main.cjs', import.meta.url)),
    'utf8',
  )
  assert.match(
    mainSrc,
    /readyFallback\s*=\s*setTimeout\([\s\S]{0,160}resolve\(\)[\s\S]{0,60},\s*\d+\s*\)/,
    'desktop/main.cjs must keep the splash fail-safe timeout so launch can never hang indefinitely',
  )
})
