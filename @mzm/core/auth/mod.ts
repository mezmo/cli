/**
 * Browser sign in for the CLI
 *
 * @module
 */
import {config_dir, storage} from '@mzm/config'
import * as oauth from './oauth.ts'
import {createSessionManager, type SessionManager} from './session.ts'

/** Config key of the sign in host */
export const HOST_KEY: string = 'core.host.auth'

/** The sign in of the current user */
export const session: SessionManager = createSessionManager(config_dir)

/**
 * Returns the sign in host: the `--host` flag, then `MZM_AUTH_HOST`, then the `core.host.auth` setting,
 * which is set to the Mezmo sign in host by the config migrations
 *
 * @param flag The value of the `--host` flag
 * @throws {oauth.OAuthError} when no host is given and the setting is empty
 */
export async function resolveHost(flag?: string): Promise<string> {
  const value = flag || process.env.MZM_AUTH_HOST || await storage.getOne(HOST_KEY)
  if (!value) {
    throw new oauth.OAuthError(
      'invalid_host'
    , `No sign in host is set. Pass --host, or set one with: mzm config set ${HOST_KEY} <url>`
    )
  }
  return oauth.normalizeHost(String(value))
}

export {oauth}
export {openBrowser} from './browser.ts'
export {revoke} from './revoke.ts'
export {signIn} from './sign-in.ts'
export type {SignInOptions} from '../resource/types.ts'
export {SessionExpiredError, toSession} from './session.ts'
export type {Session, SessionManager} from './session.ts'
