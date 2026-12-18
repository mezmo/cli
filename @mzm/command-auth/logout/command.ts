/**
 * `mzm auth logout`: ends the sign in made with `mzm auth login`
 * @module
 */
import {MZMCommand, colors} from '@mzm/core'
import {session} from '@mzm/core/auth'
import {revoke} from '../lib/revoke.ts'

const logout = new MZMCommand()
  .name('logout')
  .description('Sign out, removing the sign in from this machine and revoking it')
  .example('Sign out:', 'mzm auth logout')
  .action(async function () {
    const previous = await session.clear()
    if (!previous) return console.log('Not signed in')

    // signing out of this machine does not depend on the server being available
    try {
      await revoke(previous)
    } catch (err) {
      console.error(
        `${colors.yellow('warning')}: the sign in was removed from this machine,`
        + ` but could not be revoked. ${(err as Error).message}`
      )
    }
    console.log('Signed out')
  })

export {logout}
