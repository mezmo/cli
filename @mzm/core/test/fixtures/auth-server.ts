/**
 * A stand in for the Mezmo sign in server and api, for tests. It applies the rules the real one
 * does: PKCE is checked, codes and refresh tokens work once, and a client that registers again
 * with the same software id takes the place of the last one
 * @module
 */
import {createHash, randomBytes} from 'node:crypto'

type Client = {
  software_id: string
, redirect_uris: Array<string>
, scope: string
, active: boolean
}

type Grant = {
  client_id: string
, access_token: string
}

export type AuthServer = {
  /** Where the server is listening */
  url: string
  /** Seconds access tokens last. Defaults to an hour */
, expires_in: number
  /** Set to have the user decline */
, deny: boolean
  /** Set to have the token endpoint fail */
, broken: boolean
  /** How many times a token was renewed */
, refreshes: number
  /** Access tokens that work */
, access_tokens: Set<string>
, clients: Map<string, Client>
  /** Authorization headers the api was sent */
, api_requests: Array<string>
, close: () => Promise<void>
}

function token(prefix: string): string {
  return `${prefix}_${randomBytes(20).toString('hex')}`
}

function failure(error: string, status: number = 400): Response {
  return Response.json({error, error_description: `${error} from the test server`}, {status})
}

/** Starts the server on a port picked by the operating system */
export function start(): AuthServer {
  const codes: Map<string, {client_id: string, redirect_uri: string, challenge: string}> = new Map()
  const refresh_tokens: Map<string, Grant> = new Map()

  function issue(client_id: string): Response {
    const access_token = token('sto')
    const refresh_token = token('str')
    state.access_tokens.add(access_token)
    refresh_tokens.set(refresh_token, {client_id, access_token})
    return Response.json({access_token, refresh_token, token_type: 'Bearer', expires_in: state.expires_in})
  }

  function authorize(url: URL): Response {
    const params = url.searchParams
    const client = state.clients.get(params.get('client_id') ?? '')
    const redirect_uri = params.get('redirect_uri') ?? ''
    if (!client?.redirect_uris.includes(redirect_uri)) return failure('invalid_client')
    if (params.get('code_challenge_method') !== 'S256') return failure('invalid_request')

    const location = new URL(redirect_uri)
    location.searchParams.set('state', params.get('state') ?? '')
    if (state.deny) {
      location.searchParams.set('error', 'access_denied')
    } else {
      const code = randomBytes(24).toString('hex')
      codes.set(code, {
        client_id: params.get('client_id') as string
      , redirect_uri: redirect_uri
      , challenge: params.get('code_challenge') ?? ''
      })
      location.searchParams.set('code', code)
    }
    return Response.redirect(location.href, 302)
  }

  function supersede(client_id: string): void {
    const client = state.clients.get(client_id) as Client
    client.active = true
    for (const [id, other] of state.clients) {
      if (id === client_id || !other.active || other.software_id !== client.software_id) continue
      state.clients.delete(id)
      for (const [refresh_token, grant] of refresh_tokens) {
        if (grant.client_id !== id) continue
        refresh_tokens.delete(refresh_token)
        state.access_tokens.delete(grant.access_token)
      }
    }
  }

  async function exchange(request: Request): Promise<Response> {
    const form = new URLSearchParams(await request.text())
    const client_id = form.get('client_id') ?? ''
    if (state.broken) return new Response('bad gateway', {status: 502})
    if (!state.clients.has(client_id)) return failure('invalid_client')

    if (form.get('grant_type') === 'refresh_token') {
      const refresh_token = form.get('refresh_token') ?? ''
      const grant = refresh_tokens.get(refresh_token)
      if (grant?.client_id !== client_id) return failure('invalid_grant')
      refresh_tokens.delete(refresh_token)
      state.refreshes++
      return issue(client_id)
    }

    const code = codes.get(form.get('code') ?? '')
    codes.delete(form.get('code') ?? '')
    const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
    if (
      code?.client_id !== client_id
      || code.redirect_uri !== form.get('redirect_uri')
      || code.challenge !== challenge
    ) return failure('invalid_grant')

    supersede(client_id)
    return issue(client_id)
  }

  async function revoke(request: Request): Promise<Response> {
    const form = new URLSearchParams(await request.text())
    if (!state.clients.has(form.get('client_id') ?? '')) return failure('invalid_client', 401)
    const value = form.get('token') ?? ''
    const grant = refresh_tokens.get(value)
    refresh_tokens.delete(value)
    state.access_tokens.delete(grant?.access_token ?? value)
    return new Response(null, {status: 200})
  }

  const server = Bun.serve({
    hostname: '127.0.0.1'
  , port: 0
  , async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url)
      const authorization = request.headers.get('authorization') ?? ''
      const access_token = authorization.split(' ')[1] ?? ''
      switch (url.pathname) {
        case '/.well-known/oauth-authorization-server': return Response.json({
          issuer: state.url
        , authorization_endpoint: `${state.url}/authorize`
        , token_endpoint: `${state.url}/token`
        , registration_endpoint: `${state.url}/register`
        , revocation_endpoint: `${state.url}/revoke`
        , userinfo_endpoint: `${state.url}/userinfo`
        , code_challenge_methods_supported: ['S256']
        })
        case '/register': {
          const body = await request.json() as Client & {token_endpoint_auth_method: string}
          if (body.token_endpoint_auth_method !== 'none') return failure('invalid_client_metadata')
          const client_id = randomBytes(12).toString('hex')
          state.clients.set(client_id, {...body, active: false})
          return Response.json({client_id}, {status: 201})
        }
        case '/authorize': return authorize(url)
        case '/token': return exchange(request)
        case '/revoke': return revoke(request)
        case '/userinfo': {
          if (!authorization.startsWith('Bearer ') || !state.access_tokens.has(access_token)) {
            return failure('invalid_token', 401)
          }
          return Response.json({sub: '1', email: 'person@example.com'})
        }
        case '/v3/auth/account': {
          state.api_requests.push(authorization)
          if (!authorization.startsWith('Token ') || !state.access_tokens.has(access_token)) {
            return Response.json({error: 'Not Authorized'}, {status: 401})
          }
          return Response.json(
            {data: [{account: 'abc123', company: 'Example'}]}
          , {headers: {'x-auth-account-short-id': 'abc123'}}
          )
        }
      }
      return new Response('Not Found', {status: 404})
    }
  })

  const state: AuthServer = {
    url: `http://127.0.0.1:${server.port}`
  , expires_in: 3600
  , deny: false
  , broken: false
  , refreshes: 0
  , access_tokens: new Set()
  , clients: new Map()
  , api_requests: []
  , async close(): Promise<void> {
      await server.stop(true)
    }
  }
  return state
}
