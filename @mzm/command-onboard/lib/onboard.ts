/**
 * Runs the mezmo-governance program from a copy of the Mezmo agent plugins.
 * Its output is written for people and is passed through as it is
 * @module
 */
import * as path from 'node:path'
import {debuglog} from 'node:util'
import {GenericError} from '@mzm/core/error'
import type {AgentsDocument, Checkout, InstallOptions} from '@mzm/core/resource/types'
import {CLI_FILE} from './source.ts'
import {spawn as bunSpawn} from 'bun'

const debug = debuglog('onboard:governance')

type Stdio = 'inherit' | 'pipe' | 'ignore'

/**
 * Starts mezmo-governance from the root of the copy
 * @param checkout - the copy to run
 * @param args - the subcommand and its arguments
 * @param stdin - where its input comes from
 * @param output - where its output and errors go
 * @throws {GenericError} when the program cannot be started
 */
function spawn<Out extends Stdio>(
  checkout: Checkout
, args: ReadonlyArray<string>
, stdin: Stdio
, output: Out
) {
  const cmd = [checkout.python, path.join(checkout.dir, CLI_FILE), ...args]
  try {
    return bunSpawn(cmd, {
      // the agents' own commands run from here. Keeps them away from project settings in the user's folder
      cwd: checkout.dir
    , env: process.env
    , stdin: stdin
    , stdout: output
    , stderr: output
    })
  } catch (err) {
    debug('unable to start %o: %O', cmd, err)
    throw new GenericError('Unable to start the Mezmo agent plugins', {
      cause: {
        code: 'EPLUGIN'
      , help: `Check that ${checkout.python} still exists and runs, then run "mzm onboard update" and try again`
      , reason: err
      }
    })
  }
}

/**
 * Runs mezmo-governance with the terminal handed to it
 * @param checkout - the copy to run
 * @param args - the subcommand and its arguments
 * @param options - command flags passed on as --all and --dry-run
 * @returns its exit code
 * @throws {GenericError} when the program cannot be started
 */
export async function bootstrap(
  checkout: Checkout
, args: ReadonlyArray<string>
, options: InstallOptions = {}
): Promise<number> {
  const full_args = [...args]
  if (options.all) full_args.push('--all')
  if (options.dryRun) full_args.push('--dry-run')

  debug('running %o', full_args)
  const child = spawn(checkout, full_args, 'inherit', 'inherit')
  const code = await child.exited
  debug('exited %o', {code, signal: child.signalCode})
  return code
}

/**
 * Asks mezmo-governance what it knows about each agent
 * @param checkout - the copy to ask
 * @throws {GenericError} when the copy cannot be started or cannot answer
 */
export async function agents(checkout: Checkout): Promise<AgentsDocument> {
  const child = spawn(checkout, ['agents', '--json'], 'ignore', 'pipe')
  let stderr = ''

  try {
    const [code, stdout, errors] = await Promise.all([
      child.exited
    , new Response(child.stdout).text()
    , new Response(child.stderr).text()
    ])
    stderr = errors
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
