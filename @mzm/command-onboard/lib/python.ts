/**
 * Finds a copy of Python the Mezmo agent plugins can run with.
 * Looks in the same places, in the same order, as the mezmo-governance script
 * @module
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import {debuglog} from 'node:util'
import {GenericError} from '@mzm/core/error'
import {os} from '@mzm/core/platform'

const debug = debuglog('onboard:python')

const VERSION_CHECK = 'import sys; sys.exit(sys.version_info < (3, 9))'
const CHECK_TIMEOUT = 1000 * 10

/** Places to look for Python, in the order they are tried */
export const CANDIDATES: ReadonlyArray<string> = [
  'python3'
, 'python3.14'
, 'python3.13'
, 'python3.12'
, 'python3.11'
, 'python3.10'
, 'python3.9'
, '/opt/homebrew/bin/python3'
, '/usr/local/bin/python3'
  // the name the python.org installer uses on windows
, 'python'
]

type FindOptions = {
  candidates?: ReadonlyArray<string>
  /** the search path to use in place of the PATH environment variable */
, PATH?: string
}

function resolve(candidate: string, PATH?: string): string | null {
  if (path.isAbsolute(candidate)) return fs.existsSync(candidate) ? candidate : null
  return Bun.which(candidate, PATH === undefined ? undefined : {PATH})
}

async function isSupported(python: string): Promise<boolean> {
  try {
    const child = Bun.spawn([python, '-c', VERSION_CHECK], {
      stdin: 'ignore'
    , stdout: 'ignore'
    , stderr: 'ignore'
    , timeout: CHECK_TIMEOUT
    })
    return (await child.exited) === 0
  } catch (err) {
    debug('unable to run %s: %O', python, err)
    return false
  }
}

/**
 * Looks for Python 3.9 or later
 * @returns the location of the first one found, or null when there is none
 */
export async function findPython(options: FindOptions = {}): Promise<string | null> {
  const candidates = options.candidates ?? CANDIDATES
  for (const candidate of candidates) {
    const found = resolve(candidate, options.PATH)
    if (!found) continue
    if (await isSupported(found)) {
      debug('using %s', found)
      return found
    }
    debug('%s is older than 3.9', found)
  }
  return null
}

/**
 * How to install Python on an operating system
 * @param platform - operating system name, as @mzm/core/platform names it
 */
export function installHelp(platform: string = os): string {
  switch (platform) {
    case 'darwin': return 'Install it with "brew install python", or from https://www.python.org/downloads/'
    case 'windows': return 'Install it with "winget install Python.Python.3.12", or from https://www.python.org/downloads/'
    default: return 'Install python3 with your package manager, such as "sudo apt install python3" or "sudo dnf install python3"'
  }
}

/**
 * Looks for Python 3.9 or later
 * @returns the location of the first one found
 * @throws {GenericError} saying how to install it when there is none
 */
export async function requirePython(): Promise<string> {
  const python = await findPython()
  if (python) return python
  throw new GenericError('The Mezmo agent plugins need Python 3.9 or later, and none was found', {
    cause: {
      code: 'ENOPYTHON'
    , help: installHelp()
    }
  })
}
