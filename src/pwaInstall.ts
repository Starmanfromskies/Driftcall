// Pure PWA install & platform detection helpers for Lucid Web.
// Keep this module free of React or extensionless runtime imports so Node tests can import it directly.

export type PwaMode = 'installed' | 'prompt' | 'ios-safari' | 'ios-browser' | 'browser'

export type PwaEnv = {
  userAgent: string
  maxTouchPoints?: number
  standalone?: boolean
  hasInstallPrompt?: boolean
}

export type PwaState = {
  isIos: boolean
  isIosSafari: boolean
  isIosOtherBrowser: boolean
  isAndroid: boolean
  isMobile: boolean
  isStandalone: boolean
  hasInstallPrompt: boolean
  mode: PwaMode
}

export type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>
}

type PwaWindow = Window & {
  __lucidInstallPrompt?: BeforeInstallPromptEvent | null
}

type IosNavigator = Navigator & {
  standalone?: boolean
}

export const BANNER_DISMISSED_KEY = 'lucid.pwa.banner.dismissed'

const OTHER_IOS_BROWSERS = /\b(CriOS|FxiOS|EdgiOS|OPiOS)\b/i

export function detectPwaState(env: PwaEnv): PwaState {
  const ua = env.userAgent || ''
  const maxTouchPoints = Number(env.maxTouchPoints ?? 0)
  const isIos = /iPhone|iPod|iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)
  const isIosSafari = isIos && /Safari/i.test(ua) && !OTHER_IOS_BROWSERS.test(ua)
  const isIosOtherBrowser = isIos && !isIosSafari
  const isAndroid = /Android/i.test(ua)
  const isMobile = isIos || isAndroid || /Mobile/i.test(ua)
  const isStandalone = Boolean(env.standalone)
  const hasInstallPrompt = Boolean(env.hasInstallPrompt)

  const mode: PwaMode = isStandalone
    ? 'installed'
    : hasInstallPrompt
      ? 'prompt'
      : isIosSafari
        ? 'ios-safari'
        : isIosOtherBrowser
          ? 'ios-browser'
          : 'browser'

  return {
    isIos,
    isIosSafari,
    isIosOtherBrowser,
    isAndroid,
    isMobile,
    isStandalone,
    hasInstallPrompt,
    mode,
  }
}

const listeners = new Set<() => void>()
let listenersWired = false
let installedInSession = false
let deferredPrompt: BeforeInstallPromptEvent | null = null

function emitChange() {
  for (const listener of listeners) listener()
}

function currentInstallPrompt(): BeforeInstallPromptEvent | null {
  if (typeof window === 'undefined') return null
  const winPrompt = (window as PwaWindow).__lucidInstallPrompt ?? null
  if (winPrompt && !deferredPrompt) deferredPrompt = winPrompt
  return deferredPrompt ?? winPrompt
}

function clearInstallPrompt() {
  deferredPrompt = null
  if (typeof window !== 'undefined') {
    ;(window as PwaWindow).__lucidInstallPrompt = null
  }
}

function ensureWindowListeners() {
  if (listenersWired || typeof window === 'undefined') return
  listenersWired = true

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    const promptEvent = event as BeforeInstallPromptEvent
    deferredPrompt = promptEvent
    ;(window as PwaWindow).__lucidInstallPrompt = promptEvent
    emitChange()
  })

  window.addEventListener('lucid-install-ready', () => {
    deferredPrompt = (window as PwaWindow).__lucidInstallPrompt ?? null
    emitChange()
  })

  window.addEventListener('appinstalled', () => {
    installedInSession = true
    clearInstallPrompt()
    emitChange()
  })

  try {
    const mediaQuery = window.matchMedia?.('(display-mode: standalone)')
    if (mediaQuery?.addEventListener) mediaQuery.addEventListener('change', emitChange)
    else if (mediaQuery?.addListener) mediaQuery.addListener(emitChange)
  } catch {}
}

if (typeof window !== 'undefined') {
  ensureWindowListeners()
}

export function getBrowserPwaState(): PwaState {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return detectPwaState({ userAgent: '' })
  }
  ensureWindowListeners()
  let standalone = installedInSession || (navigator as IosNavigator).standalone === true
  if (!standalone) {
    try {
      standalone = Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
    } catch {}
  }
  return detectPwaState({
    userAgent: navigator.userAgent || '',
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone,
    hasInstallPrompt: Boolean(currentInstallPrompt()),
  })
}

export async function triggerNativeInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const promptEvent = currentInstallPrompt()
  if (!promptEvent || typeof promptEvent.prompt !== 'function') return 'unavailable'
  try {
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    clearInstallPrompt()
    if (choice?.outcome === 'accepted') {
      installedInSession = true
      emitChange()
      return 'accepted'
    }
    emitChange()
    return 'dismissed'
  } catch {
    clearInstallPrompt()
    emitChange()
    return 'dismissed'
  }
}

export function isInstallBannerDismissed(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const value = window.localStorage.getItem(BANNER_DISMISSED_KEY)
    return value === '1' || value === 'true'
  } catch {
    return false
  }
}

export function dismissInstallBanner(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(BANNER_DISMISSED_KEY, '1')
  } catch {}
}

export function subscribeInstallPrompt(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  ensureWindowListeners()
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
