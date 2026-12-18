import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normal, destination, splashOptions } from '../desktop/launch.cjs'
import { cardOrigin } from '../desktop/launch-updater.cjs'
import { phrases, shufflePhrases } from '../src/launchPhrases.ts'

test('the opening phrases include the three originals and 50 distinct short alternatives', () => {
  const shuffled = shufflePhrases()
  assert.equal(new Set(shuffled).size, 53)
  assert.deepEqual(new Set(shuffled), new Set(phrases))
  for (const phrase of ['Lucid Dreams', 'Lucid Games', 'Chat in lucidity'])
    assert.ok(shuffled.includes(phrase))
  assert.ok(shuffled.every((s) => s.length <= 36))
})

test('the expanded window stays centered and fits the current work area, including negative origins', () => {
  assert.deepEqual(
    destination({ x: 750, y: 365, width: 420, height: 310 }, { x: 0, y: 0, width: 1920, height: 1040 }),
    {
      x: 330,
      y: 108,
      width: 1260,
      height: 824,
    },
  )
  const small = { x: -960, y: -120, width: 960, height: 620 }
  assert.deepEqual(destination({ x: -425, y: 60, width: 420, height: 310 }, small), small)
})

test('the opening layer is transparent with no native border or shadow', () => {
  const options = splashOptions(normal)
  assert.equal(options.transparent, true)
  assert.equal(options.backgroundColor, '#00000000')
  for (const key of ['show', 'frame', 'thickFrame', 'hasShadow', 'resizable', 'maximizable'])
    assert.equal(options[key], false)
})
test('the normal window keeps its bounds after a centered reveal', () => {
  const bounds = { ...normal, x: 200, y: 90 }
  assert.deepEqual(destination(bounds, { x: 0, y: 0, width: 1920, height: 1080 }), bounds)
  assert.deepEqual(cardOrigin(bounds), { x: 620, y: 347 })
})
