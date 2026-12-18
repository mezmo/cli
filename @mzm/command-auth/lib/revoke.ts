/**
 * Ends a sign in on the server
 *
 * @module
 */
import {oauth, type Session} from '@mzm/core/auth'

/**
 * Revokes the tokens of a sign in. Revoking the refresh token takes the access token with it
 *
 * @param session The sign in to end
 * @throws {oauth.OAuthError} When the server could not be reached or refused
 */
export async function revoke(session: Session): Promise<void> {
  const metadata = await oauth.discover(session.host)
  await oauth.revoke(metadata, session.refresh_token
    ? {client_id: session.client_id, token: session.refresh_token, hint: 'refresh_token'}
    : {client_id: session.client_id, token: session.access_token, hint: 'access_token'}
  )
}
