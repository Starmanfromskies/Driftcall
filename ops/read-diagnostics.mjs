// Strictly read-only Lucid Diagnostic reader executed over a forced-command SSH key.
// Never reads password hashes, sessions, messages, attachments or media-node secrets.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const MAX_REQUEST_BYTES = 4096
const VALID_CATEGORIES = new Set(['app', 'network', 'hardware'])

function defaultCategoryForCode(code = '') {
  if (
    code.startsWith('transport.') ||
    code.startsWith('viewer.') ||
    code === 'stream.bwe_bottleneck' ||
    code === 'stream.pli_storm' ||
    code === 'stream.sfu_paused'
  )
    return 'network'
  if (code === 'stream.gpu_encode_disabled') return 'hardware'
  return 'app'
}

function parseJson(raw, fallback) {
  try {
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

function normalizeFindings(raw) {
  const list = Array.isArray(raw) ? raw : parseJson(raw || '[]', [])
  return Array.isArray(list)
    ? list.map((f) => ({
        ...f,
        category: VALID_CATEGORIES.has(f?.category) ? f.category : defaultCategoryForCode(f?.code),
      }))
    : []
}

function readServiceEnvDbPath() {
  const fallback = '/var/lib/driftcall/chat.sqlite'
  try {
    const text = fs.readFileSync('/etc/driftcall/service.env', 'utf8')
    const line = text.split(/\r?\n/).find((entry) => entry.startsWith('DB='))
    if (!line) return fallback
    const value = line
      .slice(3)
      .trim()
      .replace(/^["']|["']$/g, '')
    return value || fallback
  } catch {
    return fallback
  }
}

function serviceStates() {
  const out = {}
  for (const unit of ['driftcall', 'drift-media']) {
    try {
      out[unit] = execFileSync('systemctl', ['is-active', unit], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 3000,
      }).trim()
    } catch {
      out[unit] = 'unknown'
    }
  }
  return out
}

export function queryDiagnostics(db, req = {}, opts = {}) {
  const action = req.action || 'list'
  const safeLimit = Math.max(1, Math.min(100, Number(req.limit) || (action === 'summary' ? 50 : 30)))
  const category = VALID_CATEGORIES.has(req.category) ? req.category : null

  if (action === 'get') {
    const reportId = Number(req.id)
    if (!Number.isSafeInteger(reportId) || reportId <= 0) throw Error('Invalid report ID.')
    const row = db
      .prepare(
        `SELECT d.id, d.userId, u.username, u.displayName, d.createdAt, d.version, d.platform,
                d.trigger, d.severity, d.summary, d.findings, d.payload
         FROM diagnostics d
         LEFT JOIN users u ON u.id = d.userId
         WHERE d.id = ?`,
      )
      .get(reportId)
    if (!row) throw Error('Diagnostic report not found.')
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
      findings: normalizeFindings(row.findings),
      report: parseJson(row.payload || '{}', {}),
    }
  }

  if (action === 'list') {
    const rows = db
      .prepare(
        `SELECT d.id, d.userId, u.username, u.displayName, d.createdAt, d.version, d.platform,
                d.trigger, d.severity, d.summary, d.findings, length(d.payload) AS size
         FROM diagnostics d
         LEFT JOIN users u ON u.id = d.userId
         ORDER BY d.id DESC
         LIMIT ?`,
      )
      .all(category ? Math.min(200, safeLimit * 4) : safeLimit)
    const reports = rows
      .map((row) => ({
        ...row,
        findings: normalizeFindings(row.findings),
      }))
      .filter((row) => !category || row.findings.some((f) => f.category === category))
      .slice(0, safeLimit)
    return { reports }
  }

  if (action === 'summary') {
    const rows = db
      .prepare(
        `SELECT d.id, d.severity, d.version, d.platform, d.findings, d.payload
         FROM diagnostics d
         ORDER BY d.id DESC
         LIMIT ?`,
      )
      .all(safeLimit)
    const severities = { healthy: 0, warning: 0, critical: 0 }
    const categories = { app: 0, network: 0, hardware: 0 }
    const topCodes = {}
    const gpuVendors = {}
    const encoders = {}
    for (const row of rows) {
      if (row.severity in severities) severities[row.severity] += 1
      const findings = normalizeFindings(row.findings)
      for (const f of findings) {
        if (f.category in categories) categories[f.category] += 1
        if (f.code) topCodes[f.code] = (topCodes[f.code] || 0) + 1
      }
      const payload = parseJson(row.payload || '{}', {})
      const vendor = payload?.env?.gpu?.vendor || payload?.metrics?.gpu?.vendor
      if (typeof vendor === 'string' && vendor) gpuVendors[vendor] = (gpuVendors[vendor] || 0) + 1
      const encList = Array.isArray(payload?.metrics?.outEncoders) ? payload.metrics.outEncoders : []
      for (const enc of encList) {
        if (typeof enc === 'string' && enc) encoders[enc] = (encoders[enc] || 0) + 1
      }
    }
    const sortedCodes = Object.entries(topCodes)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([code, count]) => ({ code, count }))
    return {
      totalReports: rows.length,
      severities,
      categories,
      topFindings: sortedCodes,
      gpuVendors,
      encoders,
      services: opts.includeServices === false ? undefined : serviceStates(),
    }
  }

  throw Error('Unknown action.')
}

async function main() {
  const chunks = []
  let size = 0
  for await (const chunk of process.stdin) {
    size += chunk.length
    if (size > MAX_REQUEST_BYTES) throw Error('Request too large.')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  const req = raw ? JSON.parse(raw) : { action: 'list' }
  const dbPath = process.env.LUCID_DIAG_DB || readServiceEnvDbPath()
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const result = queryDiagnostics(db, req, { includeServices: true })
    process.stdout.write(JSON.stringify(result) + '\n')
  } finally {
    db.close()
  }
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntry) {
  main().catch((err) => {
    process.stderr.write((err instanceof Error ? err.message : String(err)) + '\n')
    process.exitCode = 1
  })
}
