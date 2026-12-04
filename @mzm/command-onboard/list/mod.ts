import {MZMCommand, EnumType, Table, colors, yaml} from '@mzm/core'
import type {RowType} from '@mzm/core'
import {checkout} from '../lib/checkout.ts'
import {agents, type AgentStatus} from '../lib/governance.ts'

const ListFormat = new EnumType(['table', 'json', 'yaml'])

function yesNo(value: boolean | null, missing: string = '-'): string {
  if (value === null) return missing
  return value ? colors.green('yes') : colors.yellow('no')
}

function row(status: AgentStatus): RowType {
  const version = status.path
    ? (status.version ?? '?')
    : colors.dim('not on PATH')
  const installed = status.installed === null
    ? colors.red('unknown')
    : yesNo(status.installed)

  return [
    status.agent
  , status.name
  , version
  , installed
  , status.installed ? yesNo(status.fails_closed, 'n/a') : '-'
  , status.problems ? colors.red(String(status.problems)) : ''
  ]
}

const list = new MZMCommand()
  .name('list')
  .description([
    'List the coding agents the Mezmo plugins support: whether each is on your PATH,'
  , 'whether the plugin is installed for it, and whether it blocks tool calls when'
  , 'Mezmo cannot be reached (fails closed)'
  ].join('\n'))
  .type('format', ListFormat)
  .option('-o, --output <format:format>', 'Output format', {default: 'table'})
  .example('See every agent', 'mzm onboard list')
  .example('Names of the agents with the plugin installed', 'mzm onboard list -o json | jq -r \'.agents[] | select(.installed) | .agent\'')
  .action(async function (options: {output: string}) {
    const document = await agents(await checkout())

    switch (options.output) {
      case 'json': return console.log(JSON.stringify(document, null, 2))
      case 'yaml': return console.log(yaml.stringify(document))
    }

    new Table()
      .header(['AGENT', 'NAME', 'VERSION', 'INSTALLED', 'FAILS CLOSED', 'PROBLEMS'])
      .body(document.agents.map(row))
      .padding(4)
      .render()

    const broken = document.agents.filter((status) => {
      return status.installed && status.problems
    })
    if (broken.length) {
      console.error(`\nSee the problems with: mzm onboard doctor ${broken.map((status) => status.agent).join(' ')}`)
    }
  })

export {list}
