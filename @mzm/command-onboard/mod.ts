/**
 * The onboard command group: installs the Mezmo agent plugins (github.com/mezmo/agent-plugins)
 * for the coding agents on this machine, by handing off to the mezmo-governance program they ship with
 * @module
 */
import {MZMCommand} from '@mzm/core'
import {list as ListCommand} from './list/command.ts'
import {install as InstallCommand} from './install/command.ts'
import {uninstall as UninstallCommand} from './uninstall/command.ts'
import {doctor as DoctorCommand} from './doctor/command.ts'
import {update as UpdateCommand} from './update/command.ts'
import * as os from 'node:os'

const onboard = new MZMCommand()
  .name('onboard')
  .description([
    'Install the Mezmo Governance plugins for your coding agents, such as Claude Code, Codex'
  , 'and Cursor. Once installed, an agent asks Mezmo before it runs a tool. Needs Python 3.9 or later'
  ].join(os.EOL))
  .action(function () {
    this.showHelp()
  })
  .command('list', ListCommand)
  .command('install', InstallCommand)
  .command('uninstall', UninstallCommand)
  .command('doctor', DoctorCommand)
  .command('update', UpdateCommand)

export {onboard as OnboardCommand}
