import {test, beforeEach, afterEach} from 'bun:test'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {assert, assertEquals, assertRejects} from '@std/assert'
import {start, type AuthServer} from '../test/fixtures/auth-server.ts'
import type {Keychain} from './keychain.ts'
import {withLock} from './lock.ts'
import * as oauth from './oauth.ts'
import {SessionExpiredError, createSessionManager, needsRefresh, toSession} from './session.ts'
import type {Session, SessionManager} from './session.ts'
import {sleep} from 'bun'

let dir: string
let keychain: Keychain & {value: string | null}
let server: AuthServer

/**
 * Stands in for the system keychain, so the tests do not depend on one being available.
 * See ./keychain.test.ts for the tests of the real one
 */
function memoryKeychain(): Keychain & {value: string | null} {
  return {
    value: null
  , async get() {
      return this.value
    }
  , async set(value: string) {
      this.value = value
    }
  , async clear() {
      this.value = null
    }
  }
}

// every manager stands in for another process. They only share the keychain and the lock file
function open(): SessionManager {
  return createSessionManager({
    store: keychain
  , lock_file: path.join(dir, 'session.lock')
  })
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mzm-session-'))
  keychain = memoryKeychain()
  server = start()
})

afterEach(async () => {
  await server.close()
  fs.rmSync(dir, {recursive: true, force: true})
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
  await keychain.set('not json')
  assertEquals(await open().load(), null, 'a damaged entry counts as not being signed in')
})

test('session - stored in the keychain and nowhere else', async () => {
  const session = await signIn()
  assertEquals(await open().load(), session)
  assertEquals(JSON.parse(keychain.value as string), session)
  assertEquals(fs.readdirSync(dir).filter((name) => !name.endsWith('.lock')), [], 'nothing is written to disk')

  assertEquals(await open().clear(), session)
  assertEquals(keychain.value, null)
})

test('session - a current token is not renewed', async () => {
  const session = await signIn()
  assertEquals(await open().accessToken(), session.access_token)
  assertEquals(server.refreshes, 0)
})

test('session - commands that run at once renew it once', async () => {
  server.expires_in = 1
  const session = await signIn()
  server.expires_in = 3600

  const tokens = await Promise.all(Array.from({length: 8}, () => open().accessToken()))
  assertEquals(server.refreshes, 1)
  assertEquals(new Set(tokens).size, 1, 'all of them use the same token')
  assert(tokens[0] !== session.access_token)
  assert(server.access_tokens.has(tokens[0] as string))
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

test('withLock', async () => {
  const lock_file = path.join(dir, 'other.lock')
  const order: Array<string> = []
  await Promise.all(['a', 'b'].map((name) => withLock(lock_file, async () => {
    order.push(name)
    await sleep(20)
    order.push(name)
  })))
  assertEquals(order[0], order[1], 'one finishes before the next starts')

  await withLock(lock_file, async () => {
    await assertRejects(() => withLock(lock_file, async () => {}, 60), Error, 'Timed out')
  })
  await assertRejects(() => withLock(lock_file, async () => {
    throw new Error('oops')
  }), Error, 'oops')
  assertEquals(await withLock(lock_file, async () => 'released'), 'released')
})
