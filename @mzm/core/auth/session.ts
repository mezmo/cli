/**
 * Keeps the result of `mzm auth login` and hands out a current access token, renewing it
 * when it is about to expire.
 *
 * It is kept in the credential store of the operating system: Keychain on macOS, libsecret on
 * linux and Credential Manager on windows. There is no fallback: when the keychain can not be
 * used, every operation fails
 *
 * @module
 */
import {createHash} from 'node:crypto'
import {debuglog} from 'node:util'
import {secrets} from 'bun'
import {GenericError} from '../error.ts'
import * as oauth from './oauth.ts'
import type {TokenResponse} from './oauth.ts'

const debug = debuglog('core:auth:session')

/** Renew this long before the access token expires */
const REFRESH_SKEW_MS: number = 60 * 1000

/** The keychain service the sign in is kept under */
const SERVICE: string = 'com.mezmo.mzm'

const KEYCHAIN_HELP: string = [
  'The sign in is only kept in the credential store of your system: Keychain on macOS,'
, 'libsecret on linux or Credential Manager on windows. Make sure it is available and unlocked,'
, 'or set MZM_ACCESS_KEY instead'
].join(' ')

/** A stored sign in */
export interface Session {
  host: string
, client_id: string
, access_token: string
, refresh_token?: string
, expires_at?: number
, scope?: string
, created_at: number
}

/** The reason a stored sign in can no longer be used */
export class SessionExpiredError extends Error {
  constructor(message: string = 'Your sign in has expired') {
    super(message)
    this.name = 'SessionExpiredError'
  }
}

/** Turns a token response into a session */
export function toSession(
  host: string
, client_id: string
, token: TokenResponse
, previous?: Session
, now: number = Date.now()
): Session {
  return {
    host: host
  , client_id: client_id
  , access_token: token.access_token
    // a renewal may not rotate the refresh token, in which case the old one stays valid
  , refresh_token: token.refresh_token ?? previous?.refresh_token
  , expires_at: token.expires_in ? now + (token.expires_in * 1000) : undefined
  , scope: token.scope ?? previous?.scope
  , created_at: previous?.created_at ?? now
  }
}

/** Whether the access token has expired, or is about to */
export function needsRefresh(session: Session, now: number = Date.now()): boolean {
  if (!session.expires_at) return false
  return session.expires_at - REFRESH_SKEW_MS <= now
}

/** Reads and renews the stored sign in */
export interface SessionManager {
  /** Returns the stored sign in, or null when nobody is signed in */
  load: () => Promise<Session | null>
  /** Stores a sign in, replacing the current one */
  save: (session: Session) => Promise<void>
  /** Removes the stored sign in, returning what it was */
  clear: () => Promise<Session | null>
  /**
   * Returns a usable access token, renewing it first when it is about to expire.
   * Returns null when nobody is signed in
   *
   * @param rejected An access token the api refused, which is renewed even if it has not expired
   * @throws {SessionExpiredError} When the sign in can not be renewed
   * @throws {oauth.OAuthError} When the server could not be reached or failed
   */
  accessToken: (rejected?: string) => Promise<string | null>
}

/** Runs a keychain operation, telling the user what to do when the keychain can not be used */
async function keychain<T>(action: string, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (err) {
    debug('unable to %s the keychain: %O', action, err)
    throw GenericError.from(`Unable to ${action} the system keychain`, KEYCHAIN_HELP)
  }
}

/**
 * Creates a session manager. Each config directory gets a sign in of its own, the same way
 * it gets settings of its own
 *
 * @param config_dir The config directory of the CLI
 */
export function createSessionManager(config_dir: string): SessionManager {
  const digest = createHash('sha256').update(config_dir).digest('hex').slice(0, 16)
  const entry = {service: SERVICE, name: `session.${digest}`}

  async function load(): Promise<Session | null> {
    const value = await keychain('read from', () => secrets.get(entry))
    if (!value) return null
    try {
      return JSON.parse(value) as Session
    } catch (err) {
      debug('ignoring a sign in that can not be read: %O', err)
      return null
    }
  }

  function write(session: Session): Promise<void> {
    return keychain('write to', () => secrets.set({...entry, value: JSON.stringify(session)}))
  }

  async function remove(): Promise<void> {
    await keychain('remove from', () => secrets.delete(entry))
  }

  function isUsable(session: Session, rejected?: string): boolean {
    return session.access_token !== rejected && !needsRefresh(session)
  }

  async function renew(session: Session, rejected?: string): Promise<string> {
    if (!session.refresh_token) throw new SessionExpiredError()

    debug('renewing the access token that expires at %d', session.expires_at)
    let token: TokenResponse
    try {
      const config = await oauth.discover(session.host, session.client_id)
      token = await oauth.refresh(config, session.refresh_token)
    } catch (err) {
      const code = err instanceof oauth.OAuthError ? err.code : null
      // neither the refresh token nor the client will start working again
      if (code === 'invalid_grant' || code === 'invalid_client') {
        debug('the sign in was refused: %O', err)
        await remove()
        throw new SessionExpiredError('Your sign in has expired or was revoked')
      }

      // renewing happens a little early, so the current token may still do for now
      const still_valid = session.expires_at !== undefined && session.expires_at > Date.now()
      if (still_valid && session.access_token !== rejected) {
        debug('unable to renew, using the current access token: %O', err)
        return session.access_token
      }
      throw err
    }

    const next = toSession(session.host, session.client_id, token, session)
    await write(next)
    return next.access_token
  }

  return {
    load: load
  , save: write
  , async clear(): Promise<Session | null> {
      const session = await load()
      await remove()
      return session
    }
  , async accessToken(rejected?: string): Promise<string | null> {
      const session = await load()
      if (!session) return null
      if (isUsable(session, rejected)) return session.access_token
      return renew(session, rejected)
    }
  }
}
