/**
 * The credential requests are made with, and account delegation for enterprise access keys
 *
 * @module
 */
import {colors} from '@cliffy/ansi/colors'
import {storage} from '@mzm/config'
import {OAuthError} from '../auth/oauth.ts'
import {SessionExpiredError, session} from '../auth/mod.ts'
import {AuthorizationError, CommunicationError, InputError} from '../error.ts'

/** Header used by enterprise access keys to route a request as a specific child account */
export const DELEGATE_HEADER: string = 'x-delegate-account-id'

/** Config key of the active enterprise account */
export const ACCOUNT_KEY: string = 'core.account.current'

/** The access key provided by the environment */
export const ACCESS_KEY: string = process.env.MZM_ACCESS_KEY ?? ''

/**
 * Returns the credential to make requests with: `MZM_ACCESS_KEY` when it is set, so scripts and CI
 * are not affected by a sign in, otherwise the access token from `mzm auth login`.
 * Both are sent with the `Token` scheme, the only one every api accepts
 *
 * @param rejected A credential the api refused. A sign in is renewed rather than returning it again
 * @throws {AuthorizationError} When there is no credential, or the sign in has expired
 * @throws {CommunicationError} When the sign in could not be renewed for now
 */
export async function credential(rejected?: string): Promise<string> {
  if (ACCESS_KEY) return ACCESS_KEY

  let token: string | null
  try {
    token = await session.accessToken(rejected)
  } catch (err) {
    if (err instanceof SessionExpiredError) throw AuthorizationError.from(
      `${err.message}. Run ${colors.magenta('mzm auth login')} to sign in again`
    )
    if (err instanceof OAuthError) throw CommunicationError.from(
      `Unable to renew your sign in (${err.message}). Try again in a few minutes`
    , {status: err.status}
    )
    throw err
  }

  if (token) return token
  throw AuthorizationError.from(
    `Run ${colors.magenta('mzm auth login')} to sign in,`
    + ` or set the environment variable ${colors.magenta('MZM_ACCESS_KEY')}`
  )
}

/**
 * Indicates if an access key is an enterprise access key
 *
 * @param key The access key to inspect. Defaults to `MZM_ACCESS_KEY`
 */
export function isEnterpriseKey(key: string = ACCESS_KEY): boolean {
  return key.startsWith('ste_')
}

/**
 * Returns the active account of an enterprise: `--account` / `MZM_ACCOUNT_ID`, then `mzm set account`
 */
export async function activeAccount(): Promise<string | null> {
  const override = process.env.MZM_ACCOUNT_ID
  if (override) return override
  // an id made up of digits comes back as a number when it was stored with `mzm config set`
  const value = await storage.getOne(ACCOUNT_KEY)
  return value ? String(value) : null
}

/**
 * Returns the account requests should be delegated to. Only enterprise access keys are delegated.
 * A sign in, or an access key of a single account, removes the account chosen with `mzm set account`
 * so a later enterprise access key is not routed to an account picked for an earlier one
 */
export async function delegateAccount(): Promise<string | null> {
  if (!isEnterpriseKey()) {
    // checked first so that requests do not write to the settings on every call
    if (await storage.getOne(ACCOUNT_KEY) !== null) await storage.unset(ACCOUNT_KEY)
    if (process.env.MZM_ACCOUNT_ID) throw InputError.from(
      `${colors.magenta('--account')} and ${colors.magenta('MZM_ACCOUNT_ID')} can only be used with an enterprise`
      + ' access key. The active account is the one your sign in or access key belongs to'
    )
    return null
  }

  const account_id = await activeAccount()
  if (account_id) return account_id

  throw AuthorizationError.from([
    'An enterprise access key requires an active account.'
  , `Run ${colors.magenta('mzm get account')} to find one and ${colors.magenta('mzm set account <id>')},`
  , `or run ${colors.magenta('mzm set account')} to choose one.`
  , `A single command can use ${colors.magenta('--account <id>')}`
  ].join(' '))
}
