/**
 * A lock shared by every mzm process of a user
 *
 * @module
 */
import {Database} from 'bun:sqlite'
import * as fs from 'node:fs'
import * as path from 'node:path'

const RETRY_MS: number = 50

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * Runs a function while holding a lock. The lock is a sqlite transaction on a file of its own, so
 * the operating system releases it when a process is killed and it can not be left behind
 *
 * @param file Location of the lock file. Created when it does not exist
 * @param fn The function to run
 * @param timeout_ms How long to wait for the lock
 * @throws {Error} When the lock is still held by another process after the timeout
 */
export async function withLock<T>(file: string, fn: () => Promise<T>, timeout_ms: number = 45 * 1000): Promise<T> {
  fs.mkdirSync(path.dirname(file), {recursive: true})
  const db = new Database(file)
  const deadline = Date.now() + timeout_ms

  try {
    // waiting inside of sqlite would block everything else this process is doing
    db.run('PRAGMA busy_timeout = 0')
    while (true) {
      try {
        db.run('BEGIN IMMEDIATE')
        break
      } catch (err) {
        if (!String((err as {code?: string}).code).startsWith('SQLITE_BUSY')) throw err
        if (Date.now() >= deadline) throw new Error('Timed out waiting for another mzm command to finish signing in')
        await sleep(RETRY_MS)
      }
    }
    return await fn()
  } finally {
    // closing ends the transaction, which releases the lock
    db.close()
  }
}
