import {test, beforeEach, afterEach} from 'bun:test'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {assert, assertEquals, assertStringIncludes} from '@std/assert'
import {signIn} from '@mzm/core/auth'
import {start, type AuthServer} from '@mzm/core/test/fixtures/auth-server'
import {spawn as bunSpawn} from 'bun'
import {keychainFile} from './test/fixtures/keychain.ts'

const MAIN = path.join(import.meta.dir, '..', '..', 'main.ts')
// replaces the system keychain of the cli, which is not available everywhere the tests run
const KEYCHAIN = path.join(import.meta.dir, 'test', 'fixtures', 'keychain.ts')

type Output = {
  code: number
, stdout: string
, stderr: string
}

let home: string
let server: AuthServer

function spawn(args: Array<string>, env: Record<string, string> = {}) {
  const {MZM_ACCESS_KEY: _key, MZM_ACCOUNT_ID: _account, ...inherited} = process.env
  return bunSpawn([process.execPath, '--preload', KEYCHAIN, MAIN, ...args], {
    // a home directory of its own keeps real settings out of it, and gets a keychain of its own
    env: {
      ...inherited
    , HOME: home
    , USERPROFILE: home
    , NO_COLOR: '1'
    , MZM_AUTH_HOST: server.url
    , ...env
    }
  , stdin: 'ignore'
  , stdout: 'pipe'
  , stderr: 'pipe'
  })
}

async function run(args: Array<string>, env?: Record<string, string>): Promise<Output> {
  const child = spawn(args, env)
  const [code, stdout, stderr] = await Promise.all([
    child.exited
  , new Response(child.stdout).text()
  , new Response(child.stderr).text()
  ])
  return {code, stdout, stderr}
}

// visits the url the command prints, as a browser would
async function login(env?: Record<string, string>): Promise<Output> {
  const child = spawn(['auth', 'login', '--no-browser'], env)
  const stdout = new Response(child.stdout).text()
  let stderr = ''
  let visited = false
  const decoder = new TextDecoder()
  for await (const chunk of child.stderr) {
    stderr += decoder.decode(chunk, {stream: true})
    const url = /(http:\S+\/authorize\S+)\s/.exec(stderr)?.[1]
    if (!url || visited) continue
    visited = true
    await (await fetch(url)).text()
  }
  return {code: await child.exited, stdout: await stdout, stderr}
}

// the sign in the cli keeps for this home directory
function stored(): string | null {
  return fs.existsSync(keychainFile(home)) ? fs.readFileSync(keychainFile(home), 'utf8') : null
}

beforeEach(async () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'mzm-auth-'))
  server = start()
  await run(['config', 'set', 'core.host.api', server.url])
})

afterEach(async () => {
  await server.close()
  fs.rmSync(home, {recursive: true, force: true})
})

test('mzm auth - sign in, use it and sign out', async () => {
  const signed_out = await run(['auth', 'status'])
  assertEquals(signed_out.code, 2, 'status fails when signed out')
  assertStringIncludes(signed_out.stderr, 'mzm auth login')

  const signed_in = await login()
  assertEquals(signed_in.code, 0, signed_in.stderr)
  assertEquals(signed_in.stdout.trim(), 'Signed in as person@example.com')

  const status = await run(['auth', 'status'])
  assertEquals(status.code, 0, status.stderr)
  assertStringIncludes(status.stdout, 'person@example.com')

  const accounts = await run(['get', 'account', '-q'])
  assertEquals(accounts.stdout.trim(), 'abc123', accounts.stderr)

  const settings = await run(['config', 'get'])
  for (const value of server.access_tokens) {
    assertEquals(settings.stdout.includes(value), false, 'tokens are not listed as settings')
  }

  const signed_off = await run(['auth', 'logout'])
  assertEquals(signed_off.code, 0, signed_off.stderr)
  assertEquals(server.access_tokens.size, 0, 'the token is revoked')
  assertEquals(stored(), null)
}, 30_000)

