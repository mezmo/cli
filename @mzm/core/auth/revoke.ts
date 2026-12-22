/**
 * Ends a sign in on the server
 *
 * @module
 */
import * as oauth from './oauth.ts'
import type {Session} from './session.ts'

/**
 * Revokes the tokens of a sign in. Revoking the refresh token takes the access token with it
 *
 * @param session The sign in to end
 * @throws {oauth.OAuthError} When the server could not be reached or refused
 */
export async function revoke(session: Session): Promise<void> {
  const config = await oauth.discover(session.host, session.client_id)
  if (session.refresh_token) await oauth.revoke(config, session.refresh_token, 'refresh_token')
  else await oauth.revoke(config, session.access_token, 'access_token')
}
