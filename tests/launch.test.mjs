import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openingRect, normal, destination, expandWindow } from '../desktop/launch.cjs'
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

test('reduced motion and hidden windows move to the final size in one step', async () => {
  for (const visible of [true, false]) {
    const calls = []
    await expandWindow(
      {
        getBounds: () => ({ ...normal, x: 0, y: 0 }),
        isVisible: () => visible,
        isDestroyed: () => false,
        setShape: (rects) => calls.push(rects),
        setResizable: (v) => calls.push(v),
        setBounds: (rect) => calls.push(rect),
        setMinimumSize: (...size) => calls.push(size),
        setMaximizable: (v) => calls.push(v),
      },
      { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) },
      visible,
    )
    assert.deepEqual(calls, [[], true, [1000, 660], true])
  }
})

test('the opening region grows symmetrically without resizing the renderer', async () => {
  let prev = openingRect(normal, 0)
  assert.deepEqual(prev, { x: 420, y: 257, width: 420, height: 310 })
  const frames = []
  await expandWindow(
    {
      getBounds: () => ({ ...normal, x: 200, y: 100 }),
      isDestroyed: () => false,
      isVisible: () => true,
      isMinimized: () => false,
      setShape: (rs) => frames.push(rs),
      setResizable() {},
      setMinimumSize() {},
      setMaximizable() {},
    },
    { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) },
    false,
  )
  assert.deepEqual(frames.pop(), [])
  assert.ok(frames.length > 1)
  for (const [r] of frames) {
    assert.equal(r.x * 2 + r.width, normal.width)
    assert.equal(r.y * 2 + r.height, normal.height)
    assert.ok(r.width >= prev.width && r.height >= prev.height)
    prev = r
  }
})
