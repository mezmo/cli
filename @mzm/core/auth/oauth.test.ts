import {test} from 'bun:test'
import {createHash} from 'node:crypto'
import {assert, assertEquals, assertMatch, assertRejects, assertThrows} from '@std/assert'
import {start} from '../test/fixtures/auth-server.ts'
import * as oauth from './oauth.ts'

test('oauth.normalizeHost', () => {
  assertEquals(oauth.normalizeHost('https://id.example.test/a/b?c=d'), 'https://id.example.test', 'reduced to the origin')
  assertEquals(oauth.normalizeHost('http://127.0.0.1:3000/x'), 'http://127.0.0.1:3000', 'loopback may use http')
  for (const host of ['http://id.example.test', 'http://127.0.0.1.example.test', 'id.example.test', 'file:///tmp']) {
    assertThrows(() => oauth.normalizeHost(host), oauth.OAuthError, 'invalid_host', host)
  }
})

test('oauth.createPkce', async () => {
  const pkce = await oauth.createPkce()
  assertMatch(pkce.verifier, /^[A-Za-z0-9_-]{43}$/)
  assertEquals(pkce.challenge, createHash('sha256').update(pkce.verifier).digest('base64url'))
})

test('oauth.parseCallback', () => {
  const base = 'http://127.0.0.1:1/callback'
  const cases = [
    {query: 'code=c&state=s1', expected: {ok: true, code: 'c'}, message: 'code'}
  , {query: 'error=access_denied&state=s1', expected: {ok: false, error: 'access_denied', description: ''}, message: 'error'}
  ]
  for (const current of cases) {
    const result = oauth.parseCallback(new URL(`${base}?${current.query}`), 's1')
    assertEquals(result, current.expected as oauth.CallbackResult, current.message)
  }
  for (const query of ['code=c&state=other', 'code=c', 'state=s1']) {
    assertEquals(oauth.parseCallback(new URL(`${base}?${query}`), 's1').ok, false, query)
  }
})

test('oauth.discover - refuses a server that is not the one asked for', async () => {
  let metadata: Record<string, unknown> = {}
  const server = Bun.serve({hostname: '127.0.0.1', port: 0, fetch: () => Response.json(metadata)})
  const host = `http://127.0.0.1:${server.port}`
  try {
    metadata = {issuer: 'https://evil.test', code_challenge_methods_supported: ['S256']}
    await assertRejects(() => oauth.discover(host), oauth.OAuthError, 'invalid_issuer')

    metadata = {issuer: host, code_challenge_methods_supported: ['plain']}
    await assertRejects(() => oauth.discover(host), oauth.OAuthError, 'unsupported_server')
  } finally {
    await server.stop(true)
  }
  await assertRejects(() => oauth.discover(host), oauth.OAuthError, 'unreachable')
})

test('oauth - register, refresh and revoke', async () => {
  const server = start()
  try {
    const metadata = await oauth.discover(server.url)
    const redirect_uri = 'http://127.0.0.1:1/callback'
    const client_id = await oauth.register(metadata, {redirect_uri, installation_id: 'one', version: '1.0.0'})
    const client = server.clients.get(client_id)
    assertEquals(client?.software_id, 'mezmo-cli/one', 'software id is unique to the installation')
    assert(client?.scope.split(' ').includes('openid'), 'can read who signed in')

    const pkce = await oauth.createPkce()
    const url = oauth.authorizeUrl(metadata, {client_id, redirect_uri, state: 's', pkce})
    const res = await fetch(url, {redirect: 'manual'})
    const code = new URL(res.headers.get('location') as string).searchParams.get('code') as string

    const first = await oauth.exchangeCode(metadata, {client_id, code, redirect_uri, verifier: pkce.verifier})
    assertEquals((await oauth.userinfo(metadata, first.access_token)).email, 'person@example.com')
    await assertRejects(
      () => oauth.exchangeCode(metadata, {client_id, code, redirect_uri, verifier: pkce.verifier})
    , oauth.OAuthError
    , 'invalid_grant'
    )

    const second = await oauth.refresh(metadata, {client_id, refresh_token: first.refresh_token as string})
    await oauth.revoke(metadata, {client_id, token: second.refresh_token as string, hint: 'refresh_token'})
    assertEquals(server.access_tokens.has(second.access_token), false, 'access token is revoked with it')
  } finally {
    await server.close()
  }
})
