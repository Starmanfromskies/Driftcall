import { useState, useRef, useEffect, useCallback, memo } from 'react'
import { ArrowLeft, LoaderCircle, Search, Send, Star, X } from 'lucide-react'
import './tenor.css'

type Selection = { url: string; file: File; link: string; id: string }
type Props = {
  onSave: (file: File, link: string) => Promise<void>
  onSend: (file: File) => void
  onClose: () => void
  onLocal: () => void
}

const DEFAULT_TAGS = ['Reactions', 'Funny', 'Love', 'Gaming', 'Happy', 'Sad', 'Celebrate', 'Yes', 'No']

function buildTenorFile(bytes: Uint8Array<ArrayBuffer>, rawName: string): File {
  const clean =
    'Tenor-' +
    rawName
      .replace(/[^\w.-]/g, '-')
      .slice(0, 120)
      .replace(/\.gif$/i, '') +
    '.gif'
  return new File([bytes], clean, { type: 'image/gif' })
}

const TenorCard = memo(function TenorCard({
  item,
  saved,
  onPick,
  onQuickSave,
}: {
  item: TenorSearchItem
  saved: boolean
  onPick: (item: TenorSearchItem) => void
  onQuickSave: (item: TenorSearchItem) => Promise<void>
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const el = cardRef.current
    if (!el || visible) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect()
          setVisible(true)
        }
      },
      { rootMargin: '180px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [visible])

  useEffect(() => {
    if (!visible) return
    let active = true
    let objectUrl = ''
    setFailed(false)
    window.drift
      .tenorMedia?.(item.previewUrl)
      .then((res) => {
        if (!active || !res) return
        objectUrl = URL.createObjectURL(new Blob([res.bytes], { type: res.mime || 'image/gif' }))
        setSrc(objectUrl)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [visible, item.previewUrl])

  const ratio =
    item.width > 0 && item.height > 0 ? Math.min(2.2, Math.max(0.65, item.width / item.height)) : 1.35

  return (
    <div ref={cardRef} className="dc-tenor-card" style={{ aspectRatio: String(ratio) }}>
      <button
        type="button"
        className="dc-tenor-tile"
        title={item.title}
        aria-label={item.title}
        onClick={() => onPick(item)}
      >
        {src ? (
          <img src={src} alt={item.title} loading="lazy" onError={() => setFailed(true)} />
        ) : failed ? (
          <span className="dc-tenor-tile-fallback">{item.title}</span>
        ) : (
          <span className="dc-tenor-skeleton" aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        className="dc-tenor-card-star"
        aria-label={saved ? 'Saved to My GIFs' : 'Save to My GIFs'}
        aria-pressed={saved}
        title={saved ? 'Saved to My GIFs' : 'Save to My GIFs'}
        disabled={saving || saved}
        onClick={async (e) => {
          e.stopPropagation()
          setSaving(true)
          try {
            await onQuickSave(item)
          } finally {
            setSaving(false)
          }
        }}
      >
        <Star size={13} fill={saved ? 'currentColor' : 'none'} />
      </button>
    </div>
  )
})

export function Tenor({ onSave, onSend, onLocal }: Props) {
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [revision, setRevision] = useState(0)
  const [items, setItems] = useState<TenorSearchItem[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [page, setPage] = useState(0)
  const [searching, setSearching] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [picking, setPicking] = useState(false)
  const [selection, setSelection] = useState<Selection>()
  const [error, setError] = useState('')
  const [pickError, setPickError] = useState('')
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set())
  const [saving, setSaving] = useState(false)
  const gridRef = useRef<HTMLDivElement>(null)
  const lastPickedRef = useRef<TenorSearchItem | null>(null)
  const reqSeqRef = useRef(0)

  // Debounce live search queries cleanly without opening any external browser surface.
  useEffect(() => {
    const trimmed = query.trim()
    const timer = window.setTimeout(() => setSubmitted(trimmed), trimmed ? 380 : 0)
    return () => clearTimeout(timer)
  }, [query])

  // Dispose hidden Tenor extractor when the picker closes.
  useEffect(() => {
    return () => {
      window.drift.tenorClose?.()
    }
  }, [])

  // Run native search whenever submitted query or retry revision changes.
  useEffect(() => {
    const seq = ++reqSeqRef.current
    let active = true
    setSearching(true)
    setError('')
    setPickError('')
    setSelection(undefined)
    setPage(0)
    gridRef.current?.scrollTo(0, 0)

    const searchFn = window.drift.tenorSearch
    if (!searchFn) {
      setSearching(false)
      setError('Tenor is unavailable right now. Use My GIFs instead.')
      return
    }

    searchFn(submitted, 0)
      .then((res) => {
        if (!active || seq !== reqSeqRef.current || res?.stale) return
        setItems(res.items || [])
        setTags(res.tags || [])
        setHasMore(Boolean(res.hasMore))
        if (!res.items?.length) {
          setError('No GIFs found. Try another search or use My GIFs.')
        }
      })
      .catch((e) => {
        if (!active || seq !== reqSeqRef.current) return
        setItems([])
        setHasMore(false)
        setError(
          e instanceof Error && e.message
            ? e.message
            : 'Tenor could not load. Check your connection, retry or use My GIFs.',
        )
      })
      .finally(() => {
        if (active && seq === reqSeqRef.current) setSearching(false)
      })

    return () => {
      active = false
    }
  }, [submitted, revision])

  useEffect(
    () => () => {
      if (selection) URL.revokeObjectURL(selection.url)
    },
    [selection],
  )

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || searching || !hasMore || !window.drift.tenorSearch) return
    const nextPage = page + 1
    const seq = reqSeqRef.current
    setLoadingMore(true)
    try {
      const res = await window.drift.tenorSearch(submitted, nextPage)
      if (seq !== reqSeqRef.current || res?.stale) return
      setItems(res.items || [])
      if (res.tags?.length) setTags(res.tags)
      setHasMore(Boolean(res.hasMore))
      setPage(nextPage)
    } catch {
      setHasMore(false)
    } finally {
      setLoadingMore(false)
    }
  }, [loadingMore, searching, hasMore, page, submitted])

  const handlePick = useCallback(async (item: TenorSearchItem) => {
    if (!window.drift.tenorSelect) return
    lastPickedRef.current = item
    setPicking(true)
    setPickError('')
    try {
      const res = await window.drift.tenorSelect(item.gifUrl, item.link)
      const file = buildTenorFile(res.bytes, res.name)
      setSelection({ url: URL.createObjectURL(file), file, link: res.link, id: item.id })
    } catch (e) {
      setPickError(
        e instanceof Error && e.message.startsWith('This result')
          ? e.message
          : 'Could not load this GIF. Try again or select another.',
      )
    } finally {
      setPicking(false)
    }
  }, [])

  const handleQuickSave = useCallback(
    async (item: TenorSearchItem) => {
      if (!window.drift.tenorSelect) return
      try {
        const res = await window.drift.tenorSelect(item.gifUrl, item.link)
        const file = buildTenorFile(res.bytes, res.name)
        await onSave(file, res.link)
        setSavedIds((prev) => {
          const next = new Set(prev)
          next.add(item.id)
          return next
        })
      } catch {
        setPickError('Could not save this GIF on this PC.')
      }
    },
    [onSave],
  )

  const back = () => {
    setPickError('')
    setSelection(undefined)
    lastPickedRef.current = null
  }

  const shownTags = tags.length > 0 ? tags : DEFAULT_TAGS
  const inPreview = Boolean(selection) || picking || Boolean(pickError)
  const isSaved = selection ? savedIds.has(selection.id) : false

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
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              const trimmed = query.trim()
              if (trimmed === submitted) setRevision((n) => n + 1)
              else setSubmitted(trimmed)
            }
          }}
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery('')
              setSubmitted('')
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>

      {!inPreview && (
        <div className="dc-tenor-tags" role="group" aria-label="Suggested Tenor categories">
          {shownTags.map((tag) => {
            const active = submitted.toLowerCase() === tag.toLowerCase()
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  const next = active ? '' : tag
                  setQuery(next)
                  setSubmitted(next)
                }}
              >
                {tag}
              </button>
            )
          })}
        </div>
      )}

      <div className={'dc-tenor-surface' + (!inPreview && items.length ? ' is-grid' : '')} ref={gridRef}>
        {picking || searching ? (
          <div className="dc-tenor-status" role="status">
            <LoaderCircle className="dc-spin" size={18} />
            {picking ? 'Preparing GIF…' : 'Searching Tenor…'}
          </div>
        ) : selection ? (
          <div className="dc-tenor-preview">
            <img alt="Selected Tenor GIF" src={selection.url} />
          </div>
        ) : pickError ? (
          <div className="dc-tenor-error" role="alert">
            <span>{pickError}</span>
            <div className="dc-tenor-error-actions">
              {lastPickedRef.current && (
                <button type="button" onClick={() => void handlePick(lastPickedRef.current!)}>
                  Try again
                </button>
              )}
              <button type="button" onClick={back}>
                Back
              </button>
            </div>
          </div>
        ) : error ? (
          <div className="dc-tenor-error" role="alert">
            <span>{error}</span>
            <div className="dc-tenor-error-actions">
              <button type="button" onClick={() => setRevision((n) => n + 1)}>
                Try again
              </button>
              <button type="button" onClick={onLocal}>
                Use My GIFs
              </button>
            </div>
          </div>
        ) : (
          <div className="dc-tenor-grid-wrap">
            <div className="dc-tenor-grid">
              {items.map((item) => (
                <TenorCard
                  key={item.id}
                  item={item}
                  saved={savedIds.has(item.id)}
                  onPick={handlePick}
                  onQuickSave={handleQuickSave}
                />
              ))}
            </div>
            {hasMore && (
              <button
                type="button"
                className="dc-tenor-more"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                {loadingMore ? (
                  <>
                    <LoaderCircle className="dc-spin" size={14} />
                    Loading more…
                  </>
                ) : (
                  'Load more GIFs'
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {selection && pickError && (
        <div role="alert" className="dc-error">
          {pickError}
        </div>
      )}

      <div className="dc-tenor-foot">
        {inPreview ? (
          <button type="button" onClick={back} disabled={saving}>
            <ArrowLeft size={15} />
            Back
          </button>
        ) : (
          <span>Pick a GIF to preview or star it to save to My GIFs.</span>
        )}
        {selection && (
          <>
            <button
              type="button"
              className="dc-tenor-save"
              disabled={saving || isSaved}
              onClick={async () => {
                setSaving(true)
                setPickError('')
                try {
                  await onSave(selection.file, selection.link)
                  setSavedIds((prev) => {
                    const next = new Set(prev)
                    next.add(selection.id)
                    return next
                  })
                } catch {
                  setPickError('Could not save this GIF on this PC.')
                } finally {
                  setSaving(false)
                }
              }}
            >
              <Star size={15} fill={isSaved ? 'currentColor' : 'none'} />
              {isSaved ? 'Saved' : 'Save'}
            </button>
            <button
              type="button"
              className="dc-tenor-send"
              onClick={() => onSend(selection.file)}
              disabled={saving}
            >
              <Send size={14} />
              Send GIF
            </button>
          </>
        )}
      </div>
    </>
  )
}
