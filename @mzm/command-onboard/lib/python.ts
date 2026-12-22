/**
 * Finds a copy of Python the Mezmo agent plugins can run with.
 * Looks up python3, then python, on the search path
 * @module
 */
import {debuglog} from 'node:util'
import {GenericError} from '@mzm/core/error'
import {os} from '@mzm/core/platform'
import {spawn, which} from 'bun'

const debug = debuglog('onboard:python')

const VERSION_CHECK = 'import sys; sys.exit(sys.version_info < (3, 9))'
const CHECK_TIMEOUT = 1000 * 10

/** Names to look up on the search path, in the order they are tried */
const NAMES: ReadonlyArray<string> = [
  'python3'
  // the name the python.org installer uses on windows
, 'python'
]

type FindOptions = {
  names?: ReadonlyArray<string>
  /** the search path to use in place of the PATH environment variable */
, PATH?: string
}

async function isSupported(python: string): Promise<boolean> {
  try {
    const child = spawn([python, '-c', VERSION_CHECK], {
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
  const names = options.names ?? NAMES
  const search = options.PATH === undefined ? undefined : {PATH: options.PATH}
  for (const name of names) {
    const found = which(name, search)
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
