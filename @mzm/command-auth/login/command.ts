/**
 * `mzm auth login`: signs in to Mezmo through the browser
 * @module
 */
import {EOL} from 'node:os'
import {debuglog} from 'node:util'
import {MZMCommand, colors} from '@mzm/core'
import {oauth, openBrowser, resolveHost, revoke, session, signIn, type Session} from '@mzm/core/auth'
import {AuthorizationError, CommunicationError, InputError} from '@mzm/core/error'
import {info} from '@mzm/core/release'
import {ACCESS_KEY} from '@mzm/core/resource/auth'

const debug = debuglog('core:command:auth:login')

type LoginOptions = {
  host?: string
, browser: boolean
}

function explain(err: unknown): unknown {
  if (!(err instanceof oauth.OAuthError)) return err
  switch (err.code) {
    case 'invalid_host': return InputError.from(err.message)
    case 'access_denied': return AuthorizationError.from('The sign in was cancelled, or access was denied')
    case 'timeout': return AuthorizationError.from(
      `The sign in was not finished in time. Run ${colors.magenta('mzm auth login')} to try again`
    )
    case 'unreachable': return CommunicationError.from(err.message, {status: err.status})
  }
  return AuthorizationError.from(`The sign in failed. ${err.message}`)
}

async function email(current: Session): Promise<string | null> {
  try {
    const discovery = await oauth.discover(current.host, current.client_id)
    const claims = await oauth.userinfo(discovery, current.access_token)
    return claims.email || null
  } catch (err) {
    debug('unable to read who signed in: %O', err)
    return null
  }
}

const login = new MZMCommand()
  .name('login')
  .description([
    'Sign in to Mezmo through your browser. You choose the account to use while signing in.'
  , 'To use another account, sign in again. You stay signed in for as long as you use the CLI at least'
  , 'once every two weeks. MZM_ACCESS_KEY is used instead of the sign in when it is set'
  ].join(EOL))
  .option('--host <url:string>', 'Sign in host. Defaults to MZM_AUTH_HOST, then the core.host.auth setting')
  .option('--no-browser', 'Print the sign in url instead of opening a browser. It has to be opened on this machine')
  .env('MZM_AUTH_HOST=<url:string>', 'Sign in host to use when --host is not given', {prefix: 'MZM_AUTH_'})
  .example('Sign in:', 'mzm auth login')
  .example('Choose which browser to sign in with:', 'mzm auth login --no-browser')
  .action(async function (options: LoginOptions) {
    let current: Session
    try {
      current = await signIn({
        host: await resolveHost(options.host)
      , version: info().version
      , async visit(url: string): Promise<void> {
          const opened = options.browser && await openBrowser(url)
          console.error(opened
            ? 'Finish signing in with your browser. If it did not open, visit:'
            : 'Open this url in a browser on this machine to sign in:'
          )
          console.error(`${EOL}${colors.cyan(url)}${EOL}`)
        }
      })
    } catch (err) {
      throw explain(err)
    }

    let previous: Session | null
    try {
      previous = await session.load()
      await session.save(current)
    } catch (err) {
      // a sign in that can not be kept is not left active on the server
      await revoke(current).catch((revoke_err: unknown) => {
        debug('unable to revoke the sign in that could not be stored: %O', revoke_err)
      })
      throw err
    }

    // signing in to the same account replaces the last sign in on the server. Another account does not
    if (previous) await revoke(previous).catch((err: unknown) => {
      debug('unable to revoke the previous sign in: %O', err)
    })

    const who = await email(current)
    console.log(who ? `Signed in as ${colors.bold(who)}` : 'Signed in')
    if (ACCESS_KEY) console.error(
      `${colors.yellow('warning')}: ${colors.magenta('MZM_ACCESS_KEY')} is set and is used instead of this sign in.`
      + ' Unset it to use the sign in'
    )
  })

export {login}
