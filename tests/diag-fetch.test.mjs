import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { queryDiagnostics } from '../ops/read-diagnostics.mjs'

test('read-diagnostics queries list, category filters, get and summary without exposing secrets', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, displayName TEXT, hash TEXT, salt TEXT);
    CREATE TABLE diagnostics(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER NOT NULL,
      createdAt INTEGER NOT NULL,
      version TEXT NOT NULL,
      platform TEXT NOT NULL,
      trigger TEXT NOT NULL,
      severity TEXT NOT NULL,
      summary TEXT NOT NULL,
      findings TEXT NOT NULL,
      payload TEXT NOT NULL
    );
  `)
  db.prepare('INSERT INTO users VALUES(1, ?, ?, ?, ?)').run('soheil', 'Soheil', 'SECRET_HASH', 'SECRET_SALT')
  const ins = db.prepare(
    'INSERT INTO diagnostics(userId, createdAt, version, platform, trigger, severity, summary, findings, payload) VALUES(?,?,?,?,?,?,?,?,?)',
  )
  ins.run(
    1,
    1000,
    '1.0.42',
    'win32',
    'manual',
    'warning',
    'Software encoder',
    JSON.stringify([
      { code: 'stream.software_encoder', severity: 'warning', category: 'app', title: 'SW', detail: '' },
    ]),
    JSON.stringify({ env: { gpu: { vendor: 'AMD' } }, metrics: { outEncoders: ['OpenH264'] } }),
  )
  ins.run(
    1,
    2000,
    '1.0.42',
    'win32',
    'auto-stream-issue',
    'warning',
    'High RTT',
    JSON.stringify([
      { code: 'transport.high_rtt', severity: 'warning', category: 'network', title: 'RTT', detail: '' },
    ]),
    JSON.stringify({ env: { gpu: { vendor: 'NVIDIA' } }, metrics: { outEncoders: ['AMDh264'] } }),
  )

  const allList = queryDiagnostics(db, { action: 'list', limit: 10 }, { includeServices: false })
  assert.equal(allList.reports.length, 2)
  assert.equal(JSON.stringify(allList).includes('SECRET_HASH'), false)

  const appOnly = queryDiagnostics(db, { action: 'list', category: 'app' }, { includeServices: false })
  assert.equal(appOnly.reports.length, 1)
  assert.equal(appOnly.reports[0].findings[0].code, 'stream.software_encoder')

  const netOnly = queryDiagnostics(db, { action: 'list', category: 'network' }, { includeServices: false })
  assert.equal(netOnly.reports.length, 1)
  assert.equal(netOnly.reports[0].findings[0].code, 'transport.high_rtt')

  const one = queryDiagnostics(db, { action: 'get', id: 1 }, { includeServices: false })
  assert.equal(one.username, 'soheil')
  assert.equal(one.report.env.gpu.vendor, 'AMD')

  const summary = queryDiagnostics(db, { action: 'summary', limit: 10 }, { includeServices: false })
  assert.equal(summary.totalReports, 2)
  assert.equal(summary.categories.app, 1)
  assert.equal(summary.categories.network, 1)
  assert.equal(summary.gpuVendors.AMD, 1)
  assert.equal(summary.gpuVendors.NVIDIA, 1)
  assert.equal(summary.encoders.OpenH264, 1)
  assert.equal(summary.encoders.AMDh264, 1)
  db.close()
})
