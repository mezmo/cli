import {MZMCommand, ValidationError} from '@mzm/core'
import {checkout} from '../lib/checkout.ts'
import {bootstrap} from '../lib/onboard.ts'
import type {InstallOptions} from '@mzm/core/resource/types'
import * as os from 'node:os'

/**
 * Checks that agents were named, or --all was passed, but not both
 * @param verb - the subcommand, for the message
 */
export function requireAgents(verb: string, agents: Array<string>, all?: boolean): void {
  if (all && agents.length) throw new ValidationError(`Name agents or pass --all, not both`)
  if (!all && !agents.length) {
    throw new ValidationError(`Name at least one agent to ${verb}, or pass --all. "mzm onboard list" shows the names`)
  }
}

const install = new MZMCommand()
  .name('install')
  .description([
    'Install the Mezmo Governance plugin for one or more coding agents. Every session of'
  , 'those agents on this machine asks Mezmo before running a tool. Before a settings file'
  , 'is changed, a backup copy is saved next to it. Run with --dry-run first to see the changes.'
  , ''
  , 'mzm does not store your Mezmo Governance token. Give it to each agent once it is installed'
  ].join(os.EOL))
  .arguments('[agents...:string]')
  .option('--all', 'Install for every agent whose program is on your PATH')
  .option('--dry-run', 'Show the changes without making them')
  .example('See what would change', 'mzm onboard install claude-code --dry-run')
  .example('Install for two agents', 'mzm onboard install claude-code codex')
  .example('Install for every agent on your PATH', 'mzm onboard install --all')
  .action(async function (options: InstallOptions, ...agents: Array<string>) {
    requireAgents('install', agents, options.all)

    const code = await bootstrap(await checkout(), ['install', ...agents], options)
    process.exitCode = code
    if (code !== 0 || options.dryRun) return

    console.error('')
    console.error('mzm did not store your Mezmo Governance token. Give it to each agent:')
    console.error('  Claude Code: run /mezmo:setup governance, which keeps it in the system credential store')
    console.error('  Others: export MEZMO_GOVERNANCE_URL and MEZMO_GOVERNANCE_TOKEN in the shell that starts the agent')
    console.error('Then check the setup with: mzm onboard doctor')
  })

export {install}
