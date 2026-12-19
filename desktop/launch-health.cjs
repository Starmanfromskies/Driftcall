const fs = require('node:fs')
const path = require('node:path')

const SLOW_THRESHOLD_MS = 10_000
const STALL_TIMEOUT_MS = 20_000
const FORCE_REVEAL_EXTRA_MS = 12_000
const MAX_PENDING_INCIDENTS = 10

const VALID_STAGES = new Set(['boot', 'routing', 'init', 'state', 'messages', 'update', 'expanding', 'ready'])

function safeStage(stage) {
  return typeof stage === 'string' && VALID_STAGES.has(stage) ? stage : 'boot'
}

function cleanText(value, max = 220) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').trim()
  return trimmed ? trimmed.slice(0, max) : undefined
}

/**
 * Pure decision function for automatic recovery when startup stalls past 20s.
 * Chooses the least-disruptive action appropriate to the stuck startup stage:
 * - Never clears the saved session token automatically unless the user asks or
 *   multiple consecutive launches failed in auth/state with an existing session.
 */
function planRecovery({
  stage = 'boot',
  attempt = 1,
  consecutiveFailures = 0,
  routeReachable = true,
  hasSession = false,
} = {}) {
  const s = safeStage(stage)
  if (s === 'update') {
    return {
      action: 'cancel-update',
      label: 'Update check stalled — continuing into Lucid…',
      suggestResetSession: false,
      suggestClearCache: false,
    }
  }
  if ((s === 'routing' || s === 'state' || s === 'messages') && !routeReachable) {
    return {
      action: attempt <= 1 ? 'retry-route' : 'reveal-main',
      label:
        attempt <= 1
          ? 'Connection taking too long — switching route and retrying…'
          : 'Opening Lucid so you can retry or change route…',
      suggestResetSession: hasSession && consecutiveFailures >= 2,
      suggestClearCache: true,
    }
  }
  if (s === 'boot' || s === 'init' || s === 'expanding') {
    return {
      action: attempt <= 1 ? 'clear-cache-reload' : 'reveal-main',
      label:
        attempt <= 1
          ? 'Startup took too long — clearing app cache and reloading…'
          : 'Opening Lucid directly…',
      suggestResetSession: hasSession && consecutiveFailures >= 2,
      suggestClearCache: true,
    }
  }
  // Stuck in 'state' or 'messages' while route is reachable:
  // First retry the state/messages fetch + route; if repeated, clear cache or reveal main window.
  if (attempt <= 1) {
    return {
      action: consecutiveFailures >= 1 ? 'clear-cache-reload' : 'retry-route',
      label:
        consecutiveFailures >= 1
          ? 'Loading stalled — refreshing cache and reconnecting…'
          : 'Still loading workspace — retrying connection…',
      suggestResetSession: hasSession && consecutiveFailures >= 1,
      suggestClearCache: true,
    }
  }
  return {
    action: 'reveal-main',
    label: 'Opening Lucid directly…',
    suggestResetSession: hasSession,
    suggestClearCache: true,
  }
}

