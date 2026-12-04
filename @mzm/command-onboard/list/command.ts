// @ts-nocheck ignore until command sub class types are figured out
import {ResourceCommand, colors} from '@mzm/core'
import {checkout} from '../lib/checkout.ts'
import type {AgentStatus} from '@mzm/core/resource/types'
import {agents} from '../lib/onboard.ts'
import * as os from 'node:os'

function yesNo(value: boolean | null | undefined, missing: string = '-'): string {
  if (value == null) return missing
  return value ? colors.green('yes') : colors.yellow('no')
}

function renderInstalled(value: boolean | null): string {
  return value === null ? colors.red('unknown') : yesNo(value)
}

function renderFailsClosed(value: boolean | null | undefined): string {
  // undefined: the plugin is not installed, so the question does not apply
  return value === undefined ? '-' : yesNo(value, 'n/a')
}

function renderProblems(value: number): string {
  return value ? colors.red(String(value)) : ''
}

/**
 * Column renderers only see a single property, so the values that depend on
 * more than one field of the status are worked out before the table is drawn
 */
function display(status: AgentStatus): Record<string, unknown> {
  return {
    ...status
  , version: status.path ? (status.version ?? '?') : colors.dim('not on PATH')
  , fails_closed: status.installed ? status.fails_closed : undefined
  }
}

const list = new ResourceCommand('agent')
  .name('list')
  .description([
    'List the coding agents the Mezmo plugins support: whether each is on your PATH,'
  , 'whether the plugin is installed for it, and whether it blocks tool calls when'
  , 'Mezmo cannot be reached (fails closed)'
  ].join(os.EOL))
  .pk('agent')
  .column({name: 'AGENT', property: 'agent'})
  .column({name: 'NAME', property: 'name'})
  .column({name: 'VERSION', property: 'version'})
  .column({name: 'INSTALLED', property: 'installed', render: renderInstalled})
  .column({name: 'FAILS CLOSED', property: 'fails_closed', render: renderFailsClosed})
  .column({name: 'PROBLEMS', property: 'problems', render: renderProblems})
  .example('See every agent', 'mzm onboard list')
  .example('Names of the agents with the plugin installed', 'mzm onboard list -o json | jq -r \'.agents[] | select(.installed) | .agent\'')
  .action(async function (options: {output: string, quiet?: boolean}) {
    const document = await agents(await checkout())

    if (options.quiet) {
      return console.log(document.agents.map((status) => status.agent).join(' '))
    }

    if (options.output === 'json' || options.output === 'yaml') {
      return console.log(this.render(document, options.output))
    }

    console.log(this.render(document.agents.map(display), options.output))

    const broken = document.agents.filter((status) => {
      return status.installed && status.problems
    })
    if (broken.length) {
      const statuses = []
      for (status of broken) statuses.push(status.agent)
      console.error(`\nSee the problems with: mzm onboard doctor ${statuses.join(' ')}`)
    }
  })

export {list}
