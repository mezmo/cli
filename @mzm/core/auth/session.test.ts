import {test, beforeEach, afterEach, mock, spyOn} from 'bun:test'
import {secrets} from 'bun'
import {assert, assertEquals, assertRejects, assertStringIncludes} from '@std/assert'
import {GenericError} from '../error.ts'
import {start, type AuthServer} from '../test/fixtures/auth-server.ts'
import * as oauth from './oauth.ts'
import {SessionExpiredError, createSessionManager, needsRefresh, toSession} from './session.ts'
import type {Session, SessionManager} from './session.ts'

type Entry = {service: string, name: string}

const CONFIG_DIR: string = '/home/one/.config/mezmo'
// changing the name of the entry signs everybody out
const ENTRY_KEY: string = 'com.mezmo.mzm/session.2a08879cd9dca9ce'

let keychain: Map<string, string>
let server: AuthServer

/**
 * Stands in for the system keychain, which is not available everywhere the tests run, such as
 * linux machines without libsecret
 */
function memoryKeychain(): Map<string, string> {
  const entries = new Map<string, string>()
  const key = (entry: Entry) => `${entry.service}/${entry.name}`
  spyOn(secrets, 'get').mockImplementation(async (entry: Entry) => entries.get(key(entry)) ?? null)
  spyOn(secrets, 'set').mockImplementation(async (entry: Entry & {value: string}) => {
    entries.set(key(entry), entry.value)
  })
  spyOn(secrets, 'delete').mockImplementation(async (entry: Entry) => entries.delete(key(entry)))
  return entries
}

// every manager stands in for another process. They only share the keychain
function open(config_dir: string = CONFIG_DIR): SessionManager {
  return createSessionManager(config_dir)
}

async function signIn(): Promise<Session> {
  const redirect_uri = 'http://127.0.0.1:1/callback'
  const config = await oauth.register(server.url, redirect_uri, '1.0.0')
  const checks = oauth.createChecks()
  const res = await fetch(await oauth.authorizeUrl(config, redirect_uri, checks), {redirect: 'manual'})
  const callback = new URL(res.headers.get('location') as string)
  const token = await oauth.exchangeCode(config, callback, checks)
  const session = toSession(server.url, config.clientMetadata().client_id, token)
  await open().save(session)
  return await open().load() as Session
}

beforeEach(() => {
  keychain = memoryKeychain()
  server = start()
})

afterEach(async () => {
  mock.restore()
  await server.close()
})

test('toSession - keeps the refresh token when it is not rotated', () => {
  const first = toSession('h', 'c', {access_token: 'a', token_type: 'bearer', refresh_token: 'r', expires_in: 60}, undefined, 1000)
  assertEquals(first.expires_at, 61000)
  const next = toSession('h', 'c', {access_token: 'b', token_type: 'bearer', expires_in: 60}, first, 5000)
  assertEquals(next.refresh_token, 'r')
  assertEquals(next.created_at, 1000)
})

test('needsRefresh - a minute early', () => {
  const session = toSession('h', 'c', {access_token: 'a', token_type: 'bearer', expires_in: 600}, undefined, 0)
  assertEquals(needsRefresh(session, 0), false)
  assertEquals(needsRefresh(session, 540_000), true)
  assertEquals(needsRefresh({...session, expires_at: undefined}, Number.MAX_SAFE_INTEGER), false)
})

test('session - not signed in', async () => {
  assertEquals(await open().accessToken(), null)
  assertEquals(await open().clear(), null)
  keychain.set(ENTRY_KEY, 'not json')
  assertEquals(await open().load(), null, 'a damaged entry counts as not being signed in')
})

test('session - stored in the keychain', async () => {
  const session = await signIn()
  assertEquals(await open().load(), session)
  assertEquals(JSON.parse(keychain.get(ENTRY_KEY) as string), session)

  assertEquals(await open().clear(), session)
  assertEquals(keychain.size, 0)
})

test('session - each config directory has its own', async () => {
  const session = await signIn()
  const other = open('/home/two/.config/mezmo')
  assertEquals(await other.load(), null)
  await other.save({...session, access_token: 'other'})
  assertEquals(await open().load(), session)
})

test('session - a keychain that can not be used says what to do instead', async () => {
  const session = toSession('h', 'c', {access_token: 'a', token_type: 'bearer'})
  const failure = new Error('libsecret not available')
  const manager = open()

  async function assertUnavailable(call: () => Promise<unknown>, action: string): Promise<void> {
    const err = await assertRejects(call, GenericError, `Unable to ${action} the system keychain`)
    assertStringIncludes((err.cause as {help: string}).help, 'MZM_ACCESS_KEY')
  }

  spyOn(secrets, 'set').mockRejectedValue(failure)
  await assertUnavailable(() => manager.save(session), 'write to')
  spyOn(secrets, 'delete').mockRejectedValue(failure)
  await assertUnavailable(() => manager.clear(), 'remove from')
  spyOn(secrets, 'get').mockRejectedValue(failure)
  await assertUnavailable(() => manager.load(), 'read from')
})

test('session - a current token is not renewed', async () => {
  const session = await signIn()
  assertEquals(await open().accessToken(), session.access_token)
  assertEquals(server.refreshes, 0)
})

test('session - a token the api refused is renewed', async () => {
  const session = await signIn()
  const next = await open().accessToken(session.access_token)
  assert(next && next !== session.access_token)
  assertEquals(await open().accessToken(session.access_token), next, 'it is only renewed the first time')
  assertEquals(server.refreshes, 1)
})

test('session - a sign in that was replaced or revoked is removed', async () => {
  server.expires_in = 1
  const session = await signIn()
  server.clients.delete(session.client_id)
  await assertRejects(() => open().accessToken(), SessionExpiredError)
  assertEquals(await open().load(), null)
})

test('session - survives the server being down', async () => {
  server.expires_in = 30
  const session = await signIn()
  server.broken = true
  assertEquals(await open().accessToken(), session.access_token, 'a token that still works is used')

  await open().save({...session, expires_at: Date.now() - 1})
  await assertRejects(() => open().accessToken(), oauth.OAuthError)
  assert(await open().load(), 'the sign in is kept')
})
