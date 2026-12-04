/**
 * Fetches copies of the Mezmo agent plugins (github.com/mezmo/agent-plugins) and keeps them on disk.
 * Each copy lives in its own folder named after the commit it was made from. Some agents load the
 * plugin from that folder, so a new copy is put next to the old one rather than over it.
 * Talking to GitHub is left to the github provider of @mzm/core
 * @module
 */
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import {debuglog} from 'node:util'
import {GenericError} from '@mzm/core/error'
import {
  fetchCommit
, GITHUB_API
, GITHUB_ARCHIVE
, isCommit
, latestCommit
, type GithubSource
} from '@mzm/core/update/providers'

const debug = debuglog('onboard:source')

const FOLDER_PREFIX = 'agent-plugins-'

/** The program the mezmo-governance script runs, relative to the root of a copy */
export const CLI_FILE = path.join('tools', 'mezmo_governance_cli.py')

/** Where copies of the plugins come from */
export type Source = GithubSource

export const DEFAULT_SOURCE: Source = {
  api: GITHUB_API
, archive: GITHUB_ARCHIVE
, repository: 'mezmo/agent-plugins'
, ref: 'main'
}

/**
 * The folder a copy of the plugins made from a commit is kept in
 * @param root - folder all copies are kept in
 * @param revision - the commit the copy was made from
 */
export function folderFor(root: string, revision: string): string {
  return path.join(root, `${FOLDER_PREFIX}${revision}`)
}

/**
 * Determines if a folder holds a complete copy of the plugins
 * @param dir - folder to look in
 */
export async function isCheckout(dir: string): Promise<boolean> {
  try {
    return (await fs.stat(path.join(dir, CLI_FILE))).isFile()
  } catch {
    return false
  }
}

/**
 * Asks GitHub for the commit the followed branch is on
 * @param source - where the plugins come from
 * @param timeout - number of milliseconds to wait for an answer
 * @returns the full commit hash
 * @throws {CommunicationError} when GitHub cannot be reached or does not answer with a commit
 */
export function latestRevision(source: Source = DEFAULT_SOURCE, timeout?: number): Promise<string> {
  return latestCommit(source, timeout)
}

/**
 * Downloads the plugins as they were at a commit, unless that copy is already on disk.
 * The copy only appears in its folder once all of it has been received and unpacked
 * @param root - folder all copies are kept in
 * @param revision - the commit to download
 * @param source - where the plugins come from
 * @param timeout - number of milliseconds allowed for the download
 * @returns the folder holding the copy
 */
export async function fetchRevision(
  root: string
, revision: string
, source: Source = DEFAULT_SOURCE
, timeout?: number
): Promise<string> {
  if (!isCommit(revision)) throw new TypeError(`not a commit: ${revision}`)

  const target = folderFor(root, revision)
  if (await isCheckout(target)) return target

  await fs.mkdir(root, {recursive: true})
  // staged inside root so the final rename does not cross devices
  const staging = await fs.mkdtemp(path.join(root, '.staging-'))
  try {
    const top = await fetchCommit(source, revision, staging, timeout)
    if (!await isCheckout(top)) {
      throw new GenericError('The download does not contain the Mezmo agent plugins', {
        cause: {
          code: 'EPLUGIN'
        , help: `Expected to find ${CLI_FILE} in ${source.repository} at ${revision}`
        }
      })
    }

    // anything left in place is incomplete, or isCheckout would have accepted it
    await fs.rm(target, {recursive: true, force: true})
    await fs.rename(top, target)
    debug('copy of %s ready in %s', revision, target)
    return target
  } finally {
    await Promise.allSettled([fs.rm(staging, {recursive: true, force: true})])
  }
}

/**
 * Deletes a copy of the plugins
 * @param dir - folder holding the copy
 */
export async function removeCheckout(dir: string): Promise<void> {
  await fs.rm(dir, {recursive: true, force: true})
}
