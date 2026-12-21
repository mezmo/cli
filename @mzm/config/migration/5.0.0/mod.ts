import {debuglog} from 'node:util'
import type {Database} from 'bun:sqlite'

const log = debuglog('config:migrate')

// short lived pagination state for `log search --next`. Nothing worth keeping
const DISCARD: Array<string> = [
  'search.page.next'
, 'search.page.params'
]

// internal state moves under the state namespace, which environment overrides never apply to.
// The value, encoding and expiry are kept: upgrade.cleanup.file is written by the release
// being upgraded from and read by this one on its first run
const RENAME: Array<[string, string]> = [
  ['onboard.revision', 'state.onboard.revision']
, ['upgrade.cleanup.file', 'state.upgrade.cleanup']
]

function rename(db: Database, from: string, to: string): void {
  db.prepare('UPDATE OR REPLACE config SET key = ?1 WHERE key = ?2').run(to, from)
}

export async function up(context: any) {
  const db: Database = context.db as Database

  const remove = db.prepare('DELETE FROM config WHERE key = ?1')
  for (const key of DISCARD) {
    log('removing %s', key)
    remove.run(key)
  }

  for (const [from, to] of RENAME) {
    log('moving %s to %s', from, to)
    rename(db, from, to)
  }
}

export async function down(context: any) {
  const db: Database = context.db as Database
  for (const [from, to] of RENAME) rename(db, to, from)
}
