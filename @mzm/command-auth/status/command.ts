/**
 * `mzm auth status`: shows the credential commands are run with
 * @module
 */
import {EOL} from 'node:os'
import {ResourceCommand, colors} from '@mzm/core'
import {oauth, session, type Session} from '@mzm/core/auth'
import {AuthorizationError, CommunicationError} from '@mzm/core/error'
import {ACCESS_KEY, credential} from '@mzm/core/resource/auth'
import type {CredentialStatus} from './types.ts'

// the last few characters are enough to tell keys apart without giving one away
function hint(key: string): string | null {
  return key.length > 8 ? key.slice(-4) : null
}

function renderMethod(method: CredentialStatus['method']): string {
  return method === 'access_key' ? 'MZM_ACCESS_KEY' : 'sign in'
}

function renderValue(value: string | null): string {
  return value ?? '-'
}

function renderKey(value: string | null): string {
  return value ? `...${value}` : '-'
}

function renderDate(value: string | null): string {
  return value ? new Date(value).toLocaleString() : '-'
}

async function claimsOf(current: Session, access_token: string): Promise<oauth.Claims> {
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

// null when the sign in was removed while it was being checked
async function inspect(): Promise<CredentialStatus | null> {
  if (ACCESS_KEY) return {
    method: 'access_key'
  , user: null
  , key_hint: hint(ACCESS_KEY)
  , host: null
  , since: null
  }

  const access_token = await credential()
  let current = await session.load()
  if (!current) return null

  let claims: oauth.Claims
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

  return {
    method: 'sign_in'
  , user: claims.email ?? null
  , key_hint: null
  , host: current.host
  , since: new Date(current.created_at).toISOString()
  }
}

const status = new ResourceCommand('credential')
  .name('status')
  .description([
    'Show how commands authenticate, and who is signed in. Fails when there is no credential.'
  , 'With --quiet, only the email of the signed in user, or the end of the access key, is printed'
  ].join(EOL))
  .column({name: 'METHOD', property: 'method', render: renderMethod})
  .column({name: 'USER', property: 'user', render: renderValue})
  .column({name: 'KEY', property: 'key_hint', render: renderKey})
  .column({name: 'HOST', property: 'host', render: renderValue})
  .column({name: 'SINCE', property: 'since', render: renderDate})
  .example('Check that you are signed in:', 'mzm auth status')
  .example('Show the credential in json format:', 'mzm auth status -o json')
  .action(async function (options: any) {
    const current = await inspect()
    if (!current) return
    if (options.quiet) return console.log(current.user ?? current.key_hint ?? 'unknown')

    //@ts-ignore work around for command subclassing
    console.log(this.render(current, options.output))
  })

export {status}
