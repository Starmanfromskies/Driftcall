import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import {
  SLOW_THRESHOLD_MS,
  STALL_TIMEOUT_MS,
  FORCE_REVEAL_EXTRA_MS,
  planRecovery,
  createLaunchHealth,
} from '../desktop/launch-health.cjs'

test('planRecovery selects safe stage-specific actions at 20s startup stall', () => {
  assert.equal(SLOW_THRESHOLD_MS, 10_000)
  assert.equal(STALL_TIMEOUT_MS, 20_000)
  assert.equal(FORCE_REVEAL_EXTRA_MS, 12_000)

  // Stuck in boot/init -> clear cache and reload on first attempt, force reveal on second
  const boot1 = planRecovery({ stage: 'init', attempt: 1, routeReachable: true, hasSession: true })
  assert.equal(boot1.action, 'clear-cache-reload')
  assert.equal(boot1.suggestClearCache, true)
  assert.equal(boot1.suggestResetSession, false)

  const boot2 = planRecovery({ stage: 'init', attempt: 2, consecutiveFailures: 2, hasSession: true })
  assert.equal(boot2.action, 'reveal-main')
  assert.equal(boot2.suggestResetSession, true)

  // Stuck in routing/state when offline -> retry route first, then reveal main
  const net1 = planRecovery({ stage: 'state', attempt: 1, routeReachable: false, hasSession: true })
  assert.equal(net1.action, 'retry-route')
  const net2 = planRecovery({ stage: 'state', attempt: 2, routeReachable: false, hasSession: true })
  assert.equal(net2.action, 'reveal-main')

  // Repeated failure in state while reachable -> clear cache and offer sign-out
  const stateRepeat = planRecovery({
    stage: 'state',
    attempt: 1,
    consecutiveFailures: 1,
    routeReachable: true,
    hasSession: true,
  })
  assert.equal(stateRepeat.action, 'clear-cache-reload')
  assert.equal(stateRepeat.suggestResetSession, true)

  // Stuck update download -> cancel update so Lucid opens normally
  const upd = planRecovery({ stage: 'update', attempt: 1 })
  assert.equal(upd.action, 'cancel-update')
})

test('createLaunchHealth persists unclean exits across restarts and drains pending incidents once', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'lucid-launch-health-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  let clock = 1_000_000
  const h1 = createLaunchHealth(dir, { now: () => clock })
  const boot1 = h1.beginLaunch({ version: '1.0.44', platform: 'win32' })
  assert.equal(boot1.consecutiveFailures, 0)
  assert.equal(boot1.hadPreviousFailure, false)

  h1.setStage('messages')
  // Simulate user killing frozen launcher after 25s (never calls markReady)
  clock += 25_000

  const h2 = createLaunchHealth(dir, { now: () => clock })
  const boot2 = h2.beginLaunch({ version: '1.0.44', platform: 'win32' })
  assert.equal(boot2.hadPreviousFailure, true)
  assert.equal(boot2.consecutiveFailures, 1)
  assert.equal(boot2.pendingCount, 1)

  const drained = h2.consumeIncidents()
  assert.equal(drained.length, 1)
  assert.equal(drained[0].kind, 'launch_unclean_exit')
  assert.equal(drained[0].stage, 'messages')
  assert.equal(drained[0].elapsedMs, 25_000)

  // Consuming a second time returns empty
  assert.deepEqual(h2.consumeIncidents(), [])

  // Clean completion resets consecutiveFailures
  h2.markReady()
  const h3 = createLaunchHealth(dir, { now: () => clock + 5_000 })
  const boot3 = h3.beginLaunch({ version: '1.0.44', platform: 'win32' })
  assert.equal(boot3.hadPreviousFailure, false)
  assert.equal(boot3.consecutiveFailures, 0)
})

test('createLaunchHealth records abandoned launches without duplicating on next boot', (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'lucid-launch-abandon-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  let clock = 2_000_000
  const h1 = createLaunchHealth(dir, { now: () => clock })
  h1.beginLaunch({ version: '1.0.44', platform: 'win32' })
  h1.setStage('state')
  clock += 18_000
  h1.markAbandoned('Launcher closed while stuck at stage "state"')

  const h2 = createLaunchHealth(dir, { now: () => clock + 2_000 })
  const boot2 = h2.beginLaunch({ version: '1.0.44', platform: 'win32' })
  assert.equal(boot2.consecutiveFailures, 1)
  const incidents = h2.consumeIncidents()
  assert.equal(incidents.length, 1)
  assert.equal(incidents[0].kind, 'launch_abandoned')
  assert.equal(incidents[0].stage, 'state')
})
