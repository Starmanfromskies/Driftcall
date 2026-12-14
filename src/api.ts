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

const unreachable = 'Could not reach Driftcall. Check your connection and try again.'

// Turns a failed response into a readable error. `data` is undefined when the body was not
// JSON, for example a proxy error page during a restart. A 401 for the session that sent the
// request signs out.
export function responseError(status: number, data: unknown, sentWith: string) {
  if (status === 401 && sentWith && sentWith === token) window.dispatchEvent(new Event('session-expired'))
  const error = (data as { error?: unknown } | null | undefined)?.error
  if (typeof error === 'string' && error) return Error(error)
  if (data === undefined)
    return Error('Driftcall is unavailable right now (HTTP ' + status + '). Please try again shortly.')
  return Error('Request failed. Please try again.')
}

export async function api<T = any>(action: string, payload: any = {}): Promise<T> {
  const before = token
  const failed = (e: unknown): never => {
    throw Error(
      e instanceof DOMException && e.name === 'TimeoutError'
        ? 'Driftcall took too long to respond. Check your connection and try again.'
        : unreachable,
    )
  }
  const res = await fetch(host + '/api/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  }).catch(failed)
  const body = await res.text().catch(failed)
  let data: any
  try {
    data = JSON.parse(body)
  } catch {
    data = undefined
  }
  if (!res.ok) throw responseError(res.status, data, before)
  if (data === undefined)
    throw Error('Driftcall sent an unreadable response (HTTP ' + res.status + '). Please try again.')
  return data
}
