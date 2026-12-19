import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { DEFAULT_ROLES } from '../server/features.mjs'
const executablePath = [
  process.env.DRIFTCALL_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && existsSync(p))
const browser = await chromium.launch({ executablePath, args: ['--allow-file-access-from-files'] })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 790 } })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(/^https?:/, (route) => route.abort())
  await page.addInitScript((defaultRoles) => {
    const roles = structuredClone(defaultRoles).map((r, i) => ({
      ...r,
      memberCount: r.id === 'founder' ? 1 : r.id === 'vip' ? 1 : r.id === 'user' ? 4 : 0,
      updatedAt: Date.now() + i,
    }))
    const badgeOf = (id) => {
      const r = roles.find((x) => x.id === id) || roles.find((x) => x.id === 'user')
      return {
        id: r.id,
        name: r.name,
        badgeStyle: r.badgeStyle,
        badgeEmoji: r.badgeEmoji,
        badgeText: r.badgeText,
        badgePlacement: r.badgePlacement,
        badgeSize: r.badgeSize,
      }
    }
    const users = ['Alex', 'Nika', 'Sam', 'Dani', 'Chris', 'Mina'].map((displayName, i) => {
      const roleId = i === 0 ? 'founder' : i === 1 ? 'vip' : 'user'
      return {
        displayName,
        id: i + 1,
        username: displayName.toLowerCase(),
        sessions: i + 1,
        online: i < 3,
        status: '',
        bytes: 4800000,
        joined: Date.now(),
        vip: i === 1,
        roleId,
        role: badgeOf(roleId),
        featureOverrides: {},
        voice: i === 1 ? { voiceId: 1 } : null,
      }
    })
    const stats = {
      rx: 43e9,
      tx: 58e9,
      ram: 8e9,
      memory: 2.1e9,
      disk: 100e9,
      free: 45e9,
      load: 1.55,
      cores: 4,
      uptime: 43000,
    }
    const dashboard = {
      users,
      owner: 1,
      servers: [
        {
          id: 1,
          name: 'The Hangout',
          owner: 1,
          members: users.map((u) => ({ userId: u.id, role: u.id === 1 ? 'owner' : 'member', boosts: 0 })),
          invite: 'test',
          nodeId: -1,
          channels: [{ id: 1, name: 'General', type: 'text' }],
        },
      ],
      nodes: [
        { name: 'Core', id: 0, online: true, stats, updates: true, calls: 1 },
        { id: 1, name: 'Frankfurt', host: 'media.example.org', enabled: 1, online: true, stats, calls: 2 },
      ],
      roles,
      diagnostics: [
        {
          id: 7,
          userId: 2,
          username: 'nika',
          displayName: 'Nika',
          createdAt: Date.now(),
          version: '1.0.35',
          platform: 'win32',
          trigger: 'auto-stream-issue',
          severity: 'warning',
          summary: 'Screen share dropped below 15 FPS',
          findings: [
            {
              code: 'stream.low_fps',
              severity: 'warning',
              title: 'Screen share dropped below 15 FPS',
              detail: 'Avg 11 FPS — bandwidth-limited.',
            },
          ],
        },
      ],
      log: [],
    }
    let report,
      attempt = 0
    window.panel = {
      status: (fn) => {
        report = fn
      },
      run: async (name, body) => {
        if (name === 'info') return { version: '1.0.0', core: 'core.example.org' }
        if (name === 'check') return null
        if (name === 'diagReport') {
          return {
            ...dashboard.diagnostics[0],
            report: { version: '1.0.35', metrics: { outAvgFps: 11, avgRttMs: 230 } },
          }
        }
        if (name === 'createKey') return { filename: 'test_key', publicKey: 'ssh-ed25519 TEST-ONLY' }
        if (name === 'remote') {
          report('Checking the SSH host fingerprint')
          if (!attempt++) throw Error('SSH authentication failed. Try the SSH key guide or a sudo user.')
          report('Downloading the private Node.js runtime')
          report('Downloading LiveKit')
          report('Public TCP 18000 and 7881 · UDP 7882 · local signaling 7880 (keep private)')
          report('Automatic recovery enabled')
          return dashboard
        }
        if (body?.op === 'suspend') users[body.userId - 1].suspended = true
        if (body?.op === 'updates') dashboard.nodes.forEach((n) => (n.updates = n.id === body.nodeId))
        if (body?.op === 'roleCreate') {
          const created = {
            id: body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            name: body.name,
            description: body.description || '',
            priority: body.priority ?? 20,
            isDefault: false,
            badgeStyle: body.badgeStyle || 'titanium-crest',
            badgeEmoji: body.badgeEmoji || '✨',
            badgeText: body.badgeText || body.name,
            badgePlacement: body.badgePlacement || 'profile',
            badgeSize: body.badgeSize || 'standard',
            features: body.features || { ...roles[0].features },
            memberCount: 0,
            updatedAt: Date.now(),
          }
          roles.push(created)
        }
        if (body?.op === 'roleUpdate') {
          const target = roles.find((r) => r.id === body.roleId)
          if (target) Object.assign(target, body, { updatedAt: Date.now() })
        }
        if (body?.op === 'roleDelete') {
          const idx = roles.findIndex((r) => r.id === body.roleId)
          if (idx >= 0) roles.splice(idx, 1)
          for (const u of users)
            if (u.roleId === body.roleId) {
              u.roleId = 'user'
              u.role = badgeOf('user')
            }
        }
        if (body?.op === 'userRole') {
          const target = users.find((u) => u.id === body.userId)
          if (target) {
            target.roleId = body.roleId
            target.role = badgeOf(body.roleId)
          }
        }
        if (body?.op === 'userFeatureOverride') {
          const target = users.find((u) => u.id === body.userId)
          if (target) {
            if (body.state === 'inherit') delete target.featureOverrides[body.feature]
            else target.featureOverrides[body.feature] = body.state
          }
        }
        return structuredClone(dashboard)
      },
    }
  }, DEFAULT_ROLES)
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const shot = async (name) => {
    if (process.env.DRIFTCALL_SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.DRIFTCALL_SCREENSHOTS, name + '.png') })
  }
  await page.getByLabel('Username').fill('alex')
  await page.getByLabel('Password').fill('test-only')
  await shot('login')
  await button('Sign in').click()
  await page.getByText('Nika', { exact: true }).click()
  await shot('accounts')
  await button('Suspend').click()
  await button('Confirm').click()
  await button('Restore').waitFor()
  await button('Communities').click()
  await page.getByLabel('Preferred call server').selectOption('1')
  await button('Servers').click()
  await shot('servers')
  await button('Use for updates').click()
  await button('Confirm').click()
  await button('Add server').click()
  await page.getByLabel('SSH host').fill('node.example.org')
  await shot('ssh')
  await page.getByLabel('Location name').fill('Amsterdam')
  await page.getByLabel('SSH password').fill('test-only')
  await button('Continue').click()
  await button('Confirm').click()
  await page.getByText('SSH authentication failed.', { exact: false }).waitFor()
  await page.getByLabel('New key passphrase').fill('testing-key-123')
  await button('Create key file').click()
  assert.match(await page.getByLabel('Public key command').inputValue(), /ssh-ed25519 TEST-ONLY/)
  await shot('key-guide')
  await button('Continue').click()
  await button('Confirm').click()
  await page.getByText('Automatic recovery enabled').waitFor()
  await page.getByRole('log').getByText('Downloading LiveKit').waitFor()
  await page.getByRole('log').getByText('Downloading the private Node.js runtime').waitFor()
  await shot('ports')
  await button('Done').click()
  assert.ok(await button('Add server').isEnabled())
  await button('APP').click()
  assert.equal(await page.locator('.app-role-list > button').count(), 7)
  assert.equal(await page.locator('.app-badge-gallery .app-style-card').count(), 20)
  await page.locator('.app-badge-gallery .app-style-card').nth(4).click()
  await page
    .locator('[data-feature-key="stream.uhd4k"]')
    .getByRole('button', { name: 'Locked', exact: true })
    .click()
  await button('Save role').click()
  await shot('app-roles')
  await button('New role').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Role name').fill('Partner')
  await dialog.getByRole('button', { name: 'Create role', exact: true }).click()
  await page.locator('.app-role-list').getByText('Partner').waitFor()
  await page.locator('.app-role-list > button').filter({ hasText: 'Partner' }).click()
  await button('Delete').click()
  await button('Confirm').click()
  await page.getByRole('tab', { name: /Per-User Access/ }).click()
  await page.getByLabel('Assigned role').selectOption('pro')
  await shot('app-users')
  await button('Lucid Diagnostic').click()
  await page.getByText('Screen share dropped below 15 FPS').first().waitFor()
  await button('Load full telemetry').click()
  await page.locator('.diag-json').waitFor()
  await button('Activity').click()
  await page.getByText('Recent changes').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Owner sign-in, moderation, server preference, updates, APP roles/badges and SSH form passed on local fixture.',
  )
} finally {
  await browser.close()
}
