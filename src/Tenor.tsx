import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { ArrowLeft, ExternalLink, LoaderCircle, Search, Send, Star, X } from 'lucide-react'
import './tenor.css'

type Selection = { url: string; file: File; link: string }
type Props = {
  onSave: (file: File, link: string) => Promise<void>
  onSend: (file: File) => void
  onClose: () => void
  onLocal: () => void
}

export function Tenor({ onSave, onSend, onClose, onLocal }: Props) {
  const [query, search] = useState('')
  const [revision, retry] = useState(0)
  const [phase, setPhase] = useState<TenorEvent['status'] | 'opening'>('opening')
  const [selection, choose] = useState<Selection>()
  const [error, warn] = useState('')
  const [saved, mark] = useState(false)
  const [saving, save] = useState(false)
  const target = useRef<HTMLDivElement>(null)
  const idRef = useRef('')
  const close = useRef(onClose)
  close.current = onClose

  useLayoutEffect(() => {
    const pane = target.current!
    const id = (idRef.current = crypto.randomUUID())
    const bounds = () => {
      const { x, y, width, height } = pane.getBoundingClientRect()
      return { x, y, width, height }
    }
    let loaded = false
    warn('')
    choose(undefined)
    mark(false)
    setPhase('opening')
    const unsubscribe = window.drift.onTenor((event) => {
      if (event.id !== id) return
      if (event.status === 'close') return close.current()
      if (event.status === 'failed' || event.status === 'error') warn(event.message)
      if (event.status === 'preview') {
        const name =
          'Tenor-' +
          event.name
            .replace(/[^\w.-]/g, '-')
            .slice(0, 120)
            .replace(/\.gif$/i, '') +
          '.gif'
        const file = new File([event.bytes], name, { type: 'image/gif' })
        choose({ url: URL.createObjectURL(file), file, link: event.link })
      }
      setPhase(event.status)
    })
    const position = () => {
      if (loaded) window.drift.tenor({ id, action: 'resize', bounds: bounds() })
    }
    const observer = new ResizeObserver(position)
    observer.observe(pane)
    observer.observe(document.documentElement)
    window.addEventListener('resize', position)
    const timer = window.setTimeout(
      () => {
        loaded = true
        window.drift.tenor({ id, action: 'open', query, bounds: bounds() })
      },
      query.trim() ? 430 : 0,
    )
    return () => {
      unsubscribe()
      clearTimeout(timer)
      observer.disconnect()
      window.removeEventListener('resize', position)
      if (loaded) window.drift.tenor({ id, action: 'hide' })
    }
  }, [query, revision])
  useEffect(
    () => () => {
      if (selection) URL.revokeObjectURL(selection.url)
    },
    [selection],
  )
  const busy = phase === 'loading' || phase === 'opening'
  const back = () => {
    warn('')
    choose(undefined)
    mark(false)
    window.drift.tenor({ id: idRef.current, action: 'back' })
  }
  const selected = phase === 'preview' || phase === 'failed' || phase === 'loading'
  return (
    <>
      <div className="dc-expression-search">
        <Search size={16} />
        <input
          autoFocus
          aria-label="Search Tenor GIFs"
          type="text"
          dir="auto"
          placeholder="Search Tenor GIFs"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (phase === 'error') retry((n) => n + 1)
            }
          }}
        />
        {query && (
          <button type="button" aria-label="Clear search" onClick={() => search('')}>
            <X size={15} />
          </button>
        )}
      </div>
      <div className="dc-tenor-surface" ref={target}>
        {busy && (
          <div role="status">
            <LoaderCircle className="dc-spin" size={18} />
            {phase === 'loading' ? 'Preparing GIF…' : 'Searching Tenor…'}
          </div>
        )}
        {phase === 'preview' && selection && <img alt="Selected Tenor GIF" src={selection.url} />}
        {(phase === 'failed' || phase === 'error') && (
          <div className="dc-tenor-error" role="alert">
            {error}
            <button
              onClick={() => {
                if (phase === 'error') retry((n) => n + 1)
                else window.drift.tenor({ id: idRef.current, action: 'retry' })
              }}
            >
              Try again
            </button>
            {phase === 'error' && <button onClick={onLocal}>Use My GIFs</button>}
          </div>
        )}
      </div>
      {phase === 'preview' && error && (
        <div role="alert" className="dc-error">
          {error}
        </div>
      )}
      <div className="dc-tenor-foot">
        {selected ? (
          <button onClick={back} disabled={saving}>
            <ArrowLeft size={15} />
            Back
          </button>
        ) : (
          <span>Pick a GIF to preview it before sending.</span>
        )}
        {!selected && (
          <button
            className="dc-open-tenor"
            onClick={() =>
              void window.drift.open(
                'https://tenor.com/search/' +
                  encodeURIComponent(query.trim().replace(/\s+/gu, '-') || 'reactions') +
                  '-gifs',
              )
            }
            title="Open search in browser"
          >
            Tenor <ExternalLink size={13} />
          </button>
        )}
        {phase === 'preview' && selection && (
          <>
            <button
              className="dc-tenor-save"
              disabled={saving || saved}
              onClick={async () => {
                const id = idRef.current
                save(true)
                warn('')
                try {
                  await onSave(selection.file, selection.link)
                  if (id === idRef.current) mark(true)
                } catch {
                  if (id === idRef.current) warn('Could not save this GIF on this PC.')
                } finally {
                  save(false)
                }
              }}
            >
              <Star size={15} fill={saved ? 'currentColor' : 'none'} />
              {saved ? 'Saved' : 'Save'}
            </button>
            <button className="dc-tenor-send" onClick={() => onSend(selection.file)} disabled={saving}>
              <Send size={14} />
              Send GIF
            </button>
          </>
        )}
      </div>
    </>
  )
}