for (const [action, message] of [['read', 'read from'], ['write', 'write to']]) {
  test(`mzm auth - a keychain ${action} failure revokes the new sign in`, async () => {
    const result = await login({MZM_TEST_KEYCHAIN_FAILURE: action})
    assertEquals(result.code, 1, result.stderr)
    assertStringIncludes(result.stderr, `Unable to ${message} the system keychain`)
    assertEquals(server.clients.size, 1, 'the sign in was authorized')
    assertEquals(server.access_tokens.size, 0, 'the new grant is revoked')
  }, 30_000)
}

// signs in without the cli, as `mzm auth login` would have
async function signedIn(): Promise<void> {
  const current = await signIn({
    host: server.url
  , version: 'test'
  , async visit(url: string): Promise<void> {
      await (await fetch(url)).text()
    }
  })
  fs.writeFileSync(keychainFile(home), JSON.stringify(current))
}

test('mzm auth status - a current token is not renewed', async () => {
  await signedIn()
  const result = await run(['auth', 'status'])
  assertEquals(result.code, 0, result.stderr)
  assertStringIncludes(result.stdout, 'person@example.com')
  assertEquals(server.refreshes, 0)
}, 30_000)

test('mzm auth status - the sign in can be read by scripts', async () => {
  await signedIn()
  const json = await run(['auth', 'status', '-o', 'json'])
  assertEquals(json.code, 0, json.stderr)
  const {since, token_expires, ...rest} = JSON.parse(json.stdout)
  assertEquals(rest, {
    method: 'sign_in'
  , user: 'person@example.com'
  , account: {id: 'abc123', name: 'Example'}
  , key_hint: null
  , host: server.url
  })
  assertEquals(new Date(since).toISOString(), since)
  const {expires_at} = JSON.parse(stored() as string)
  assertEquals(token_expires, new Date(expires_at).toISOString())

  const table = await run(['auth', 'status'])
  assertStringIncludes(table.stdout, 'Example (abc123)', table.stderr)
  assertStringIncludes(table.stdout, 'TOKEN EXPIRES')

  const yaml = await run(['auth', 'status', '-o', 'yaml'])
  assertStringIncludes(yaml.stdout, 'user: person@example.com', yaml.stderr)

  const quiet = await run(['auth', 'status', '-q'])
  assertEquals(quiet.stdout.trim(), 'person@example.com', quiet.stderr)
  assertEquals(server.api_requests.length, 3, 'the account is not read with --quiet')
}, 30_000)

test('mzm auth status - an access key has the same fields as a sign in', async () => {
  const env = {MZM_ACCESS_KEY: `sta_${'0'.repeat(36)}beef`}
  const json = await run(['auth', 'status', '-o', 'json'], env)
  assertEquals(json.code, 0, json.stderr)
  assertEquals(JSON.parse(json.stdout), {
    method: 'access_key'
  , user: null
  , account: null
  , key_hint: 'beef'
  , host: null
  , since: null
  , token_expires: null
  })

  const quiet = await run(['auth', 'status', '-q'], env)
  assertEquals(quiet.stdout.trim(), 'beef', quiet.stderr)
}, 30_000)

test('mzm auth status - the sign in is shown when its account can not be read', async () => {
  await signedIn()
  // nothing listens on port 1
  await run(['config', 'set', 'core.host.api', 'http://127.0.0.1:1'])
  const result = await run(['auth', 'status', '-o', 'json'])
  assertEquals(result.code, 0, result.stderr)
  assertStringIncludes(result.stderr, 'Unable to read your account')
  const status = JSON.parse(result.stdout)
  assertEquals(status.user, 'person@example.com')
  assertEquals(status.account, null)
}, 30_000)

test('mzm auth status - a refused token is renewed and checked again', async () => {
  await signedIn()
  server.access_tokens.clear()
  const result = await run(['auth', 'status'])
  assertEquals(result.code, 0, result.stderr)
  assertStringIncludes(result.stdout, 'person@example.com')
  assertEquals(server.refreshes, 1)
}, 30_000)

