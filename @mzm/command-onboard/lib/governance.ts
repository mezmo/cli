/**
 * Runs the mezmo-governance program from a copy of the Mezmo agent plugins.
 * Its output is written for people and is passed through as it is
 * @module
 */
import * as path from 'node:path'
import {debuglog} from 'node:util'
import {GenericError} from '@mzm/core/error'
import {CLI_FILE} from './source.ts'

const debug = debuglog('onboard:governance')

/** A copy of the plugins, and the Python to run it with */
export type Checkout = {
  dir: string
, python: string
}

/** One entry of `mezmo-governance agents --json` */
export type AgentStatus = {
  agent: string
, name: string
, binary: string
, path: string | null
, version: string | null
, installed: boolean | null
, installed_at: string | null
, fails_closed: boolean | null
, problems: number
, error: string | null
}

/** The document `mezmo-governance agents --json` prints */
export type AgentsDocument = {
  schema: number
, agents: Array<AgentStatus>
}

function argv(checkout: Checkout, args: ReadonlyArray<string>): Array<string> {
  return [checkout.python, path.join(checkout.dir, CLI_FILE), ...args]
}

/**
 * Runs mezmo-governance with the terminal handed to it
 * @param checkout - the copy to run
 * @param args - the subcommand and its arguments
 * @returns its exit code
 */
export async function run(checkout: Checkout, args: ReadonlyArray<string>): Promise<number> {
  debug('running %o', args)
  const child = Bun.spawn(argv(checkout, args), {
    // the agents' own commands run from here. Keeps them away from project settings in the user's folder
    cwd: checkout.dir
  , env: process.env
  , stdin: 'inherit'
  , stdout: 'inherit'
  , stderr: 'inherit'
  })
  const code = await child.exited
  debug('exited %o', {code, signal: child.signalCode})
  return code
}

/**
 * Asks mezmo-governance what it knows about each agent
 * @param checkout - the copy to ask
 * @throws {GenericError} when the copy cannot answer
 */
export async function agents(checkout: Checkout): Promise<AgentsDocument> {
  const child = Bun.spawn(argv(checkout, ['agents', '--json']), {
    cwd: checkout.dir
  , env: process.env
  , stdin: 'ignore'
  , stdout: 'pipe'
  , stderr: 'pipe'
  })
  const [code, stdout, stderr] = await Promise.all([
    child.exited
  , new Response(child.stdout).text()
  , new Response(child.stderr).text()
  ])

  try {
    if (code !== 0) throw new Error(`exited with code ${code}`)
    const document = JSON.parse(stdout) as AgentsDocument
    if (document.schema !== 1 || !Array.isArray(document.agents)) {
      throw new Error(`unknown schema ${document.schema}`)
    }
    return document
  } catch (err) {
    debug('agents --json failed: %O\n%s', err, stderr)
    throw new GenericError('Unable to read the state of the agents from the Mezmo agent plugins', {
      cause: {
        code: 'EPLUGIN'
      , help: 'This copy of the plugins may not match this version of mzm. Run "mzm onboard update", then try again'
      , reason: stderr.trim() || err
      }
    })
  }
}
