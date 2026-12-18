/**
 * The browser sign in: an authorization code grant with PKCE that redirects to this machine
 *
 * @module
 */
import {oauth, toSession, type Session} from '@mzm/core/auth'
import {listen} from './loopback.ts'

/** Options for {@link signIn} */
export interface SignInOptions {
  /** The sign in host */
  host: string
  /** Identifies this installation to the server */
  installation_id: string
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
  const {host, installation_id, version, visit, timeout_ms} = options
  const metadata = await oauth.discover(host)
  const state = oauth.randomToken()
  const pkce = await oauth.createPkce()
  const loopback = listen(state, timeout_ms)

  try {
    const {redirect_uri} = loopback
    // a client belongs to the account chosen when it is approved. Registering
    // every time is what lets the user choose an account every time
    const client_id = await oauth.register(metadata, {redirect_uri, installation_id, version})
    await visit(oauth.authorizeUrl(metadata, {client_id, redirect_uri, state, pkce}))

    const outcome = await loopback.result
    if (!outcome.ok) throw new oauth.OAuthError(outcome.error, outcome.description)

    const token = await oauth.exchangeCode(metadata, {
      client_id: client_id
    , code: outcome.code
    , redirect_uri: redirect_uri
    , verifier: pkce.verifier
    })
    return toSession(host, client_id, token)
  } finally {
    await loopback.close()
  }
}
