type TenorBounds = { x: number; y: number; width: number; height: number }
type TenorEvent = { id: string } & (
  | { status: 'ready' | 'loading' | 'close' }
  | { status: 'preview'; bytes: Uint8Array<ArrayBuffer>; name: string; link: string }
  | { status: 'failed' | 'error'; message: string }
)
type LucidRoute = { via?: string; ms?: number; reachable: boolean }
type VoiceRelay = { host: string; port: number; username: string; credential: string }
type AppSettings = { closeToTray: boolean; openAtLogin: boolean; startHidden: boolean }
type GpuInfo = {
  vendor: string
  model?: string
  driver?: string
  videoEncode?: string
  videoDecode?: string
  compositor?: string
  deviceCount?: number
}
type DesktopNotificationPayload = {
  id: string
  kind: 'call' | 'invite' | 'mention' | 'message' | 'friend'
  title: string
  subtitle?: string
  body?: string
  badge?: string
  avatarText?: string
  avatarColor?: string
  avatarImage?: string
  userId?: number
  channelId?: number
  serverId?: number
  messageId?: number
  persistent?: boolean
  durationMs?: number
  acceptLabel?: string
  declineLabel?: string
  forceDesktop?: boolean
  createdAt?: number
}
type DesktopNotificationAction = {
  id: string
  kind: 'call' | 'invite' | 'mention' | 'message' | 'friend'
  action: 'open' | 'answer' | 'decline' | 'join' | 'accept' | 'dismiss'
  channelId?: number
  serverId?: number
  userId?: number
  messageId?: number
}
type LaunchUpdateStatus = {
  stage: 'idle' | 'checking' | 'downloading' | 'resetting' | 'installing' | 'error'
  version?: string
  percent?: number
  message?: string
}
type LaunchHealthStatus = {
  state: 'ok' | 'slow' | 'recovering'
  stage?: string
  elapsedMs?: number
  message?: string
  action?: string
  suggestResetSession?: boolean
  suggestClearCache?: boolean
}
type LaunchRecoveryAction = 'retry' | 'clear-cache' | 'reset-session' | 'open'
type StartupIncident = {
  id?: string
  kind: string
  stage?: string
  elapsedMs?: number
  reason?: string
  action?: string
  message?: string
  routeReachable?: boolean
  consecutiveFailures?: number
  version?: string
  at?: number
}
type StreamOverlaySyncPayload = {
  items: unknown[]
  now?: number
}
interface ImportMetaEnv {
  // package.json version, defined in vite.config.mjs.
  readonly LUCID_VERSION: string
}
interface Window {
  drift: {
    platform?: string
    signalReady?(): void
    launchStage?(stage: string): void
    waitForScreen?(): Promise<void>
    expand?(): Promise<void>
    recover?(action: LaunchRecoveryAction): Promise<void>
    onUpdateStatus?(cb: (status: LaunchUpdateStatus) => void): () => void
    onHealthStatus?(cb: (status: LaunchHealthStatus) => void): () => void
    startupIncidents?(): Promise<StartupIncident[]>
    reportIncident?(incident: StartupIncident): void
    onIncident?(cb: (incident: StartupIncident) => void): () => void
    onLaunchRetry?(cb: () => void): () => void
    recoverLaunch?(action: Exclude<LaunchRecoveryAction, 'open'>): Promise<void>
    zoom?(factor: number): void
    tenor(
      command: { id: string } & (
        | { action: 'open'; query: string; bounds: TenorBounds }
        | { action: 'resize'; bounds: TenorBounds }
        | { action: 'hide' | 'retry' | 'back' }
      ),
    ): void
    onTenor(cb: (event: TenorEvent) => void): () => void
    sources(): Promise<{ id: string; name: string; thumbnail: string; displayId?: string }[]>
    select(id: string, audio: boolean): Promise<void>
    save(name: string, base64: string): Promise<boolean>
    download(id: number, name: string, token: string): Promise<void>
    transferProgress(cb: (id: number, percent: number) => void): () => void
    open(url: string): Promise<void>
    mediaUrl?(host: string): Promise<string>
    route?(retry?: boolean): Promise<LucidRoute>
    onRoute?(cb: (value: LucidRoute) => void): () => void
    probeNodes?(): Promise<Record<string, number>>
    init(): Promise<{ version: string; token: string; invite: string }>
    gpuInfo?(): Promise<GpuInfo | null>
    session(token: string): Promise<void>
    copy(text: string): Promise<void>
    paste?(): Promise<string>
    check(): Promise<{ version: string; size: number } | null>
    icon(
      png: string,
      icons: { frames: string[]; muted: string; idle: string; menu: Record<string, string> },
    ): Promise<void>
    upgrade(): Promise<void>
    progress(cb: (percent: number) => void): () => void
    chrome(action: string): void
    chooseGame(): Promise<string | null>
    trackGames(custom: Record<string, string> | null): void
    onGame(cb: (name: string | null) => void): () => void
    trayState(state: {
      online?: boolean
      connected?: boolean
      manualMute?: boolean
      serverName?: string
      signedIn: boolean
      inCall: boolean
      speaking: boolean
      muted: boolean
      deafened: boolean
      sharing: boolean
      channelName: string
    }): void
    onTrayAction(
      cb: (action: 'mute' | 'deafen' | 'leave' | 'stop-share' | 'show-call' | 'settings') => void,
    ): () => void
    notify(payload: string | DesktopNotificationPayload, body?: string): void
    dismissNotification?(id?: string): void
    onNotificationAction?(cb: (event: DesktopNotificationAction) => void): () => void
    appSettings(): Promise<AppSettings>
    setAppSettings(changes: Partial<AppSettings>): Promise<AppSettings>
    streamOverlay?: {
      start(opts: { displayId?: string; enabled: boolean }): void
      sync(payload: StreamOverlaySyncPayload): void
      stop(): void
    }
  }
}
