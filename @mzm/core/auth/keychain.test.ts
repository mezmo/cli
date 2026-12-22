import {test, afterEach, spyOn, mock} from 'bun:test'
import {assertEquals, assertNotEquals, assertRejects, assertStringIncludes} from '@std/assert'
import {GenericError} from '../error.ts'
import {SERVICE, createKeychain, sessionEntry} from './keychain.ts'
import {secrets} from 'bun'

// The system keychain is not available everywhere the tests run, such as linux machines
// without libsecret. Bun.secrets is replaced with spies, so these only cover how it is called
const entry = {service: 'com.mezmo.mzm.test', name: 'session'}

afterEach(() => {
  mock.restore()
})

test('sessionEntry - an entry of its own for each config directory', () => {
  const first = sessionEntry('/home/one/.config/mezmo')
  assertEquals(first.service, SERVICE)
  assertEquals(first, sessionEntry('/home/one/.config/mezmo'), 'the same directory gets the same entry')
  assertNotEquals(first.name, sessionEntry('/home/two/.config/mezmo').name)
})

test('keychain - reads, writes and removes the entry', async () => {
  const get = spyOn(secrets, 'get').mockResolvedValue('stored')
  const set = spyOn(secrets, 'set').mockResolvedValue(undefined)
  const remove = spyOn(secrets, 'delete').mockResolvedValue(true)
  const keychain = createKeychain(entry)

  assertEquals(await keychain.get(), 'stored')
  await keychain.set('next')
  await keychain.clear()

  assertEquals(get.mock.calls, [[entry]])
  assertEquals(set.mock.calls, [[{...entry, value: 'next'}]])
  assertEquals(remove.mock.calls, [[entry]])
})

test('keychain - a missing entry reads as null', async () => {
  spyOn(secrets, 'get').mockResolvedValue(null)
  assertEquals(await createKeychain(entry).get(), null)
})

test('keychain - a keychain that can not be used says what to do instead', async () => {
  const failure = new Error('libsecret not available')
  spyOn(secrets, 'get').mockRejectedValue(failure)
  spyOn(secrets, 'set').mockRejectedValue(failure)
  spyOn(secrets, 'delete').mockRejectedValue(failure)
  const keychain = createKeychain(entry)

  for (const [action, call] of [
    ['read from', () => keychain.get()]
  , ['write to', () => keychain.set('value')]
  , ['remove from', () => keychain.clear()]
  ] as const) {
    const err = await assertRejects(call, GenericError, `Unable to ${action} the system keychain`)
    assertStringIncludes((err.cause as {help: string}).help, 'MZM_ACCESS_KEY')
  }
})
