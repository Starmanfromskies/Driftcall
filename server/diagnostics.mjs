// Server-side storage and automated inspection for Lucid client diagnostic reports.
// Reports contain only technical call, voice-upload, screen-share and transport metrics
// (never message text, credentials or window titles).

const MAX_PAYLOAD_BYTES = 96 * 1024
const MAX_STORED_REPORTS = 500
const RETENTION_MS = 14 * 86400 * 1000
const RATE_WINDOW_MS = 60 * 60 * 1000
const MAX_REPORTS_PER_HOUR = 12
const BURST_WINDOW_MS = 60 * 1000
const MAX_REPORTS_PER_MIN = 3
const VALID_SEVERITIES = new Set(['healthy', 'warning', 'critical'])
const VALID_CATEGORIES = new Set(['app', 'network', 'hardware'])
const VALID_ATTRIBUTIONS = new Set(['healthy', 'app', 'network', 'hardware', 'mixed'])
const VALID_TRIGGERS = new Set([
  'manual',
  'auto-call-end',
  'auto-stream-issue',
  'auto-audio-issue',
  'auto-error',
])

function cleanString(value, max = 160, fallback = '') {
  if (typeof value !== 'string') return fallback
  const trimmed = value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').trim()
  return trimmed ? trimmed.slice(0, max) : fallback
}

function defaultCategoryForCode(code) {
  if (
    code.startsWith('transport.') ||
    code.startsWith('viewer.') ||
    code === 'stream.bwe_bottleneck' ||
    code === 'stream.pli_storm' ||
    code === 'stream.sfu_paused'
  )
    return 'network'
  if (code === 'stream.gpu_encode_disabled' || code === 'app.gpu_process_crash') return 'hardware'
  return 'app'
}

function sanitizeFindings(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const item of raw.slice(0, 16)) {
    if (!item || typeof item !== 'object') continue
    const code = cleanString(item.code, 64)
    const title = cleanString(item.title, 120)
    if (!code || !title) continue
    out.push({
      code,
      severity: VALID_SEVERITIES.has(item.severity) ? item.severity : 'warning',
      category: VALID_CATEGORIES.has(item.category) ? item.category : defaultCategoryForCode(code),
      title,
      detail: cleanString(item.detail, 320),
    })
  }
  return out
}

