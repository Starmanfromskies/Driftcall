export const phrases = [
  'Lucid Dreams',
  'Lucid Games',
  'Chat in lucidity',
  'Lucid Nights',
  'Lucid Mornings',
  'Lucid Moments',
  'Lucid Voices',
  'Lucid Lobbies',
  'Lucid After Dark',
  'A little more Lucid',
  'Get Lucid together',
  'Stay Lucid, stay close',
  'See you in Lucid',
  'Meet me on Lucid',
  'Lucid by moonlight',
  'A Lucid state of play',
  'Dream in stereo',
  'One more round?',
  'Save me a spot',
  'Same crew, new game',
  'Take the scenic route',
  'Co-op starts here',
  'Side quests welcome',
  'Your turn to host',
  'Ready when you are',
  'Bring the whole party',
  'Meet you at spawn',
  'Good game, great company',
  'Make room for one more',
  'Every night is game night',
  'Somewhere between matches',
  'The lobby is half the fun',
  'From hello to overtime',
  'Long calls, short nights',
  'Talk past midnight',
  'Just one more story',
  'Catch up in a whisper',
  'Come as you sound',
  'Say it out loud',
  'Find your frequency',
  'Same wavelength',
  'Laughter travels fast',
  'Miles apart, one room',
  'A voice away',
  'Home is a familiar voice',
  'Make a little noise',
  'Share the good bits',
  'Show us your screen',
  'Give us the play-by-play',
  'Tell me everything',
  'Did you see that?',
  'Put the kettle on',
  'Where were we?',
]

export const DEFAULT_LAUNCH_INTERVAL_MS = 1700

export function shufflePhrases(rng: () => number = Math.random) {
  const deck = [...phrases]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.max(0, Math.min(0.9999999999, rng())) * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

export type LaunchPhraseEntry = {
  id?: string
  text: string
  weight?: number
  sortOrder?: number
  isNew?: boolean
}

export type LaunchManifestLike = {
  launch?: {
    mode?: 'random' | 'sequential'
    intervalMs?: number
    phrases?: readonly LaunchPhraseEntry[]
  }
}

export type LaunchPhrasePlan = {
  lines: string[]
  intervalMs: number
}

function clampWeight(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return 1
  return Math.min(100, Math.max(1, n))
}

function clampInterval(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return DEFAULT_LAUNCH_INTERVAL_MS
  return Math.round(Math.min(15000, Math.max(400, n)))
}

export function buildLaunchSequence(
  manifest?: LaunchManifestLike | null,
  rng: () => number = Math.random,
): LaunchPhrasePlan {
  const launch = manifest?.launch
  const rawPhrases = launch?.phrases
  if (!rawPhrases?.length) {
    return { lines: shufflePhrases(rng), intervalMs: DEFAULT_LAUNCH_INTERVAL_MS }
  }
  const entries = rawPhrases
    .map((item, idx) => ({
      text: typeof item?.text === 'string' ? item.text.trim() : '',
      weight: clampWeight(item?.weight),
      sortOrder: typeof item?.sortOrder === 'number' && Number.isFinite(item.sortOrder) ? item.sortOrder : idx,
      idx,
    }))
    .filter((item) => item.text.length > 0)

  if (!entries.length) {
    return { lines: shufflePhrases(rng), intervalMs: DEFAULT_LAUNCH_INTERVAL_MS }
  }

  const intervalMs = clampInterval(launch?.intervalMs)

  if (launch?.mode === 'sequential') {
    entries.sort((a, b) => a.sortOrder - b.sortOrder || a.idx - b.idx)
    return { lines: entries.map((e) => e.text), intervalMs }
  }

  // Weighted shuffle without replacement: higher weights are drawn earlier and more frequently.
  const pool = [...entries]
  const lines: string[] = []
  while (pool.length > 0) {
    let total = 0
    for (const item of pool) total += item.weight
    const draw = Math.max(0, Math.min(0.9999999999, rng())) * total
    let acc = 0
    let picked = pool.length - 1
    for (let i = 0; i < pool.length; i++) {
      acc += pool[i].weight
      if (draw < acc) {
        picked = i
        break
      }
    }
    lines.push(pool[picked].text)
    pool.splice(picked, 1)
  }
  return { lines, intervalMs }
}

export const getLaunchPhrasePlan = buildLaunchSequence
