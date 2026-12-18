import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PATCH_NOTES } from '../src/patchNotes.ts'

function compareSemver(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0)
  }
  return 0
}

test('PATCH_NOTES starts with current package version in strictly descending semver order', () => {
  const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'))
  assert.ok(PATCH_NOTES.length >= 5, 'Expected recent patch note history')
  assert.equal(PATCH_NOTES[0].version, pkg.version)

  const seen = new Set()
  const validKinds = new Set(['new', 'improved', 'fixed'])
  for (let i = 0; i < PATCH_NOTES.length; i++) {
    const note = PATCH_NOTES[i]
    assert.match(note.version, /^\d+\.\d+\.\d+$/)
    assert.ok(!seen.has(note.version), 'Duplicate patch note version ' + note.version)
    seen.add(note.version)
    assert.match(note.date, /^\d{4}-\d{2}-\d{2}$/)
    assert.ok(note.title.trim().length > 0)
    assert.ok(note.changes.length > 0)
    for (const change of note.changes) {
      assert.ok(validKinds.has(change.kind), 'Invalid kind ' + change.kind)
      assert.ok(change.text.trim().length > 0)
    }
    if (i > 0) {
      assert.ok(
        compareSemver(PATCH_NOTES[i - 1].version, note.version) > 0,
        `Patch notes must be descending: ${PATCH_NOTES[i - 1].version} vs ${note.version}`,
      )
    }
  }
})
