import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compact, destination, expandWindow } from '../desktop/launch.cjs'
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
  assert.deepEqual(destination({ x: 750, y: 365, ...compact }, { x: 0, y: 0, width: 1920, height: 1040 }), {
    x: 330,
    y: 108,
    width: 1260,
    height: 824,
  })
  const small = { x: -960, y: -120, width: 960, height: 620 }
  assert.deepEqual(destination({ x: -425, y: 60, ...compact }, small), small)
})

test('reduced motion and hidden windows move to the final size in one step', async () => {
  for (const visible of [true, false]) {
    const calls = []
    await expandWindow(
      {
        getBounds: () => ({ ...compact, x: 0, y: 0 }),
        isVisible: () => visible,
        isDestroyed: () => false,
        setResizable: (v) => calls.push(v),
        setBounds: (rect) => calls.push(rect),
        setMinimumSize: (...size) => calls.push(size),
        setMaximizable: (v) => calls.push(v),
      },
      { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) },
      visible,
    )
    assert.deepEqual(calls, [true, { x: 0, y: 0, width: 1260, height: 824 }, [1000, 660], true])
  }
})
