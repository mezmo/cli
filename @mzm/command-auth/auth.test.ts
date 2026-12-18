import {test, beforeEach, afterEach} from 'bun:test'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {assert, assertEquals, assertStringIncludes} from '@std/assert'
import {start, type AuthServer} from '@mzm/core/test/fixtures/auth-server'

const MAIN = path.join(import.meta.dir, '..', '..', 'main.ts')

type Output = {
  code: number
, stdout: string
, stderr: string
}

let home: string
let server: AuthServer

function spawn(args: Array<string>, env: Record<string, string> = {}) {
  const {MZM_ACCESS_KEY: _key, MZM_ACCOUNT_ID: _account, ...inherited} = process.env
  return Bun.spawn([process.execPath, MAIN, ...args], {
    // a home directory of its own keeps real settings and the keychain out of it
    env: {
      ...inherited
    , HOME: home
    , USERPROFILE: home
    , NO_COLOR: '1'
    , MZM_AUTH_STORAGE: 'file'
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

function sessionFile(): string {
  return path.join(home, '.config', 'mezmo', 'session.json')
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
  assertEquals(fs.existsSync(sessionFile()), false)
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
  assertEquals(server.clients.size, 1)
  assertEquals(server.access_tokens.size, 1)
}, 30_000)

test('mzm auth - a denied sign in keeps the current one', async () => {
  await login()
  const before = fs.readFileSync(sessionFile(), 'utf8')
  server.deny = true
  const denied = await login()
  assertEquals(denied.code, 2)
  assertStringIncludes(denied.stderr, 'cancelled')
  assertEquals(fs.readFileSync(sessionFile(), 'utf8'), before)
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
