import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  BADGE_PLACEMENTS,
  BADGE_SIZES,
  BADGE_STYLES,
  DEFAULT_ROLES,
  DEFAULT_ROLE_ID,
  FEATURES,
  FEATURE_GROUPS,
  FEATURE_KEYS,
  FEATURE_STATES,
  featureMessage,
  resolveFeatures,
} from '../server/features.mjs'

test('default roles cover Founder, Co-Founder, VIP, Pro, Plus, Beta-Tester and default User', () => {
  const names = DEFAULT_ROLES.map((r) => r.name)
  for (const required of ['Founder', 'Co-Founder', 'VIP', 'Pro', 'Plus', 'Beta-Tester', 'User']) {
    assert.ok(names.includes(required), 'Missing default role: ' + required)
  }
  const userRole = DEFAULT_ROLES.find((r) => r.id === DEFAULT_ROLE_ID)
  assert.ok(userRole && userRole.isDefault === true)
  for (const role of DEFAULT_ROLES) {
    assert.ok(BADGE_PLACEMENTS.includes(role.badgePlacement))
    assert.ok(BADGE_SIZES.includes(role.badgeSize))
    assert.ok(
      BADGE_STYLES.some((s) => s.id === role.badgeStyle),
      'Invalid badgeStyle on ' + role.id,
    )
  }
})

test('20 animated role badge styles exist in both registry and CSS with reduced-motion support', () => {
  assert.equal(BADGE_STYLES.length, 20)
  const ids = new Set(BADGE_STYLES.map((s) => s.id))
  assert.equal(ids.size, 20)
  const css = readFileSync(resolve('src/role-badge.css'), 'utf8')
  for (const style of BADGE_STYLES) {
    assert.ok(style.emoji.length > 0, 'Missing emoji on ' + style.id)
    assert.ok(
      css.includes(`.rb-badge[data-style='${style.id}']`),
      'Missing CSS rule for badge style ' + style.id,
    )
  }
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
})

test('feature registry stays synchronized with TypeScript declarations and Admin remote deploy', () => {
  const groupIds = new Set(FEATURE_GROUPS.map((g) => g.id))
  assert.ok(FEATURES.length >= 30)
  for (const feat of FEATURES) {
    assert.ok(groupIds.has(feat.group), 'Unknown group on ' + feat.key)
    assert.ok(feat.label.trim().length > 0)
    assert.ok(feat.description.trim().length > 0)
    assert.ok(FEATURE_STATES.includes(feat.defaultUserState))
  }
  const dts = readFileSync(resolve('server/features.d.mts'), 'utf8')
  for (const key of FEATURE_KEYS) {
    assert.ok(dts.includes(`'${key}'`), 'Feature key missing from server/features.d.mts: ' + key)
  }
  const remote = readFileSync(resolve('admin/remote.cjs'), 'utf8')
  assert.match(remote, /server\/features\.mjs/)
  assert.match(remote, /server\/entitlements\.mjs/)
  assert.match(remote, /server\/diagnostics\.mjs/)
})

test('feature resolution honors role defaults, per-user overrides and unavailable/locked messages', () => {
  const resolved = resolveFeatures(
    { 'profile.scenes': 'locked', 'stream.uhd4k': 'disabled', 'chat.tenor': 'hidden' },
    { 'profile.scenes': 'enabled', 'audio.soundboard': 'disabled' },
    ['profile.vipCosmetics'],
  )
  assert.equal(resolved['profile.scenes'], 'enabled')
  assert.equal(resolved['stream.uhd4k'], 'disabled')
  assert.equal(resolved['chat.tenor'], 'hidden')
  assert.equal(resolved['audio.soundboard'], 'disabled')
  assert.equal(resolved['profile.vipCosmetics'], 'enabled')
  assert.equal(featureMessage('disabled', '4K Streaming'), 'This feature is currently unavailable.')
  assert.match(featureMessage('locked', '4K Streaming'), /locked/i)
})
