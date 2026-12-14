import { useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { api } from './api'

export type Message = {
  id: number
  userId: number
  text: string
  createdAt: number
  editedAt: number | null
  replyTo: number | null
  pinned: boolean
  file: { name: string; size: number } | null
  reactions: { emoji: string; userIds: number[] }[]
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.'

export function useMessageHistory(channelId: number, search: string, pinned: boolean, sent: number) {
  const [items, setItems] = useState<Message[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [unread, setUnread] = useState(false)
  const [away, setAway] = useState(false)
  const feed = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const previousHeight = useRef<number | null>(null)
  const last = useRef(0)
  const request = useRef<(id?: number, older?: boolean, sent?: boolean) => void>(() => {})
  const filtered = !!search || pinned
  const markBottom = useCallback(() => {
    stick.current = true
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight
    setUnread(false)
    setAway(false)
  }, [])

  useEffect(() => {
    // Serialize pagination and live updates. Coalesce overlapping invalidations and
    // fetch far enough back to include changes to an earlier page. New messages in the
    // unfiltered view only fetch what follows the newest loaded one.
    let dead = false
    let busy = false
    let older = false
    let newer = false
    let pending = Infinity
    let current: Message[] = []
    const page = async (before?: number, after?: number) =>
      (
        await api<{ messages: Message[] }>('messages', {
          channelId,
          search: search || undefined,
          pinned,
          before,
          after,
        })
      ).messages
    async function run() {
      if (busy || dead) return
      busy = true
      try {
        while (!dead && (older || newer || pending < Infinity)) {
          const appendHistory = older && current.length > 0
          const newest = current.at(-1)?.id
          if (newer && !appendHistory && pending === Infinity && newest !== undefined) {
            newer = false
            const added = await page(undefined, newest)
            if (dead) return
            // A full page may leave a gap. Reload from the newest loaded message instead.
            if (added.length < 100) {
              if (added.length) {
                current = current.concat(added.filter((m) => m.id > newest))
                setItems(current)
              }
              setError('')
              continue
            }
            pending = Math.min(pending, newest)
          }
          const changed = pending
          older = false
          if (!appendHistory) {
            pending = Infinity
            newer = false
          }
          if (appendHistory) setLoading(true)
          const pageItems = await page(appendHistory ? current[0].id : undefined)
          if (dead) return
          let hasOlder = pageItems.length === 100
          if (appendHistory) {
            previousHeight.current = feed.current?.scrollHeight ?? null
            current = [...pageItems, ...current]
            setMore(hasOlder)
          } else {
            // Preserve a contiguous history even if >100 messages arrived offline.
            const target = Math.max(
              current[0]?.id ?? Infinity,
              Math.min(changed, current.at(-1)?.id ?? Infinity),
            )
            while (hasOlder && pageItems[0].id > target) {
              const earlier = await page(pageItems[0].id)
              if (dead) return
              hasOlder = earlier.length === 100
              pageItems.unshift(...earlier)
            }
            const keep = hasOlder ? current.filter((m) => m.id < pageItems[0].id) : []
            if (!keep.length) setMore(hasOlder)
            current = keep.concat(pageItems)
          }
          setError('')
          setItems(current)
          setLoading(false)
        }
      } catch (e) {
        if (!dead) {
          setError(errorText(e))
          setLoading(false)
        }
      } finally {
        busy = false
      }
    }
    // Search results and pins may change with any message, so they always reload.
    request.current = (id = 0, loadMore = false, sent = false) => {
      if (loadMore) older = true
      else if (sent && !filtered) newer = true
      else pending = Math.min(pending, id)
      void run()
    }
    const event = (ev: Event) => {
      const msg = (ev as CustomEvent).detail
      if (msg.type === 'ready') request.current()
      if (msg.type === 'messages' && msg.channelId === channelId)
        request.current(msg.messageId, false, msg.action === 'send')
    }
    window.addEventListener('drift-event', event)
    request.current()
    return () => {
      dead = true
      window.removeEventListener('drift-event', event)
    }
  }, [channelId, search, pinned])
  const previousSent = useRef(sent)
  useEffect(() => {
    if (sent !== previousSent.current) {
      previousSent.current = sent
      markBottom()
      request.current(sent, false, true)
    }
  }, [sent, markBottom])
  useLayoutEffect(() => {
    const node = feed.current!
    const newest = items.at(-1)?.id ?? 0
    if (previousHeight.current !== null) {
      node.scrollTop += node.scrollHeight - previousHeight.current
      previousHeight.current = null
      stick.current = node.scrollHeight - node.clientHeight - node.scrollTop < 50
      setAway(!stick.current)
    } else if (stick.current) markBottom()
    else if (newest > last.current) setUnread(true)
    last.current = newest
  }, [items, markBottom])
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (stick.current) markBottom()
    })
    observer.observe(feed.current!)
    return () => observer.disconnect()
  }, [markBottom])

  return {
    items,
    more,
    loading,
    error,
    unread,
    away,
    feed,
    stick,
    request,
    filtered,
    markBottom,
    setUnread,
    setAway,
  }
}
