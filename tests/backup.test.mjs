import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { snapshot, snapshotName } from '../ops/backup.mjs'

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'driftcall-backup-'))
  const db = path.join(dir, 'chat.sqlite')
  const live = new DatabaseSync(db)
  live.exec('PRAGMA journal_mode=WAL; CREATE TABLE messages(id INTEGER PRIMARY KEY, body TEXT)')
  const insert = live.prepare('INSERT INTO messages(body) VALUES (?)')
  t.after(() => {
    if (live.isOpen) live.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  return { dir, db, live, insert, backups: path.join(dir, 'backups') }
}

const count = (file) => {
  const copy = new DatabaseSync(file, { readOnly: true })
  try {
    return [
      copy.prepare('SELECT count(*) AS n FROM messages').get().n,
      copy.prepare('PRAGMA journal_mode').get(),
    ]
  } finally {
    copy.close()
  }
}

test('snapshot names sort by time and carry no separators', () => {
  assert.equal(snapshotName(new Date('2026-12-14T03:30:05.123Z')), 'driftcall-20261214T033005Z.sqlite')
})

test('a snapshot of a live WAL database is complete, self-contained and keeps the newest copies', async (t) => {
  const { dir, db, insert, backups } = fixture(t)
  for (let i = 0; i < 50; i++) insert.run('hello ' + i)
  fs.mkdirSync(backups)
  fs.writeFileSync(path.join(backups, 'notes.txt'), 'kept')
  fs.writeFileSync(path.join(backups, 'driftcall-20261201T000000Z.sqlite.partial'), 'interrupted run')
  const days = ['2026-12-10', '2026-12-11', '2026-12-12'].map((d) => new Date(d + 'T03:30:00Z'))
  const first = await snapshot({ db, dir: backups, keep: 2, now: days[0] })
  insert.run('after the first snapshot')
  await snapshot({ db, dir: backups, keep: 2, now: days[1] })
  const third = await snapshot({ db, dir: backups, keep: 2, now: days[2] })
  assert.deepEqual(third.removed, ['driftcall-20261210T033000Z.sqlite'])
  assert.equal(third.kept, 2)
  assert.deepEqual(fs.readdirSync(backups).sort(), [
    'driftcall-20261211T033000Z.sqlite',
    'driftcall-20261212T033000Z.sqlite',
    'notes.txt',
  ])
  assert.ok(!fs.existsSync(first.file))
  const [rows, mode] = count(path.join(backups, 'driftcall-20261211T033000Z.sqlite'))
  assert.equal(rows, 51)
  assert.equal(mode.journal_mode, 'delete')
  assert.ok(fs.readdirSync(dir).includes('chat.sqlite'))
})

test('a missing database or invalid retention never creates or deletes snapshots', async (t) => {
  const { dir, db, backups } = fixture(t)
  await assert.rejects(snapshot({ db: path.join(dir, 'missing.sqlite'), dir: backups }), /Database not found/)
  assert.ok(!fs.existsSync(path.join(dir, 'missing.sqlite')))
  for (const keep of [0, -1, 1.5, NaN]) await assert.rejects(snapshot({ db, dir: backups, keep }), /Keep/)
  assert.ok(!fs.existsSync(backups))
})
