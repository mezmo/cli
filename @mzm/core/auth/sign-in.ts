/**
 * The browser sign in: an authorization code grant with PKCE that redirects to this machine
 *
 * @module
 */
import * as oauth from './oauth.ts'
import {toSession, type Session} from './session.ts'
import {listen} from './loopback.ts'

/** Options for {@link signIn} */
export interface SignInOptions {
  /** The sign in host */
  host: string
  /** The version of the CLI */
  version: string
  /** Sends the user to the sign in page */
  visit: (url: string) => Promise<void>
  /** How long the user has to finish */
  timeout_ms?: number
}

/**
 * Signs a user in, returning the sign in without storing it
 *
 * @param options How to sign in
 * @throws {oauth.OAuthError} When the sign in fails, is denied or takes too long
 */
export async function signIn(options: SignInOptions): Promise<Session> {
  const {host, version, visit, timeout_ms} = options
  const checks = oauth.createChecks()
  const loopback = listen(checks.state, timeout_ms)

  try {
    const {redirect_uri} = loopback
    // a client belongs to the account chosen when it is approved. Registering
    // every time is what lets the user choose an account every time
    const config = await oauth.register(host, redirect_uri, version)
    await visit(await oauth.authorizeUrl(config, redirect_uri, checks))

    const outcome = await loopback.result
    if (!outcome.ok) throw new oauth.OAuthError(outcome.error, outcome.description)

    const token = await oauth.exchangeCode(config, outcome.url, checks)
    return toSession(host, config.clientMetadata().client_id, token)
  } finally {
    await loopback.close()
  }
}
