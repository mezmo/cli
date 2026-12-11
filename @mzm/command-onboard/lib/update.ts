/**
 * Moves the installed plugins from one copy of the Mezmo agent plugins to a newer one.
 *
 * Most agents get their own copy of the files at install time, and installing again from the new
 * copy refreshes them in place. Others load the plugin from the folder it was installed from,
 * and installing over them changes nothing. Those are removed using the old copy, the only one
 * that knows the folder they point at, then installed from the new one.
 * The old copy is deleted once every agent is installed from the new one
 * @module
 */
import {GenericError} from '@mzm/core/error'
import {agents, bootstrap} from './onboard.ts'
import type {Checkout} from '@mzm/core/resource/types'
import {
  DEFAULT_SOURCE
, fetchRevision
, folderFor
, isCheckout
, latestRevision
, removeCheckout
, type Source
} from './source.ts'
import {shortCommit as short} from '@mzm/core/update/providers'
import * as os from 'node:os'

/** Agents that load the plugin from the folder it was installed from */
const RELOCATING: ReadonlySet<string> = new Set(['claude-code', 'gemini-cli', 'pi'])

type UpdateOptions = {
  /** folder all copies are kept in */
  root: string
  /** Python to run the plugins with */
, python: string
  /** the commit of the copy in use, if there is one */
, current: string | null
  /** records the commit of the copy in use from now on */
, save: (revision: string) => Promise<void>
, source?: Source
}

type UpdateResult = {
  from: string | null
, to: string
  /** false when the copy in use was already the latest */
, changed: boolean
  /** the agents installed again from the new copy */
, reinstalled: Array<string>
}

function failure(message: string, help: string): GenericError {
  return new GenericError(message, {cause: {code: 'EPLUGIN', help}})
}

/**
 * Brings the plugins up to date with the branch they follow
 * @throws {GenericError} when an agent could not be moved to the new copy. The message says what is left to do
 */
export async function update(options: UpdateOptions): Promise<UpdateResult> {
  const {root, python, current, save} = options
  const source = options.source ?? DEFAULT_SOURCE

  const latest = await latestRevision(source)
  const previous_dir = current ? folderFor(root, current) : null
  const has_previous = previous_dir !== null && await isCheckout(previous_dir)

  if (current === latest && has_previous) {
    return {from: current, to: latest, changed: false, reinstalled: []}
  }

  console.log(`Downloading the Mezmo agent plugins ${short(latest)}`)
  const next_dir = await fetchRevision(root, latest, source)

  // nothing can have been installed from a copy that is not there
  if (!has_previous) {
    await save(latest)
    return {from: current, to: latest, changed: true, reinstalled: []}
  }

  const previous: Checkout = {dir: previous_dir, python}
  const next: Checkout = {dir: next_dir, python}

  const statuses = (await agents(previous)).agents
  for (const status of statuses) {
    if (status.installed === null) console.log(`${status.agent}: unable to tell if it is installed (${status.error}). Leaving it as it is`)
  }

  const installed = statuses
    .filter((status) => {
      return status.installed === true
    })
    .map((status) => {
      return status.agent
    })

  const relocating = installed.filter((name) => {
    return RELOCATING.has(name)
  })

  if (relocating.length) {
    console.log(`Removing ${relocating.join(', ')} from ${short(current as string)}: they load the plugin from its folder`)
    const code = await bootstrap(previous, ['uninstall', ...relocating])
    if (code !== 0) {
      // whatever was removed goes back the way it was
      console.log(`Putting ${relocating.join(', ')} back the way they were`)
      await bootstrap(previous, ['install', ...relocating])
      await removeCheckout(next_dir)
      throw failure(
        `Unable to remove ${relocating.join(', ')} from the plugins in use. Nothing was updated`
      , 'The output above says what went wrong. Fix it, then run "mzm onboard update" again'
      )
    }
  }

  // from here on, agents are moving to the new copy
  await save(latest)

  if (installed.length) {
    console.log(`Installing ${installed.join(', ')} from ${short(latest)}`)
    const code = await bootstrap(next, ['install', ...installed])
    if (code !== 0) {
      throw failure(
        `Unable to install every agent from the new plugins ${short(latest)}`
      , [
          'The output above says what went wrong. Fix it, then finish with:'
        , `    mzm onboard install ${installed.join(' ')}`
        , `  The previous plugins are kept in ${previous_dir}. Delete that folder once every agent is installed`
        ].join(os.EOL)
      )
    }
  }

  await removeCheckout(previous_dir)
  return {from: current, to: latest, changed: true, reinstalled: installed}
}
