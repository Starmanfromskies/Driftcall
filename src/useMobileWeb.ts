import { useEffect, useMemo, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react'

const MOBILE_QUERY = '(max-width: 760px)'

export function isWebPlatform(): boolean {
  return typeof window !== 'undefined' && window.drift?.platform === 'web'
}

export function checkMobileWebNow(): boolean {
  if (!isWebPlatform()) return false
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(MOBILE_QUERY).matches
  }
  return window.innerWidth <= 760
}

export function useMobileWeb(): boolean {
  const [mobile, setMobile] = useState(checkMobileWebNow)
  useEffect(() => {
    if (!isWebPlatform()) {
      setMobile(false)
      return
    }
    const sync = () => setMobile(checkMobileWebNow())
    sync()
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia(MOBILE_QUERY) : undefined
    mq?.addEventListener?.('change', sync)
    window.addEventListener('resize', sync)
    return () => {
      mq?.removeEventListener?.('change', sync)
      window.removeEventListener('resize', sync)
    }
  }, [])
  return mobile
}

export type LongPressDetail = {
  target: EventTarget | null
  clientX: number
  clientY: number
}

export function useLongPress(
  onLongPress: (detail: LongPressDetail) => void,
  enabled: boolean,
  delayMs = 450,
) {
  const callbackRef = useRef(onLongPress)
  callbackRef.current = onLongPress
  const timerRef = useRef<number>(0)
  const startRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    return () => {
      window.clearTimeout(timerRef.current)
    }
  }, [])

  return useMemo(() => {
    if (!enabled) return {}
    const cancel = () => {
      window.clearTimeout(timerRef.current)
      timerRef.current = 0
      startRef.current = null
    }
    return {
      onTouchStart: (e: ReactTouchEvent) => {
        if (e.touches.length !== 1) return cancel()
        const touch = e.touches[0]
        const target = e.target
        const { clientX, clientY } = touch
        startRef.current = { x: clientX, y: clientY }
        window.clearTimeout(timerRef.current)
        timerRef.current = window.setTimeout(() => {
          timerRef.current = 0
          startRef.current = null
          callbackRef.current({ target, clientX, clientY })
        }, delayMs)
      },
      onTouchMove: (e: ReactTouchEvent) => {
        if (!startRef.current || e.touches.length !== 1) return cancel()
        const touch = e.touches[0]
        if (
          Math.abs(touch.clientX - startRef.current.x) > 10 ||
          Math.abs(touch.clientY - startRef.current.y) > 10
        ) {
          cancel()
        }
      },
      onTouchEnd: cancel,
      onTouchCancel: cancel,
    }
  }, [enabled, delayMs])
}
