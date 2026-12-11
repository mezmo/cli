import {MZMCommand} from '@mzm/core'
import {storage} from '@mzm/config'
import {REVISION_KEY, ROOT} from '../lib/checkout.ts'
import {requirePython} from '../lib/python.ts'
import {shortCommit as short} from '@mzm/core/update/providers'
import {update as updatePlugins} from '../lib/update.ts'
import * as os from 'node:os'

const update = new MZMCommand()
  .name('update')
  .description([
    'Download the latest Mezmo agent plugins, and install them again for every agent'
  , 'they are installed for. Claude Code, Gemini CLI and Pi load the plugin from the'
  , 'folder it was installed from, so they are removed and installed again. The previous'
  , 'plugins are deleted once every agent is installed from the new ones.'
  , ''
  , 'This updates the plugins only. To update mzm itself, run "mzm upgrade"'
  ].join(os.EOL))
  .example('Update the plugins', 'mzm onboard update')
  .action(async function () {
    const result = await updatePlugins({
      root: ROOT
    , python: await requirePython()
    , current: (await storage.getOne(REVISION_KEY) as string | null) || null
    , save: async (revision: string) => { await storage.set(REVISION_KEY, revision) }
    })

    if (!result.changed) {
      return console.log(`The Mezmo agent plugins are up to date (${short(result.to)})`)
    }

    const from = result.from ? `from ${short(result.from)} ` : ''
    console.log(`Updated the Mezmo agent plugins ${from}to ${short(result.to)}`)
    if (result.reinstalled.length) console.log(`Installed again for: ${result.reinstalled.join(', ')}`)
  })

export {update}
