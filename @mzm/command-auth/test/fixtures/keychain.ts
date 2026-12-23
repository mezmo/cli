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
import {secrets} from 'bun'
import {spyOn} from 'bun:test'

/** Where the sign in is kept, for a home directory */
export function keychainFile(home: string): string {
  return path.join(home, 'keychain.json')
}

/** Replaces the system keychain of this process with a file */
function replaceKeychain(file: string): void {
  // the methods of secrets are read only, and can be spied on but not assigned
  spyOn(secrets, 'get').mockImplementation(async (): Promise<string | null> => {
    if (process.env.MZM_TEST_KEYCHAIN_FAILURE === 'read') throw new Error('keychain read failed')
    return fs.readFile(file, 'utf8').catch(() => null)
  })
  spyOn(secrets, 'set').mockImplementation(async (entry: {value: string}): Promise<void> => {
    if (process.env.MZM_TEST_KEYCHAIN_FAILURE === 'write') throw new Error('keychain write failed')
    await fs.writeFile(file, entry.value)
  })
  spyOn(secrets, 'delete').mockImplementation(async (): Promise<boolean> => {
    const exists = await fs.exists(file)
    await fs.rm(file, {force: true})
    return exists
  })
}

replaceKeychain(keychainFile(os.homedir()))
