/**
 * Preloaded into the cli the tests run (`bun --preload`) in place of the system keychain, which is
 * not available everywhere the tests run, such as linux machines without libsecret.
 *
 * The sign in is kept in a file in the home directory of the test, so it outlives the process like
 * a keychain entry would. `MZM_TEST_KEYCHAIN_FAILURE` set to `read` or `write` makes that operation fail
 *
 * @module
 */
import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import {config_dir} from '@mzm/config'
import {session} from '@mzm/core/auth'
import {createSessionManager} from '../../../core/auth/session.ts'

/** Where the sign in is kept, for a home directory */
export function keychainFile(home: string): string {
  return path.join(home, 'keychain.json')
}

const file = keychainFile(os.homedir())

Object.assign(session, createSessionManager({
  store: {
    async get(): Promise<string | null> {
      if (process.env.MZM_TEST_KEYCHAIN_FAILURE === 'read') throw new Error('keychain read failed')
      return fs.readFile(file, 'utf8').catch(() => null)
    }
  , async set(value: string): Promise<void> {
      if (process.env.MZM_TEST_KEYCHAIN_FAILURE === 'write') throw new Error('keychain write failed')
      await fs.writeFile(file, value)
    }
  , async clear(): Promise<void> {
      await fs.rm(file, {force: true})
    }
  }
, lock_file: path.join(config_dir, 'session.lock')
}))
