export type PatchChangeKind = 'new' | 'improved' | 'fixed'

export type PatchChange = {
  kind: PatchChangeKind
  text: string
}

export type PatchNote = {
  version: string
  date: string
  title: string
  changes: readonly PatchChange[]
}

export const PATCH_NOTES: readonly PatchNote[] = [
  {
    version: '1.0.31',
    date: '2026-12-18',
    title: 'Smart Voice Upload & In-App Patch Notes',
    changes: [
      {
        kind: 'new',
        text: 'Smart voice upload (enabled by default in Voice & video) monitors uplink packet loss, jitter, latency and bandwidth in real time and automatically lowers microphone bitrate down to 12 kbps when your connection weakens.',
      },
      {
        kind: 'new',
        text: 'Added delay-gradient bufferbloat detection, adaptive Opus packet framing (ptime), DTX + RED/FEC protection, anti-flap recovery damping, and voice-first QoS that yields competing camera and screen-share bandwidth during congestion.',
      },
      {
        kind: 'new',
        text: 'Added a live Smart Voice Upload indicator in voice rooms and real-time connection diagnostics in Voice & video settings.',
      },
      {
        kind: 'new',
        text: 'Added an in-app Patch notes section in Settings → About covering the latest Lucid updates.',
      },
    ],
  },
  {
    version: '1.0.30',
    date: '2026-12-15',
    title: 'CPU, GPU & RAM Optimizations',
    changes: [
      {
        kind: 'improved',
        text: 'Paused offscreen and inactive animations for role badges, chat cosmetics and the Status Line, and replaced per-frame SVG blur filters with pre-softened gradients to cut GPU usage.',
      },
      {
        kind: 'improved',
        text: 'Cached RNNoise and GTCRN WebAssembly binaries in memory and trimmed redundant background polling for game detection and network stats.',
      },
      {
        kind: 'improved',
        text: 'Automatically cleared cached screen-capture thumbnails on hide, navigation or idle timeout to reduce RAM usage.',
      },
    ],
  },
  {
    version: '1.0.29',
    date: '2026-12-15',
    title: 'Joinable Streams, Pop-Out Window & Sound Mixer',
    changes: [
      {
        kind: 'new',
        text: 'Joinable screen shares with opt-in stream watching, per-stream audio mute and independent stream volume sliders.',
      },
      {
        kind: 'new',
        text: 'Pop-out stream window so you can watch a live stream in its own resizable window.',
      },
      {
        kind: 'new',
        text: 'App & feature sound mixer in Voice & video with independent volume and mute controls for Master, Entrance sounds, Soundboard clips, Call cues and Notifications.',
      },
      {
        kind: 'new',
        text: 'Right-click context menus across chat messages, the message composer and channels.',
      },
      {
        kind: 'improved',
        text: 'Signed Linux in-app updater verification and release publishing workflow.',
      },
    ],
  },
  {
    version: '1.0.28',
    date: '2026-12-15',
    title: 'Animated Role Badges & Feature Controls',
    changes: [
      {
        kind: 'new',
        text: '20 animated role badge styles across Founder, Co-Founder, VIP, Pro, Plus and Beta-Tester roles with reduced-motion support.',
      },
      {
        kind: 'new',
        text: 'Centralized role permissions and live feature availability states across desktop and server.',
      },
    ],
  },
  {
    version: '1.0.27',
    date: '2026-12-15',
    title: 'Lucid Dock Layout, Status Line & Size Scales',
    changes: [
      {
        kind: 'new',
        text: 'Redesigned Lucid dock layout with server tabs, a floating rooms panel, side-by-side chat and voice stage, and a bottom status dock.',
      },
      {
        kind: 'new',
        text: 'Added the neon Lucid Status Line around the dock for idle, joining, connected, interrupted and error voice states.',
      },
      {
        kind: 'new',
        text: 'Added 1–10 chat text and interface size scales with live preview in Appearance and bundled Rubik for crisp Persian text.',
      },
    ],
  },
  {
    version: '1.0.26',
    date: '2026-12-15',
    title: '87 Studio Opus Sound Samples',
    changes: [
      {
        kind: 'improved',
        text: 'Replaced synthetic tones with 87 curated real studio Opus samples across 10 genres for the soundboard and entrance sounds.',
      },
    ],
  },
  {
    version: '1.0.25',
    date: '2026-12-15',
    title: 'Mic Threshold Equalizer, Entrance Sounds & Open Beta',
    changes: [
      {
        kind: 'new',
        text: 'Added an adjustable microphone threshold noise gate with a live multi-band equalizer in Voice & video settings.',
      },
      {
        kind: 'new',
        text: 'Added global and per-server entrance sounds and opened Beta registration without invite codes.',
      },
      {
        kind: 'improved',
        text: 'Reduced renderer CPU usage during active chats and voice sessions.',
      },
    ],
  },
  {
    version: '1.0.24',
    date: '2026-12-15',
    title: 'Background Voice & Network Stability on Windows',
    changes: [
      {
        kind: 'fixed',
        text: 'Kept voice calls, WebRTC keepalives and chat sockets alive when Lucid is minimized, in the tray or behind fullscreen games on Windows 11.',
      },
      {
        kind: 'improved',
        text: 'Added an OS power-save blocker during active calls while keeping hidden window animations paused.',
      },
    ],
  },
  {
    version: '1.0.23',
    date: '2026-12-15',
    title: 'Echo Cancellation Fix & Reliability Hardening',
    changes: [
      {
        kind: 'fixed',
        text: 'Enabled ChromeWideEchoCancellation and automatic microphone re-acquisition when echo cancellation drops across device switches.',
      },
      {
        kind: 'improved',
        text: 'Hardened client, server, DeepFilterNet worker and updater error recovery.',
      },
    ],
  },
  {
    version: '1.0.22',
    date: '2026-12-14',
    title: 'Seamless Relay Failover & Signed Linux Updates',
    changes: [
      {
        kind: 'improved',
        text: 'Preserved live chat and LiveKit sessions across relay route changes with immediate dial failover.',
      },
      {
        kind: 'new',
        text: 'Added signed in-app updates for Linux x64 AppImage and Debian packages.',
      },
    ],
  },
]
