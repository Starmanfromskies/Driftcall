import { useEffect, useState } from 'react'
import { api } from './api'

// Picture IDs are random keys for immutable uploads, so the bytes never change. They are
// kept as Blobs in IndexedDB across restarts and shown through object URLs. If IndexedDB
// is unavailable the cache works in memory only.
const databaseName = 'driftcall-pictures'
const diskBudget = 256 * 1024 ** 2
const memoryBudget = 24 * 1024 ** 2

type Entry = {
  url?: string
  size: number
  // Mounted components showing this picture. Their URL is never revoked.
  users: number
  used: number
  loading?: Promise<string>
}
const entries = new Map<string, Entry>()
let memoryBytes = 0
let clock = 0
let trimTimer: ReturnType<typeof setTimeout> | undefined

function entry(id: string) {
  let found = entries.get(id)
  if (!found) {
    found = { size: 0, users: 0, used: 0 }
    entries.set(id, found)
  }
  return found
}

function remember(found: Entry, blob: Blob) {
  if (!found.url) {
    found.url = URL.createObjectURL(blob)
    found.size = blob.size
    memoryBytes += blob.size
  }
  found.used = ++clock
  scheduleTrim()
  return found.url
}

// Runs after the current React commit, so a picture released by one component and
// taken by another in the same commit keeps its URL.
function scheduleTrim() {
  trimTimer ??= setTimeout(() => {
    trimTimer = undefined
    trimMemory()
  }, 0)
}

function trimMemory(budget = memoryBudget) {
  for (const [id, found] of entries) {
    if (!found.url && !found.loading && !found.users) entries.delete(id)
  }
  if (memoryBytes <= budget) return
  const idle = [...entries]
    .filter(([, e]) => e.url && !e.users && !e.loading)
    .sort((a, b) => a[1].used - b[1].used)
  for (const [id, found] of idle) {
    if (memoryBytes <= budget) break
    URL.revokeObjectURL(found.url!)
    memoryBytes -= found.size
    entries.delete(id)
  }
}

// Release unmounted picture blobs promptly when hidden in the tray so idle RAM stays low.
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  const releaseHidden = () => {
    if (document.hidden || document.documentElement.hasAttribute('data-art-paused')) trimMemory(0)
  }
  document.addEventListener('visibilitychange', releaseHidden)
  new MutationObserver(releaseHidden).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-art-paused'],
  })
}

function toBlob(data: string) {
  const comma = data.indexOf(',')
  const header = data.slice(0, comma)
  const type = /^data:([^;,]+)/.exec(header)?.[1] || 'application/octet-stream'
  const payload = data.slice(comma + 1)
  if (!header.endsWith(';base64')) return new Blob([decodeURIComponent(payload)], { type })
  const text = atob(payload)
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return new Blob([bytes], { type })
}

// IndexedDB: 'blobs' holds the bytes, 'meta' holds { id, size, used } for LRU eviction, so
// recording a use never rewrites a Blob.
let database: Promise<IDBDatabase | null> | undefined
function disk() {
  database ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(databaseName, 1)
      request.onupgradeneeded = () => {
        const db = request.result
        db.createObjectStore('blobs')
        db.createObjectStore('meta', { keyPath: 'id' }).createIndex('used', 'used')
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => db.close()
        db.onclose = () => {
          database = undefined
        }
        resolve(db)
      }
      request.onerror = request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return database
}

function transaction<T>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => () => T) {
  return disk().then(
    (db) =>
      new Promise<T | undefined>((resolve) => {
        if (!db) return resolve(undefined)
        try {
          const tx = db.transaction(stores, mode)
          const result = work(tx)
          tx.oncomplete = () => resolve(result())
          tx.onerror = tx.onabort = () => resolve(undefined)
        } catch {
          resolve(undefined)
        }
      }),
  )
}

function readDisk(id: string) {
  return transaction(['blobs'], 'readonly', (tx) => {
    const request = tx.objectStore('blobs').get(id)
    return () => (request.result instanceof Blob ? request.result : undefined)
  }).then((blob) => {
    if (blob) touch(id)
    return blob
  })
}

