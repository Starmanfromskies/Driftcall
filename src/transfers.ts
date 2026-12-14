import { currentSession, host, responseError } from './api'
export function sendLarge(
  file: File,
  payload: { text: string; channelId: number; replyTo?: number | null },
  progress: (n: number) => void,
): Promise<{ message: any }> {
  const session = currentSession()
  const xhr = new XMLHttpRequest()
  xhr.open('POST', host + '/api/upload')
  xhr.setRequestHeader('Authorization', 'Bearer ' + session)
  xhr.setRequestHeader('Content-Type', 'application/octet-stream')
  const meta = JSON.stringify({ ...payload, name: file.name })
  xhr.setRequestHeader('X-Drift-Meta', btoa(String.fromCharCode(...new TextEncoder().encode(meta))))
  xhr.responseType = 'json'
  return new Promise((resolve, reject) => {
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.floor((100 * e.loaded) / e.total))
    }
    // A non-JSON body (such as a proxy error page) arrives as null.
    xhr.onload = () =>
      xhr.status === 200 && xhr.response?.message
        ? resolve(xhr.response)
        : reject(
            xhr.status === 200
              ? Error('Upload failed.')
              : responseError(xhr.status, xhr.response ?? undefined, session),
          )
    xhr.onerror = xhr.onabort = () => reject(Error('Transfer interrupted. Please try again.'))
    xhr.send(file)
  })
}
export async function saveLarge(
  messageId: number,
  name: string,
  progress: (n: number) => void,
): Promise<void> {
  const stop = window.drift.transferProgress((id, n) => {
    if (id === messageId) progress(n)
  })
  try {
    await window.drift.download(messageId, name, currentSession())
  } finally {
    stop()
  }
}
