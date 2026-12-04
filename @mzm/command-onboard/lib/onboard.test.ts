import {test} from 'bun:test'
import * as os from 'node:os'
import * as path from 'node:path'
import {assertEquals, assertRejects} from '@std/assert'
import {GenericError} from '@mzm/core/error'
import {agents, bootstrap} from './onboard.ts'

const missing = {
  dir: os.tmpdir()
, python: path.join(os.tmpdir(), 'mzm-no-such-python')
}

test('bootstrap - a python that cannot start is reported as EPLUGIN', async () => {
  const err = await assertRejects(() => bootstrap(missing, ['doctor']), GenericError)
  assertEquals(err.error_code, 'EPLUGIN')
})

test('agents - a python that cannot start is reported as EPLUGIN', async () => {
  const err = await assertRejects(() => agents(missing), GenericError)
  assertEquals(err.error_code, 'EPLUGIN')
})
