/**
 * Browser sign in for the CLI
 *
 * @module
 */
import * as path from 'node:path'
import {config_dir, storage} from '@mzm/config'
import {createCredentialStore} from './credential-store.ts'
import * as oauth from './oauth.ts'
import {createSessionManager, type SessionManager} from './session.ts'

/** The sign in host of the Mezmo platform */
export const DEFAULT_HOST: string = 'https://id.mezmo.com'

/** Config key of the sign in host */
export const HOST_KEY: string = 'core.host.auth'

/** Config key of the id of this installation */
const INSTALLATION_KEY: string = 'core.auth.installation'

/** The sign in of the current user */
export const session: SessionManager = createSessionManager({
  store: createCredentialStore({
    file: path.join(config_dir, 'session.json')
  , service: 'com.mezmo.mzm'
  , name: 'session'
  , keychain: process.env.MZM_AUTH_STORAGE !== 'file'
  })
, lock_file: path.join(config_dir, 'session.lock')
})

/**
 * Returns the sign in host: the `--host` flag, then `MZM_AUTH_HOST`, then the `core.host.auth` setting,
 * then {@link DEFAULT_HOST}
 *
 * @param flag The value of the `--host` flag
 */
export async function resolveHost(flag?: string): Promise<string> {
  const value = flag || process.env.MZM_AUTH_HOST || await storage.getOne(HOST_KEY) || DEFAULT_HOST
  return oauth.normalizeHost(String(value))
}

/** Returns an id for this installation, creating it the first time */
export async function installationId(): Promise<string> {
  const stored = await storage.getOne(INSTALLATION_KEY)
  if (stored) return String(stored)

  const id = crypto.randomUUID()
  await storage.set(INSTALLATION_KEY, id)
  return id
}

export {oauth}
export {SessionExpiredError, toSession} from './session.ts'
export type {Session, SessionManager} from './session.ts'
export type {StorageKind} from './credential-store.ts'
