/**
 * Opens urls in the browser of the user
 *
 * @module
 */
import {os} from '@mzm/core/platform'
import {sleep, spawn} from 'bun'

/** Some launchers keep running for as long as the browser does. One that has not failed by now worked */
const LAUNCH_TIMEOUT_MS: number = 2000

function command(url: string): Array<string> {
  switch (os) {
    case 'darwin': return ['open', url]
    // `cmd /c start` would split the url at each `&`
    case 'windows': return ['rundll32', 'url.dll,FileProtocolHandler', url]
    default: return ['xdg-open', url]
  }
}

/**
 * Opens a url in the default browser
 *
 * @param url The url to open
 * @returns false when no browser could be started
 */
export async function openBrowser(url: string): Promise<boolean> {
  try {
    const child = spawn(command(url), {stdin: 'ignore', stdout: 'ignore', stderr: 'ignore'})
    child.unref()
    const code = await Promise.race([child.exited, sleep(LAUNCH_TIMEOUT_MS)])
    return !code
  } catch {
    return false
  }
}
