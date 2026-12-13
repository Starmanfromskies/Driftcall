import { useEffect, useState } from 'react'
import { api, currentSession } from './api'

const cache = new Map<string, Promise<string>>()
let account = ''
function pictures() {
  if (account !== currentSession()) {
    account = currentSession()
    cache.clear()
  }
  return cache
}
function remember(id: string, url: Promise<string>) {
  const entries = pictures()
  if (entries.size >= 48) entries.delete(entries.keys().next().value!)
  entries.set(id, url)
  return url
}
export function usePicture(id?: string) {
  const [loaded, setLoaded] = useState<{ id: string; url: string }>()
  const local = id?.startsWith('data:') || id?.startsWith('blob:')
  useEffect(() => {
    if (!id || local) return
    let active = true
    const p =
      pictures().get(id) ||
      remember(
        id,
        api<{ data: string }>('picture', { id }).then((r) => r.data),
      )
    void p
      .then((url) => {
        if (active) setLoaded({ id, url })
      })
      .catch(() => {
        if (cache.get(id) === p) cache.delete(id)
      })
    return () => {
      active = false
    }
  }, [id, local])
  return local ? id : id && loaded?.id === id ? loaded.url : undefined
}

export async function uploadPicture(data: string) {
  const { id } = await api<{ id: string }>('uploadPicture', { data })
  remember(id, Promise.resolve(data))
  return id
}
