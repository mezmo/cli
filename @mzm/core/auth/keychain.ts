/**
 * Keeps a single secret in the credential store of the operating system: Keychain on macOS,
 * libsecret on linux and Credential Manager on windows. There is no fallback: when the
 * keychain can not be used, every operation fails
 *
 * @module
 */
import {createHash} from 'node:crypto'
import {debuglog} from 'node:util'
import {GenericError} from '../error.ts'
import {secrets} from 'bun'

const debug = debuglog('core:auth:keychain')

const HELP: string = [
  'The sign in is only kept in the credential store of your system: Keychain on macOS,'
, 'libsecret on linux or Credential Manager on windows. Make sure it is available and unlocked,'
, 'or set MZM_ACCESS_KEY instead'
].join(' ')

/** A secret kept in the keychain */
export interface Keychain {
  /** Returns the secret, or null when there is none */
  get: () => Promise<string | null>
  /** Stores the secret, replacing the one that was there */
  set: (value: string) => Promise<void>
  /** Removes the secret */
  clear: () => Promise<void>
}

/** Options for {@link createKeychain} */
export interface KeychainOptions {
  /** The name of the application the secret belongs to */
  service: string
  /** The name of the secret */
  name: string
}

/** The keychain service every secret of the CLI is kept under */
export const SERVICE: string = 'com.mezmo.mzm'

/**
 * Returns the keychain entry of the sign in that belongs to a config directory. Each home
 * directory gets an entry of its own, the same way it gets settings of its own
 *
 * @param config_dir The config directory of the CLI
 */
export function sessionEntry(config_dir: string): KeychainOptions {
  const digest = createHash('sha256').update(config_dir).digest('hex').slice(0, 16)
  return {service: SERVICE, name: `session.${digest}`}
}

function unavailable(action: string, err: unknown): GenericError {
  debug('unable to %s the keychain: %O', action, err)
  return GenericError.from(`Unable to ${action} the system keychain`, HELP)
}

/**
 * Creates a keychain entry for one secret
 *
 * @param options The entry to use
 */
export function createKeychain(options: KeychainOptions): Keychain {
  const {service, name} = options

  return {
    async get(): Promise<string | null> {
      try {
        return await secrets.get({service, name})
      } catch (err) {
        throw unavailable('read from', err)
      }
    }

  , async set(value: string): Promise<void> {
      try {
        await secrets.set({service, name, value})
      } catch (err) {
        throw unavailable('write to', err)
      }
    }

  , async clear(): Promise<void> {
      try {
        await secrets.delete({service, name})
      } catch (err) {
        throw unavailable('remove from', err)
      }
    }
  }
}
