import {MZMCommand, EnumType} from '@mzm/core'
import {checkout} from '../lib/checkout.ts'
import {bootstrap} from '../lib/onboard.ts'
import * as os from 'node:os'

const DoctorFormat = new EnumType(['text', 'json'])

type DoctorOptions = {
  probe?: boolean
, output: string
}

const doctor = new MZMCommand()
  .name('doctor')
  .description([
    'Check the Mezmo Governance settings, that Mezmo can be reached, and the plugin of each'
  , 'agent. Each check says how to fix what it finds. Exits 1 when a check fails.'
  , ''
  , 'The settings are read from MEZMO_GOVERNANCE_URL and MEZMO_GOVERNANCE_TOKEN, so export'
  , 'them in this shell first'
  ].join(os.EOL))
  .arguments('[agents...:string]')
  .type('format', DoctorFormat)
  .option('--probe', 'Send Mezmo one test call to check that the token belongs to an agent')
  .option('-o, --output <format:format>', 'Output format', {default: 'text'})
  .example('Check everything', 'mzm onboard doctor')
  .example('Check one agent, and the token', 'mzm onboard doctor claude-code --probe')
  .example('Only the failed checks', 'mzm onboard doctor -o json | jq \'.checks[] | select(.status == "fail")\'')
  .action(async function (options: DoctorOptions, ...agents: Array<string>) {
    const args = ['doctor', ...agents]
    if (options.probe) args.push('--probe')
    if (options.output === 'json') args.push('--json')
    const checkout_result = await checkout()  
    process.exitCode = await bootstrap(checkout_result, args)
  })

export {doctor}
