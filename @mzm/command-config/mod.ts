import * as os from 'node:os'
import {MZMCommand} from '@mzm/core'
import {set as SetCommand} from './set/mod.ts'
import {get as GetCommand} from './get/mod.ts'

const config = new MZMCommand()
  .name('config')
  .description([
    'Manage the the configuration the mzm command'
  , ''
  , 'Any setting can be overridden for a single run with an environment variable named after'
  , 'its key: upper case, with the dots replaced by underscores and prefixed with MZM_CONF_.'
  , 'For example, MZM_CONF_CORE_HOST_API overrides core.host.api'
  ].join(os.EOL))
  .alias('cfg')
  .action(function () {
    this.showHelp()
  })
  .command('get', GetCommand)
  .command('set', SetCommand)

export {config as ConfigCommand}
