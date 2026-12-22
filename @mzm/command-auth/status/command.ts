/**
 * `mzm auth status`: shows the credential commands are run with
 * @module
 */
import {MZMCommand, Table, colors} from '@mzm/core'
import {oauth, session, type Session} from '@mzm/core/auth'
import {AuthorizationError, CommunicationError} from '@mzm/core/error'
import {ACCESS_KEY, credential} from '@mzm/core/resource/auth'

// the last few characters are enough to tell keys apart without giving one away
function hint(key: string): string {
  return key.length > 8 ? ` ending in ${key.slice(-4)}` : ''
}

async function claimsOf(current: Session, access_token: string): Promise<Record<string, unknown>> {
  try {
    return await oauth.userinfo(await oauth.discover(current.host, current.client_id), access_token)
  } catch (err) {
    if (!(err instanceof oauth.OAuthError)) throw err
    if (err.status === 401) throw AuthorizationError.from(
      `Your sign in was rejected. Run ${colors.magenta('mzm auth login')} to sign in again`
    )
    throw CommunicationError.from(`Unable to check your sign in. ${err.message}`, {status: err.status})
  }
}

const status = new MZMCommand()
  .name('status')
  .description('Show how commands authenticate, and who is signed in. Fails when there is no credential')
  .example('Check that you are signed in:', 'mzm auth status')
  .action(async function () {
    if (ACCESS_KEY) return console.log(
      `Using the access key from ${colors.magenta('MZM_ACCESS_KEY')}${hint(ACCESS_KEY)}`
    )

    const access_token = await credential()
    let current = await session.load()
    if (!current) return

    let claims: Record<string, unknown>
    try {
      claims = await claimsOf(current, access_token)
    } catch (err) {
      if (!(err instanceof AuthorizationError)) throw err
      // A rejected access token may still have a usable refresh token. Renew and
      // check once more, just as API requests do, before asking the user to sign in.
      const renewed = await credential(access_token)
      current = await session.load()
      if (!current) throw err
      claims = await claimsOf(current, renewed)
    }
    new Table()
      .body([
        ['Signed in as', String(claims.email ?? 'unknown')]
      , ['Host', current.host]
      , ['Since', new Date(current.created_at).toLocaleString()]
      ])
      .padding(4)
      .render()
  })

export {status}
