/**
 * The onboard command group: installs the Mezmo agent plugins (github.com/mezmo/agent-plugins)
 * for the coding agents on this machine, by handing off to the mezmo-governance program they ship with
 * @module
 */
import {MZMCommand} from '@mzm/core'
import {list as ListCommand} from './list/mod.ts'
import {install as InstallCommand} from './install/mod.ts'
import {uninstall as UninstallCommand} from './uninstall/mod.ts'
import {doctor as DoctorCommand} from './doctor/mod.ts'
import {update as UpdateCommand} from './update/mod.ts'

const onboard = new MZMCommand()
  .name('onboard')
  .description([
    'Install the Mezmo Governance plugins for your coding agents, such as Claude Code, Codex'
  , 'and Cursor. Once installed, an agent asks Mezmo before it runs a tool. Needs Python 3.9 or later'
  ].join('\n'))
  .action(function () {
    this.showHelp()
  })
  .command('list', ListCommand)
  .command('install', InstallCommand)
  .command('uninstall', UninstallCommand)
  .command('doctor', DoctorCommand)
  .command('update', UpdateCommand)

export {onboard as OnboardCommand}
