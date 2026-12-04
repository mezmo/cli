/**
 * Fetches copies of the Mezmo agent plugins (github.com/mezmo/agent-plugins) and keeps them on disk.
 * Each copy lives in its own folder named after the commit it was made from. Some agents load the
 * plugin from that folder, so a new copy is put next to the old one rather than over it
 * @module
 */
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import {debuglog} from 'node:util'
import {CommunicationError, GenericError} from '@mzm/core/error'
import {download} from '@mzm/core/update/download'

const debug = debuglog('onboard:source')

const DEFAULT_TIMEOUT = 1000 * 60 * 2
const REVISION_EXP = /^[0-9a-f]{40}$/
const FOLDER_PREFIX = 'agent-plugins-'

/** The program the mezmo-governance script runs, relative to the root of a copy */
export const CLI_FILE = path.join('tools', 'mezmo_governance_cli.py')

/** Where copies of the plugins come from */
export type Source = {
  /** base url of the github api */
  api: string
  /** base url archives of a commit are downloaded from */
, archive: string
  /** owner/name of the repository */
, repository: string
  /** the branch followed for new versions */
, ref: string
}

export const DEFAULT_SOURCE: Source = {
  api: 'https://api.github.com'
, archive: 'https://codeload.github.com'
, repository: 'mezmo/agent-plugins'
, ref: 'main'
}

function unreachable(what: string, reason: unknown): CommunicationError {
  return new CommunicationError(0, `Unable to reach GitHub to ${what}`, {
    cause: {
      code: 'ECOMM'
    , help: 'Check your network connection, then try again'
    , reason: reason
    }
  })
}

/**
 * The first 7 characters of a commit, as git shows it
 * @param revision - a full commit hash
 */
export function short(revision: string): string {
  return revision.slice(0, 7)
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
export async function latestRevision(
  source: Source = DEFAULT_SOURCE
, timeout: number = DEFAULT_TIMEOUT
): Promise<string> {
  const url = new URL(`/repos/${source.repository}/commits/${encodeURIComponent(source.ref)}`, source.api)
  debug('looking up %s', url.href)

  let response: Response
  try {
    response = await fetch(url, {
      headers: {accept: 'application/vnd.github.sha'}
    , signal: AbortSignal.timeout(timeout)
    })
  } catch (err) {
    throw unreachable('look for a new version of the Mezmo agent plugins', err)
  }

  const body = (await response.text()).trim()
  if (response.status === 200 && REVISION_EXP.test(body)) return body

  debug('unexpected answer %d %s', response.status, body.slice(0, 200))
  const limited = response.status === 403 || response.status === 429
  throw new CommunicationError(
    response.status
  , `GitHub answered ${response.status} when asked for the latest Mezmo agent plugins`
  , {
      cause: {
        code: 'ECOMM'
      , help: limited
          ? 'GitHub limits how often it can be asked without signing in. Wait a few minutes, then try again'
          : `Check that https://github.com/${source.repository} can be opened, then try again`
      }
    }
  )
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
, timeout: number = DEFAULT_TIMEOUT
): Promise<string> {
  if (!REVISION_EXP.test(revision)) throw new TypeError(`not a commit: ${revision}`)

  const target = folderFor(root, revision)
  if (await isCheckout(target)) return target

  await fs.mkdir(root, {recursive: true})
  // staged inside root so the final rename does not cross devices
  const staging = await fs.mkdtemp(path.join(root, '.staging-'))
  try {
    const archive = path.join(staging, 'plugins.tar.gz')
    const url = new URL(`/${source.repository}/tar.gz/${revision}`, source.archive)
    debug('downloading %s', url.href)
    try {
      await download(url.href, archive, timeout)
    } catch (err) {
      if (err instanceof CommunicationError) throw err
      throw unreachable('download the Mezmo agent plugins', err)
    }

    const unpacked = path.join(staging, 'files')
    await new Bun.Archive(await Bun.file(archive).bytes()).extract(unpacked)

    // github puts everything under a single <repository>-<commit> folder
    const entries = await fs.readdir(unpacked)
    const top = entries.length === 1 ? path.join(unpacked, entries[0] as string) : unpacked
    if (!await isCheckout(top)) {
      throw new GenericError('The download does not contain the Mezmo agent plugins', {
        cause: {
          code: 'EPLUGIN'
        , help: `Expected to find ${CLI_FILE} in ${url.href}`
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
