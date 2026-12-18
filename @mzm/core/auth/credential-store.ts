/**
 * Keeps a single secret in the credential store of the operating system: Keychain on macOS,
 * libsecret on linux and Credential Manager on windows. Machines that do not have one, such as most
 * linux servers, fall back to a file only the current user can read
 *
 * @module
 */
import {debuglog} from 'node:util'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'

const debug = debuglog('core:auth:store')

/** Where a secret ended up being stored */
export type StorageKind = 'keychain' | 'file'

/** Somewhere to keep a secret */
export interface CredentialStore {
  /** Returns the secret, or null when there is none */
  get: () => Promise<string | null>
  /** Stores the secret, replacing the one that was there */
  set: (value: string) => Promise<StorageKind>
  /** Removes the secret */
  clear: () => Promise<void>
}

/** Options for {@link createCredentialStore} */
export interface CredentialStoreOptions {
  /** Location of the fallback file */
  file: string
  /** The name of the application the secret belongs to */
  service: string
  /** The name of the secret */
  name: string
  /** Set to false to only use the file */
  keychain?: boolean
}

async function readFile(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
}

async function writeFile(file: string, value: string): Promise<void> {
  await fs.mkdir(path.dirname(file), {recursive: true})
  // written to the side and moved in place, so a reader never sees half of it
  // and the permissions do not depend on a file that was already there
  const temp = `${file}.${process.pid}.tmp`
  await fs.rm(temp, {force: true})
  await fs.writeFile(temp, value, {mode: 0o600, flag: 'wx'})
  await fs.rename(temp, file)
}

/**
 * Creates a store for one secret
 *
 * @param options Where to keep it
 */
export function createCredentialStore(options: CredentialStoreOptions): CredentialStore {
  const {file, service, name, keychain = true} = options

  return {
    async get(): Promise<string | null> {
      // the file only exists when the keychain could not be written to
      // the last time, which makes it the more recent of the two
      const stored = await readFile(file)
      if (stored !== null || !keychain) return stored

      try {
        return await Bun.secrets.get({service, name})
      } catch (err) {
        debug('unable to read from the keychain: %O', err)
        return null
      }
    }

  , async set(value: string): Promise<StorageKind> {
      if (keychain) {
        try {
          await Bun.secrets.set({service, name, value})
          await fs.rm(file, {force: true})
          return 'keychain'
        } catch (err) {
          debug('unable to write to the keychain, using a file: %O', err)
        }
      }
      await writeFile(file, value)
      return 'file'
    }

  , async clear(): Promise<void> {
      await fs.rm(file, {force: true})
      if (!keychain) return
      try {
        await Bun.secrets.delete({service, name})
      } catch (err) {
        debug('unable to remove from the keychain: %O', err)
      }
    }
  }
}
