import { useSyncExternalStore } from 'react'
import { isInCall, subscribeInCall } from './callState'

// Desktop update state shared by the title bar and the settings page. The bridge
// calls are the same as before: `check` finds a signed update, `upgrade` downloads
// and starts the installer, and `progress` reports the download percentage.
export type UpdateInfo = { version: string; size: number }
export type UpdateState = {
  version: string
  available: UpdateInfo | null
  // Short message about the last check or download, for example 'Up to date'.
  message: string
  checking: boolean
  // -1 while idle, otherwise the download percentage.
  progress: number
}

let state: UpdateState = { version: '', available: null, message: '', checking: false, progress: -1 }
const listeners = new Set<() => void>()
let run = 0

function update(changes: Partial<UpdateState>) {
  state = { ...state, ...changes }
  for (const listener of listeners) listener()
}

export function subscribeUpdates(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getUpdates() {
  return state
}

export function useUpdates() {
  return useSyncExternalStore(subscribeUpdates, getUpdates)
}

export function useInCall() {
  return useSyncExternalStore(subscribeInCall, isInCall)
}

export function setAppVersion(version: string) {
  if (version !== state.version) update({ version })
}

// A manual check reports its result. The silent startup check only reveals an update.
export async function checkForUpdates(manual = true) {
  if (state.progress >= 0) return
  const request = ++run
  if (manual) update({ message: 'Checking…', checking: true })
  try {
    const available = await window.drift.check()
    if (request !== run) return
    update({ available, message: manual && !available ? 'Up to date' : '', checking: false })
  } catch {
    if (request !== run) return
    update(manual ? { message: 'Check failed. Try again.', checking: false } : { checking: false })
  }
}

// Installing restarts Lucid, which ends any active call.
export function installEndsCall() {
  return window.drift.platform !== 'linux' && isInCall()
}

export async function installUpdate() {
  if (!state.available || state.progress >= 0) return
  if (window.drift.platform === 'linux') {
    return window.drift.open(
      'https://github.com/Starmanfromskies/Lucid/releases/tag/v' + state.available.version,
    )
  }
  run++
  update({ progress: 0, message: '', checking: false })
  try {
    await window.drift.upgrade()
  } catch {
    update({ progress: -1, message: 'Download failed. Try again.' })
  }
}

// Call once from the app shell. Returns the unsubscribe function.
export function watchUpdateProgress() {
  return window.drift.progress((percent) => update({ progress: percent }))
}

export function megabytes(size: number) {
  return (size / 1_000_000).toFixed(1) + ' MB'
}
