/**
 * Keeps track of the copy of the Mezmo agent plugins mzm runs, by the commit it was made from
 * @module
 */
import * as path from 'node:path'
import {storage, config_dir} from '@mzm/config'
import {requirePython} from './python.ts'
import {fetchRevision, folderFor, isCheckout, latestRevision, short} from './source.ts'
import type {Checkout} from './governance.ts'

/** configuration key holding the commit of the copy in use */
export const REVISION_KEY = 'onboard.revision'

/** folder all copies are kept in */
export const ROOT: string = path.join(config_dir, 'onboard')

/** Writes a message for people to stderr, leaving stdout to the plugins */
export function notify(message: string): void {
  console.error(message)
}

/** The commit of the copy in use, if there is one */
export async function currentRevision(): Promise<string | null> {
  return (await storage.getOne(REVISION_KEY) as string | null) || null
}

/** Records the commit of the copy in use */
export async function saveRevision(revision: string): Promise<void> {
  await storage.set(REVISION_KEY, revision)
}

/**
 * The copy of the plugins to run, downloading it when it is missing.
 * A copy that was in use and has since been deleted is downloaded again at the same commit,
 * as some agents load the plugin from its folder
 * @throws when there is no Python to run it with, or it cannot be downloaded
 */
export async function checkout(): Promise<Checkout> {
  // checked first so nothing is downloaded that cannot be run
  const python = await requirePython()

  const current = await currentRevision()
  if (current && await isCheckout(folderFor(ROOT, current))) {
    return {dir: folderFor(ROOT, current), python}
  }

  const revision = current ?? await latestRevision()
  notify(`Downloading the Mezmo agent plugins ${short(revision)}`)
  const dir = await fetchRevision(ROOT, revision)
  await saveRevision(revision)
  return {dir, python}
}
