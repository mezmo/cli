/**
 * The auth command group: signs the CLI in to Mezmo through the browser
 * @module
 */
import {MZMCommand} from '@mzm/core'
import {login as LoginCommand} from './login/command.ts'
import {logout as LogoutCommand} from './logout/command.ts'
import {status as StatusCommand} from './status/command.ts'

const auth = new MZMCommand()
  .name('auth')
  .description('Sign in to Mezmo through the browser, instead of setting MZM_ACCESS_KEY')
  .action(function () {
    this.showHelp()
  })
  .command('login', LoginCommand)
  .command('logout', LogoutCommand)
  .command('status', StatusCommand)

export {auth as AuthCommand}
