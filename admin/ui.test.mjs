import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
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
  await page.addInitScript(() => {
    const users = ['Alex', 'Nika', 'Sam', 'Dani', 'Chris', 'Mina'].map((displayName, i) => ({
      displayName,
      id: i + 1,
      username: displayName.toLowerCase(),
      sessions: i + 1,
      online: i < 3,
      status: '',
      bytes: 4800000,
      joined: Date.now(),
      vip: i === 1,
      voice: i === 1 ? { voiceId: 1 } : null,
    }))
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
        return dashboard
      },
    }
  })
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
  await button('Activity').click()
  await page.getByText('Recent changes').waitFor()
  assert.deepEqual(errors, [])
  console.log('Owner sign-in, moderation, server preference, updates and SSH form passed on local fixture.')
} finally {
  await browser.close()
}