test('mzm auth status - a revoked sign in says how to sign in again', async () => {
  await signedIn()
  server.access_tokens.clear()
  server.clients.clear()
  const result = await run(['auth', 'status'])
  assertEquals(result.code, 2, result.stderr)
  assertStringIncludes(result.stderr, 'mzm auth login')
}, 30_000)

test('mzm auth status - a second rejection is not retried', async () => {
  await signedIn()
  server.access_tokens.has = () => false
  const result = await run(['auth', 'status'])
  assertEquals(result.code, 2, result.stderr)
  assertStringIncludes(result.stderr, 'mzm auth login')
  assertEquals(server.refreshes, 1, 'only one renewal is attempted')
}, 30_000)

test('mzm auth status - a temporary renewal failure is a communication error', async () => {
  await signedIn()
  server.access_tokens.clear()
  server.broken = true
  const result = await run(['auth', 'status'])
  assertEquals(result.code, 3, result.stderr)
  assertStringIncludes(result.stderr, 'Unable to renew your sign in')
  assertEquals(server.refreshes, 0)
}, 30_000)

test('mzm auth - a refused token is renewed and the request sent again', async () => {
  await login()
  server.access_tokens.clear()
  const accounts = await run(['get', 'account', '-q'])
  assertEquals(accounts.stdout.trim(), 'abc123', accounts.stderr)
  assertEquals(server.refreshes, 1)
  assertEquals(server.api_requests.length, 2)
}, 30_000)

test('mzm auth - an expired sign in says how to sign in again', async () => {
  await login()
  server.access_tokens.clear()
  server.clients.clear()
  const accounts = await run(['get', 'account', '-q'])
  assertEquals(accounts.code, 2)
  assertStringIncludes(accounts.stderr, 'mzm auth login')
}, 30_000)

test('mzm auth - signing in again replaces the last sign in', async () => {
  await login()
  const again = await login()
  assertEquals(again.code, 0, again.stderr)
  assertEquals(server.access_tokens.size, 1, 'the last sign in is revoked')
}, 30_000)

test('mzm auth - a denied sign in keeps the current one', async () => {
  await login()
  const before = stored()
  assert(before, 'the sign in is in the keychain')
  server.deny = true
  const denied = await login()
  assertEquals(denied.code, 2)
  assertStringIncludes(denied.stderr, 'cancelled')
  assertEquals(stored(), before)
}, 30_000)

test('mzm auth - a sign in removes the active enterprise account', async () => {
  await login()
  const set = await run(['config', 'set', 'core.account.current', 'fixture-account'])
  assertEquals(set.code, 0, set.stderr)

  const accounts = await run(['get', 'account', '-q'])
  assertEquals(accounts.code, 0, accounts.stderr)
  const current = await run(['config', 'get', 'core.account.current'])
  assert(!current.stdout.includes('fixture-account'), current.stdout)
}, 30_000)

test('mzm auth - an access key of one account removes the active enterprise account', async () => {
  const key = `sta_${'0'.repeat(36)}beef`
  await run(['config', 'set', 'core.account.current', 'fixture-account'])

  await run(['get', 'account', '-q'], {MZM_ACCESS_KEY: key})
  const current = await run(['config', 'get', 'core.account.current'])
  assert(!current.stdout.includes('fixture-account'), current.stdout)
}, 30_000)

test('mzm auth - MZM_ACCESS_KEY is used over the sign in', async () => {
  const key = `sta_${'0'.repeat(36)}beef`
  const signed_in = await login({MZM_ACCESS_KEY: key})
  assertStringIncludes(signed_in.stderr, 'MZM_ACCESS_KEY')

  await run(['get', 'account', '-q'], {MZM_ACCESS_KEY: key})
  assertEquals(server.api_requests, [`Token ${key}`], 'a refused access key is not retried')

  const status = await run(['auth', 'status'], {MZM_ACCESS_KEY: key})
  assertStringIncludes(status.stdout, 'beef')
  assert(!status.stdout.includes(key))
}, 30_000)
