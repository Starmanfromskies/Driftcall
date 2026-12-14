// Whether this client is connected to a call. Workspace writes it; the title bar
// and settings page read it, for example to warn before an update restart.
let inCall = false
const listeners = new Set<() => void>()

export function setInCall(value: boolean) {
  if (value === inCall) return
  inCall = value
  for (const listener of listeners) listener()
}

export function isInCall() {
  return inCall
}

export function subscribeInCall(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