export function createDiagnostics({ db, all, get, run, requireValue: check, id }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS diagnostics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      createdAt INTEGER NOT NULL,
      version TEXT NOT NULL,
      platform TEXT NOT NULL,
      trigger TEXT NOT NULL,
      severity TEXT NOT NULL,
      summary TEXT NOT NULL,
      findings TEXT NOT NULL,
      payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS diagnostics_created ON diagnostics(createdAt DESC);
    CREATE INDEX IF NOT EXISTS diagnostics_user ON diagnostics(userId, createdAt DESC);
  `)

  const rateHistory = new Map()

  function enforceRateLimit(userId, now) {
    let entries = rateHistory.get(userId) || []
    entries = entries.filter((ts) => now - ts < RATE_WINDOW_MS)
    const recentMinute = entries.filter((ts) => now - ts < BURST_WINDOW_MS).length
    check(
      recentMinute < MAX_REPORTS_PER_MIN,
      'Please wait a moment before sending another diagnostic report.',
      429,
    )
    check(
      entries.length < MAX_REPORTS_PER_HOUR,
      'Hourly diagnostic report limit reached. Try again later.',
      429,
    )
    entries.push(now)
    rateHistory.set(userId, entries)
    if (rateHistory.size > 2000) {
      for (const [uid, list] of rateHistory) {
        if (!list.length || now - list[list.length - 1] >= RATE_WINDOW_MS) rateHistory.delete(uid)
      }
    }
  }

  function prune(now) {
    run('DELETE FROM diagnostics WHERE createdAt < ?', now - RETENTION_MS)
    const count = get('SELECT count(*) AS n FROM diagnostics')?.n ?? 0
    if (count > MAX_STORED_REPORTS) {
      run(
        'DELETE FROM diagnostics WHERE id IN (SELECT id FROM diagnostics ORDER BY id ASC LIMIT ?)',
        count - MAX_STORED_REPORTS,
      )
    }
  }

  function submit(userId, body) {
    check(body && typeof body === 'object' && !Array.isArray(body), 'Invalid diagnostic report.')
    const now = Date.now()
    enforceRateLimit(userId, now)

    const version = cleanString(body.version, 32, 'unknown')
    const platform = cleanString(body.platform, 32, 'unknown')
    const trigger = VALID_TRIGGERS.has(body.trigger) ? body.trigger : 'manual'
    const findings = sanitizeFindings(body.findings)
    const inferredSeverity = findings.some((f) => f.severity === 'critical')
      ? 'critical'
      : findings.some((f) => f.severity === 'warning')
        ? 'warning'
        : 'healthy'
    const severity = VALID_SEVERITIES.has(body.severity) ? body.severity : inferredSeverity
    const presentCats = [...new Set(findings.map((f) => f.category))]
    const inferredAttribution =
      presentCats.length === 0 ? 'healthy' : presentCats.length === 1 ? presentCats[0] : 'mixed'
    const attribution = VALID_ATTRIBUTIONS.has(body.attribution) ? body.attribution : inferredAttribution
    const summary = cleanString(
      body.summary,
      280,
      findings[0]?.title || 'Call and stream diagnostics captured',
    )

    const reportObj = {
      version,
      platform,
      trigger,
      severity,
      attribution,
      summary,
      findings,
      env: body.env && typeof body.env === 'object' && !Array.isArray(body.env) ? body.env : {},
      call: body.call && typeof body.call === 'object' && !Array.isArray(body.call) ? body.call : null,
      metrics:
        body.metrics && typeof body.metrics === 'object' && !Array.isArray(body.metrics) ? body.metrics : {},
      samples: Array.isArray(body.samples) ? body.samples.slice(-60) : [],
      events: Array.isArray(body.events) ? body.events.slice(-80) : [],
      capturedAt:
        typeof body.capturedAt === 'number' && Number.isFinite(body.capturedAt) ? body.capturedAt : now,
    }

    let serialized = JSON.stringify(reportObj)
    while (
      Buffer.byteLength(serialized, 'utf8') > MAX_PAYLOAD_BYTES &&
      (reportObj.samples.length > 10 || reportObj.events.length > 16)
    ) {
      if (reportObj.samples.length > 10)
        reportObj.samples = reportObj.samples.slice(Math.ceil(reportObj.samples.length / 3))
      if (reportObj.events.length > 16)
        reportObj.events = reportObj.events.slice(Math.ceil(reportObj.events.length / 3))
      serialized = JSON.stringify(reportObj)
    }
    check(
      Buffer.byteLength(serialized, 'utf8') <= MAX_PAYLOAD_BYTES,
      'Diagnostic report exceeds size limit.',
      413,
    )

    const inserted = run(
      `INSERT INTO diagnostics(userId, createdAt, version, platform, trigger, severity, summary, findings, payload)
       VALUES(?,?,?,?,?,?,?,?,?)`,
      userId,
      now,
      version,
      platform,
      trigger,
      severity,
      summary,
      JSON.stringify(findings),
      serialized,
    )
    prune(now)
    return {
      id: Number(inserted.lastInsertRowid),
      createdAt: now,
      severity,
      attribution,
      summary,
      findings,
    }
  }

  function list(limit = 40) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 40))
    const rows = all(
      `SELECT d.id, d.userId, u.username, u.displayName, d.createdAt, d.version, d.platform,
              d.trigger, d.severity, d.summary, d.findings, length(d.payload) AS size
       FROM diagnostics d
       LEFT JOIN users u ON u.id = d.userId
       ORDER BY d.id DESC
       LIMIT ?`,
      safeLimit,
    )
    return rows.map((row) => ({
      ...row,
      findings: (() => {
        try {
          return JSON.parse(row.findings || '[]')
        } catch {
          return []
        }
      })(),
    }))
  }

  function detail(reportId) {
    const row = get(
      `SELECT d.id, d.userId, u.username, u.displayName, d.createdAt, d.version, d.platform,
              d.trigger, d.severity, d.summary, d.findings, d.payload
       FROM diagnostics d
       LEFT JOIN users u ON u.id = d.userId
       WHERE d.id = ?`,
      id(reportId),
    )
    check(row, 'Diagnostic report not found.', 404)
    return {
      id: row.id,
      userId: row.userId,
      username: row.username,
      displayName: row.displayName,
      createdAt: row.createdAt,
      version: row.version,
      platform: row.platform,
      trigger: row.trigger,
      severity: row.severity,
      summary: row.summary,
      findings: JSON.parse(row.findings || '[]'),
      report: JSON.parse(row.payload || '{}'),
    }
  }

  function clear() {
    run('DELETE FROM diagnostics')
  }

  return { submit, list, detail, clear }
}
