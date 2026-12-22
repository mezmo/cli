import {test} from 'bun:test'
import {createHash} from 'node:crypto'
import {assert, assertEquals, assertMatch, assertRejects, assertThrows} from '@std/assert'
import {start} from '../test/fixtures/auth-server.ts'
import * as oauth from './oauth.ts'
import {serve} from 'bun'

test('oauth.normalizeHost', () => {
  assertEquals(oauth.normalizeHost('https://id.example.test/a/b?c=d'), 'https://id.example.test', 'reduced to the origin')
  assertEquals(oauth.normalizeHost('http://127.0.0.1:3000/x'), 'http://127.0.0.1:3000', 'loopback may use http')
  for (const host of ['http://id.example.test', 'http://127.0.0.1.example.test', 'id.example.test', 'file:///tmp']) {
    assertThrows(() => oauth.normalizeHost(host), oauth.OAuthError, 'invalid_host', host)
  }
})

test('oauth.authorizeUrl - sends the PKCE challenge of the verifier', async () => {
  const server = start()
  try {
    const redirect_uri = 'http://127.0.0.1:1/callback'
    const config = await oauth.register(server.url, redirect_uri, '1.0.0')
    const checks = oauth.createChecks()
    assertMatch(checks.verifier, /^[A-Za-z0-9_-]{43}$/)
    const url = new URL(await oauth.authorizeUrl(config, redirect_uri, checks))
    assertEquals(url.searchParams.get('state'), checks.state)
    assertEquals(url.searchParams.get('code_challenge_method'), 'S256')
    assertEquals(url.searchParams.get('code_challenge'), createHash('sha256').update(checks.verifier).digest('base64url'))
    assertEquals(url.searchParams.has('scope'), false, 'asks for every scope the client may have')
  } finally {
    await server.close()
  }
})

test('oauth.discover - refuses a server that is not the one asked for', async () => {
  let metadata: Record<string, unknown> = {}
  const server = serve({hostname: '127.0.0.1', port: 0, fetch: () => Response.json(metadata)})
  const host = `http://127.0.0.1:${server.port}`
  try {
    metadata = {issuer: 'https://evil.test', code_challenge_methods_supported: ['S256']}
    await assertRejects(() => oauth.discover(host, 'c'), oauth.OAuthError, 'invalid_issuer')

    metadata = {issuer: host, code_challenge_methods_supported: ['plain']}
    await assertRejects(() => oauth.discover(host, 'c'), oauth.OAuthError, 'unsupported_server')
  } finally {
    await server.stop(true)
  }
  await assertRejects(() => oauth.discover(host, 'c'), oauth.OAuthError, 'unreachable')
})

test('oauth - register, refresh and revoke', async () => {
  const server = start()
  try {
    const redirect_uri = 'http://127.0.0.1:1/callback'
    const config = await oauth.register(server.url, redirect_uri, '1.0.0')
    const client_id = config.clientMetadata().client_id
    const client = server.clients.get(client_id)
    assertEquals(client?.software_version, '1.0.0')
    assert(!('software_id' in (client ?? {})), 'no software id is sent')
    assert(client?.scope.split(' ').includes('openid'), 'can read who signed in')

    const checks = oauth.createChecks()
    const res = await fetch(await oauth.authorizeUrl(config, redirect_uri, checks), {redirect: 'manual'})
    const callback = new URL(res.headers.get('location') as string)

    await assertRejects(
      () => oauth.exchangeCode(config, callback, {...checks, state: 'other'})
    , oauth.OAuthError
    , 'invalid_response'
    , 'the state is checked'
    )

    const first = await oauth.exchangeCode(config, callback, checks)
    assertEquals((await oauth.userinfo(config, first.access_token)).email, 'person@example.com')
    await assertRejects(
      () => oauth.exchangeCode(config, callback, checks)
    , oauth.OAuthError
    , 'invalid_grant'
    )

    const known = await oauth.discover(server.url, client_id)
    const second = await oauth.refresh(known, first.refresh_token as string)
    await oauth.revoke(known, second.refresh_token as string, 'refresh_token')
    assertEquals(server.access_tokens.has(second.access_token), false, 'access token is revoked with it')
    const rejected = await assertRejects(() => oauth.userinfo(known, second.access_token), oauth.OAuthError)
    assertEquals(rejected.status, 401, 'mzm auth status tells a rejected sign in by its status')
  } finally {
    await server.close()
  }
})

test('oauth.exchangeCode - the error the server redirected with', async () => {
  const server = start()
  server.deny = true
  try {
    const redirect_uri = 'http://127.0.0.1:1/callback'
    const config = await oauth.register(server.url, redirect_uri, '1.0.0')
    const checks = oauth.createChecks()
    const res = await fetch(await oauth.authorizeUrl(config, redirect_uri, checks), {redirect: 'manual'})
    const callback = new URL(res.headers.get('location') as string)
    await assertRejects(() => oauth.exchangeCode(config, callback, checks), oauth.OAuthError, 'access_denied')
  } finally {
    await server.close()
  }
})