function createLaunchHealth(folder, { now = () => Date.now() } = {}) {
  const filePath = path.join(folder, 'launch-health.json')
  let state = {
    status: 'idle',
    stage: 'boot',
    startedAt: 0,
    finishedAt: 0,
    version: '',
    platform: process.platform,
    consecutiveFailures: 0,
    pendingIncidents: [],
  }

  function load() {
    try {
      const raw = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        state = {
          status: typeof parsed.status === 'string' ? parsed.status : 'idle',
          stage: safeStage(parsed.stage),
          startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : 0,
          finishedAt: typeof parsed.finishedAt === 'number' ? parsed.finishedAt : 0,
          version: typeof parsed.version === 'string' ? parsed.version : '',
          platform: typeof parsed.platform === 'string' ? parsed.platform : process.platform,
          consecutiveFailures:
            typeof parsed.consecutiveFailures === 'number' && parsed.consecutiveFailures >= 0
              ? Math.min(20, Math.floor(parsed.consecutiveFailures))
              : 0,
          pendingIncidents: Array.isArray(parsed.pendingIncidents)
            ? parsed.pendingIncidents.slice(-MAX_PENDING_INCIDENTS)
            : [],
        }
      }
    } catch {}
    return state
  }

  function save() {
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true })
      const tmp = filePath + '.tmp'
      fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 })
      fs.renameSync(tmp, filePath)
    } catch {
      try {
        fs.writeFileSync(filePath, JSON.stringify(state), { mode: 0o600 })
      } catch {}
    }
  }

  function pushIncident(incident) {
    if (!incident || typeof incident.kind !== 'string') return null
    const entry = {
      kind: cleanText(incident.kind, 48) || 'unknown',
      stage: incident.stage ? safeStage(incident.stage) : state.stage,
      elapsedMs:
        typeof incident.elapsedMs === 'number' && Number.isFinite(incident.elapsedMs)
          ? Math.max(0, Math.round(incident.elapsedMs))
          : state.startedAt
            ? Math.max(0, now() - state.startedAt)
            : undefined,
      reason: cleanText(incident.reason, 120),
      action: cleanText(incident.action, 64),
      message: cleanText(incident.message, 240),
      routeReachable: typeof incident.routeReachable === 'boolean' ? incident.routeReachable : undefined,
      consecutiveFailures:
        typeof incident.consecutiveFailures === 'number'
          ? incident.consecutiveFailures
          : state.consecutiveFailures,
      version: cleanText(incident.version, 32) || state.version || undefined,
      at: typeof incident.at === 'number' && Number.isFinite(incident.at) ? incident.at : now(),
    }
    state.pendingIncidents = [...state.pendingIncidents, entry].slice(-MAX_PENDING_INCIDENTS)
    save()
    return entry
  }

  function beginLaunch({ version = '', platform = process.platform } = {}) {
    const prev = load()
    const ts = now()
    let consecutiveFailures = prev.consecutiveFailures || 0
    if (prev.status === 'launching' && prev.startedAt > 0) {
      const prevElapsed = Math.max(0, ts - prev.startedAt)
      consecutiveFailures = Math.min(20, consecutiveFailures + 1)
      // Only record unclean exit if we didn't already record launch_abandoned for that same start.
      const alreadyLogged = prev.pendingIncidents.some(
        (i) => (i.kind === 'launch_abandoned' || i.kind === 'launch_unclean_exit') && i.at >= prev.startedAt,
      )
      if (!alreadyLogged) {
        prev.pendingIncidents.push({
          kind: 'launch_unclean_exit',
          stage: safeStage(prev.stage),
          elapsedMs: prevElapsed,
          reason: 'Previous launch did not complete before exit',
          consecutiveFailures,
          version: prev.version || version,
          at: ts,
        })
      }
    }
    state = {
      status: 'launching',
      stage: 'boot',
      startedAt: ts,
      finishedAt: 0,
      version,
      platform,
      consecutiveFailures,
      pendingIncidents: prev.pendingIncidents.slice(-MAX_PENDING_INCIDENTS),
    }
    save()
    return {
      consecutiveFailures: state.consecutiveFailures,
      hadPreviousFailure: prev.status === 'launching',
      pendingCount: state.pendingIncidents.length,
    }
  }

  function setStage(stage) {
    const next = safeStage(stage)
    if (state.stage === next) return
    state.stage = next
    save()
  }

  function markReady() {
    state.status = 'ready'
    state.stage = 'ready'
    state.finishedAt = now()
    state.consecutiveFailures = 0
    save()
  }

  function markAbandoned(reason = 'Launcher closed before startup finished') {
    const elapsedMs = state.startedAt ? Math.max(0, now() - state.startedAt) : 0
    state.consecutiveFailures = Math.min(20, (state.consecutiveFailures || 0) + 1)
    state.status = 'abandoned'
    return pushIncident({
      kind: 'launch_abandoned',
      stage: state.stage,
      elapsedMs,
      reason,
      consecutiveFailures: state.consecutiveFailures,
    })
  }

  function recordIncident(incident) {
    return pushIncident(incident)
  }

  function consumeIncidents() {
    const list = state.pendingIncidents.slice()
    if (list.length > 0) {
      state.pendingIncidents = []
      save()
    }
    return list
  }

  function peekState() {
    return {
      ...state,
      elapsedMs: state.startedAt ? Math.max(0, now() - state.startedAt) : 0,
      pendingIncidents: state.pendingIncidents.slice(),
    }
  }

  return {
    filePath,
    beginLaunch,
    setStage,
    markReady,
    markAbandoned,
    recordIncident,
    consumeIncidents,
    peekState,
  }
}

module.exports = {
  SLOW_THRESHOLD_MS,
  STALL_TIMEOUT_MS,
  FORCE_REVEAL_EXTRA_MS,
  planRecovery,
  createLaunchHealth,
}
