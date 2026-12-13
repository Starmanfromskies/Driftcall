import config from '../desktop/host.json'
export const host = 'https://' + config.host
export const ws = 'wss://' + config.host
let token = ''
export function setToken(t: string) {
  token = t
}
export function currentSession() {
  return token
}
export async function api<T = any>(action: string, payload: any = {}): Promise<T> {
  const before = token
  const res = await fetch(host + '/api/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  }).catch(() => {
    throw Error('Could not reach Driftcall. Check your connection and try again.')
  })
  let data = await res.json()
  if (!res.ok) {
    if (res.status === 401 && before && before === token) window.dispatchEvent(new Event('session-expired'))
    throw Error(data.error || 'Request failed. Please try again.')
  }
  return data
}
