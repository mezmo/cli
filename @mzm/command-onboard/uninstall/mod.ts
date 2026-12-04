import {MZMCommand} from '@mzm/core'
import {checkout} from '../lib/checkout.ts'
import {run} from '../lib/governance.ts'
import {changeArgs, requireAgents} from '../install/mod.ts'

const uninstall = new MZMCommand()
  .name('uninstall')
  .description([
    'Remove the Mezmo Governance plugin from one or more coding agents. Only what'
  , 'install added is removed, and a backup copy of each settings file is saved first.'
  , 'Run with --dry-run first to see the changes'
  ].join('\n'))
  .arguments('[agents...:string]')
  .option('--all', 'Remove it from every agent it is installed for')
  .option('--dry-run', 'Show the changes without making them')
  .example('See what would change', 'mzm onboard uninstall codex --dry-run')
  .example('Remove it from every agent', 'mzm onboard uninstall --all')
  .action(async function (options: {all?: boolean, dryRun?: boolean}, ...agents: Array<string>) {
    requireAgents('uninstall', agents, options.all)
    process.exitCode = await run(await checkout(), changeArgs('uninstall', agents, options))
  })

export {uninstall}
