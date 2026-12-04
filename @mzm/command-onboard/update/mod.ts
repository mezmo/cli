import {MZMCommand} from '@mzm/core'
import {ROOT, currentRevision, notify, saveRevision} from '../lib/checkout.ts'
import {requirePython} from '../lib/python.ts'
import {short} from '../lib/source.ts'
import {update as updatePlugins} from '../lib/update.ts'

const update = new MZMCommand()
  .name('update')
  .description([
    'Download the latest Mezmo agent plugins, and install them again for every agent'
  , 'they are installed for. Claude Code, Gemini CLI and Pi load the plugin from the'
  , 'folder it was installed from, so they are removed and installed again. The previous'
  , 'plugins are deleted once every agent is installed from the new ones.'
  , ''
  , 'This updates the plugins only. To update mzm itself, run "mzm upgrade"'
  ].join('\n'))
  .example('Update the plugins', 'mzm onboard update')
  .action(async function () {
    const result = await updatePlugins({
      root: ROOT
    , python: await requirePython()
    , current: await currentRevision()
    , save: saveRevision
    , notify: notify
    })

    if (!result.changed) {
      return console.log(`The Mezmo agent plugins are up to date (${short(result.to)})`)
    }

    const from = result.from ? `from ${short(result.from)} ` : ''
    console.log(`Updated the Mezmo agent plugins ${from}to ${short(result.to)}`)
    if (result.reinstalled.length) console.log(`Installed again for: ${result.reinstalled.join(', ')}`)
  })

export {update}