let diskTimer: ReturnType<typeof setTimeout> | undefined
function writeDisk(id: string, blob: Blob) {
  void transaction(['blobs', 'meta'], 'readwrite', (tx) => {
    tx.objectStore('blobs').put(blob, id)
    tx.objectStore('meta').put({ id, size: blob.size, used: Date.now() })
    return () => undefined
  })
  clearTimeout(diskTimer)
  diskTimer = setTimeout(trimDisk, 10_000)
}

// Recording uses is batched. Eviction order only needs to be roughly right.
const touched = new Set<string>()
let touchTimer: ReturnType<typeof setTimeout> | undefined
function touch(id: string) {
  touched.add(id)
  touchTimer ??= setTimeout(() => {
    touchTimer = undefined
    const ids = [...touched]
    touched.clear()
    const now = Date.now()
    void transaction(['meta'], 'readwrite', (tx) => {
      const meta = tx.objectStore('meta')
      for (const key of ids) {
        const request = meta.get(key)
        request.onsuccess = () => {
          if (request.result) meta.put({ ...request.result, used: now })
        }
      }
      return () => undefined
    })
  }, 5000)
}

function trimDisk() {
  void transaction(['blobs', 'meta'], 'readwrite', (tx) => {
    const meta = tx.objectStore('meta')
    const blobs = tx.objectStore('blobs')
    const request = meta.index('used').getAll()
    request.onsuccess = () => {
      const records = request.result as { id: string; size: number }[]
      let total = records.reduce((sum, r) => sum + r.size, 0)
      for (const record of records) {
        if (total <= diskBudget) break
        meta.delete(record.id)
        blobs.delete(record.id)
        total -= record.size
      }
    }
    return () => undefined
  })
}

function load(id: string, found: Entry) {
  if (found.url) {
    found.used = ++clock
    return Promise.resolve(found.url)
  }
  found.loading ??= (async () => {
    try {
      let blob = await readDisk(id)
      if (!blob) {
        const { data } = await api<{ data: string }>('picture', { id })
        blob = toBlob(data)
        writeDisk(id, blob)
      }
      return remember(found, blob)
    } finally {
      found.loading = undefined
      scheduleTrim()
    }
  })()
  return found.loading
}

function peek(id: string) {
  const found = entries.get(id)
  if (found?.url) found.used = ++clock
  return found?.url
}

export function usePicture(id?: string) {
  const [loaded, setLoaded] = useState<{ id: string; url: string }>()
  const local = id?.startsWith('data:') || id?.startsWith('blob:')
  useEffect(() => {
    if (!id || local) return
    let active = true
    const found = entry(id)
    found.users++
    void load(id, found)
      .then((url) => {
        if (active) setLoaded({ id, url })
      })
      .catch(() => {})
    return () => {
      active = false
      found.users--
      scheduleTrim()
    }
  }, [id, local])
  if (!id) return undefined
  if (local) return id
  void loaded
  return peek(id)
}

export async function uploadPicture(data: string) {
  const { id } = await api<{ id: string }>('uploadPicture', { data })
  try {
    const blob = toBlob(data)
    remember(entry(id), blob)
    writeDisk(id, blob)
  } catch {
    // Not cached. The picture loads from the server when it is shown.
  }
  return id
}

/**
 * Returns a data URL for an already-cached avatar picture so the desktop
 * notification overlay can display it without making network requests.
 */
export async function cachedPictureDataUrl(id?: string): Promise<string | undefined> {
  if (!id) return undefined
  if (id.startsWith('data:image/')) return id.length <= 240_000 ? id : undefined
  try {
    const blob = await readDisk(id)
    if (!blob || !blob.type.startsWith('image/') || blob.size > 180_000) return undefined
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined)
      reader.onerror = () => resolve(undefined)
      reader.readAsDataURL(blob)
    })
  } catch {
    return undefined
  }
}
