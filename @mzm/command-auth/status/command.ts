/**
 * `mzm auth status`: shows the credential commands are run with
 * @module
 */
import {MZMCommand, Table, colors} from '@mzm/core'
import {oauth, session} from '@mzm/core/auth'
import {AuthorizationError, CommunicationError} from '@mzm/core/error'
import {ACCESS_KEY, credential} from '@mzm/core/resource/auth'

// the last few characters are enough to tell keys apart without giving one away
function hint(key: string): string {
  return key.length > 8 ? ` ending in ${key.slice(-4)}` : ''
}

async function claimsOf(host: string, access_token: string): Promise<Record<string, unknown>> {
  try {
    return await oauth.userinfo(await oauth.discover(host), access_token)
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
    const current = await session.load()
    if (!current) return

    const claims = await claimsOf(current.host, access_token)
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
