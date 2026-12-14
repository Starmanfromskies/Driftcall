// Consistent snapshot of the Driftcall chat database with count-based retention.
// Usage: node backup.mjs [--db <file>] [--dir <folder>] [--keep <count>]
// Defaults come from DB, BACKUP_DIR and KEEP, then /var/lib/driftcall/chat.sqlite,
// /var/backups/driftcall and 14. Files larger than 8 MiB live in the attachments
// directory beside the database. Copy that directory too (see ops/README.md).
import { DatabaseSync, backup } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

export const snapshotPattern = /^driftcall-\d{8}T\d{6}Z\.sqlite$/
const leftover = /^driftcall-\d{8}T\d{6}Z\.sqlite\.partial(-journal|-wal|-shm)?$/

export function snapshotName(date) {
  return 'driftcall-' + date.toISOString().replace(/[-:]|\.\d+/g, '') + '.sqlite'
}

export async function snapshot({ db, dir, keep = 14, now = new Date() }) {
  if (!Number.isSafeInteger(keep) || keep < 1) throw Error('Keep must be a whole number of at least 1')
  // Opening a missing path read-only fails, but say which file was expected.
  if (!fs.statSync(db, { throwIfNoEntry: false })?.isFile()) throw Error('Database not found: ' + db)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const name of fs.readdirSync(dir))
    if (leftover.test(name)) fs.rmSync(path.join(dir, name), { force: true })
  const target = path.join(dir, snapshotName(now))
  const partial = target + '.partial'
  try {
    // One backup step copies every page inside a single read transaction. In WAL mode
    // the chat service keeps writing meanwhile, and the copy reflects one moment.
    const source = new DatabaseSync(db, { readOnly: true })
    try {
      // Node 24.23 requires a positive rate. Pin the WAL snapshot while counting
      // its pages so writes after this read cannot change the size of the copy.
      source.exec('BEGIN')
      const { page_count } = source.prepare('PRAGMA page_count').get()
      await backup(source, partial, { rate: Math.max(1, page_count) })
    } finally {
      source.close()
    }
    // Store the copy as one self-contained file and check it before it counts as a snapshot.
    const copy = new DatabaseSync(partial)
    try {
      copy.exec('PRAGMA journal_mode=DELETE')
      const rows = copy.prepare('PRAGMA integrity_check').all()
      if (rows.length !== 1 || rows[0].integrity_check !== 'ok')
        throw Error('Snapshot failed the integrity check: ' + JSON.stringify(rows.slice(0, 5)))
    } finally {
      copy.close()
    }
    fs.renameSync(partial, target)
  } catch (e) {
    for (const suffix of ['', '-journal', '-wal', '-shm']) fs.rmSync(partial + suffix, { force: true })
    throw e
  }
  const snapshots = fs
    .readdirSync(dir)
    .filter((name) => snapshotPattern.test(name))
    .sort()
  const removed = snapshots.slice(0, Math.max(0, snapshots.length - keep))
  for (const name of removed) fs.rmSync(path.join(dir, name))
  return { file: target, size: fs.statSync(target).size, removed, kept: snapshots.length - removed.length }
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({
      options: { db: { type: 'string' }, dir: { type: 'string' }, keep: { type: 'string' } },
    })
    const keep = values.keep ?? process.env.KEEP ?? '14'
    if (!/^\d+$/.test(keep)) throw Error('Keep must be a whole number of at least 1')
    const result = await snapshot({
      db: values.db ?? process.env.DB ?? '/var/lib/driftcall/chat.sqlite',
      dir: values.dir ?? process.env.BACKUP_DIR ?? '/var/backups/driftcall',
      keep: Number(keep),
    })
    const { file, size, kept, removed } = result
    console.log(`Saved ${file} (${size} bytes). Kept ${kept}, removed ${removed.length}.`)
  } catch (e) {
    console.error('Backup failed: ' + e.message)
    process.exitCode = 1
  }
}
