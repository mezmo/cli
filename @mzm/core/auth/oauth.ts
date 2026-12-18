/**
 * OAuth 2.0 helpers for signing the CLI in through the browser: discovery (RFC 8414),
 * dynamic client registration (RFC 7591), the authorization code grant with PKCE (RFC 7636)
 * for a native app redirecting to the loopback interface (RFC 8252), refresh and revocation (RFC 7009).
 *
 * Nothing here stores anything. See `./session.ts` for that
 *
 * @module
 */
/** How long to wait for the authorization server to answer a request */
const REQUEST_TIMEOUT_MS: number = 15 * 1000

/** Scopes the CLI registers for. Without `openid` the server does not say who is signed in */
const SCOPE: string = 'openid email profile'

/** The parts of the authorization server metadata the CLI uses */
export interface ServerMetadata {
  issuer: string
, authorization_endpoint: string
, token_endpoint: string
, registration_endpoint?: string
, revocation_endpoint?: string
, userinfo_endpoint?: string
, code_challenge_methods_supported?: Array<string>
}

/** A token endpoint response (RFC 6749 5.1) */
export interface TokenResponse {
  access_token: string
, token_type: string
, expires_in?: number
, refresh_token?: string
, scope?: string
}

/** A PKCE verifier and its S256 challenge */
export interface Pkce {
  verifier: string
, challenge: string
, method: 'S256'
}

/** An error answered by the authorization server, in the shape of RFC 6749 5.2 */
export class OAuthError extends Error {
  code: string
  status: number

  constructor(code: string, description: string, status: number = 0) {
    super(description ? `${code}: ${description}` : code)
    this.name = 'OAuthError'
    this.code = code
    this.status = status
  }
}

/** Reduces a host to its origin. Only a loopback host may use plain http */
export function normalizeHost(host: string): string {
  let url: URL
  try {
    url = new URL(host)
  } catch {
    throw new OAuthError('invalid_host', `The sign in host must be a full url, such as https://id.mezmo.com: ${host}`)
  }
  if (url.protocol !== 'https:' && !isLoopback(url.hostname)) {
    throw new OAuthError('invalid_host', `The sign in host must use https: ${host}`)
  }
  return url.origin
}

function isLoopback(hostname: string): boolean {
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]'
}

/** Random url safe value with 256 bits of entropy, used for the PKCE verifier and `state` */
export function randomToken(bytes: number = 32): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url')
}

/** Creates a PKCE verifier and its S256 challenge */
export async function createPkce(): Promise<Pkce> {
  const verifier = randomToken(32)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return {verifier, challenge: Buffer.from(digest).toString('base64url'), method: 'S256'}
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init
      // a redirect could carry a token or an authorization code to another server
    , redirect: 'error'
    , signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch (err) {
    throw new OAuthError('unreachable', `Unable to reach ${new URL(url).origin}: ${(err as Error).message}`)
  }
}

async function readJson(res: Response): Promise<any> {
  const text = await res.text()
  try {
    return text ? JSON.parse(text) : {}
  } catch {
    return {error: 'invalid_response', error_description: `Unexpected response (${res.status})`}
  }
}

async function expectOk(res: Response): Promise<any> {
  const body = await readJson(res)
  if (!res.ok || body.error) {
    throw new OAuthError(body.error ?? 'server_error', body.error_description ?? '', res.status)
  }
  return body
}

/**
 * Reads the authorization server metadata from `<host>/.well-known/oauth-authorization-server`
 * and checks that the server is the one that was asked for
 */
export async function discover(host: string): Promise<ServerMetadata> {
  const origin = normalizeHost(host)
  const res = await send(`${origin}/.well-known/oauth-authorization-server`, {
    headers: {accept: 'application/json'}
  })
  const metadata = await expectOk(res) as ServerMetadata

  // RFC 8414 3.3: the issuer must be the server that was asked
  if (metadata.issuer !== origin) {
    throw new OAuthError('invalid_issuer', `Expected issuer ${origin}, got ${metadata.issuer}`)
  }

  if (!metadata.code_challenge_methods_supported?.includes('S256')) {
    throw new OAuthError('unsupported_server', 'The server does not support PKCE with S256')
  }

  return metadata
}

/** What the CLI says about itself when it registers */
export interface Registration {
  redirect_uri: string
  /**
   * Identifies this installation. The server replaces an earlier client of the same user, account and
   * software id, and revokes its tokens, so sharing one between machines would sign the others out
   */
, installation_id: string
, version: string
}

/** Metadata the CLI registers itself with. The loopback redirect may use any port (RFC 8252 7.3) */
export function clientMetadata(registration: Registration): Record<string, unknown> {
  return {
    client_name: 'Mezmo CLI'
  , redirect_uris: [registration.redirect_uri]
  , grant_types: ['authorization_code', 'refresh_token']
  , response_types: ['code']
  , token_endpoint_auth_method: 'none'
  , scope: SCOPE
  , software_id: `mezmo-cli/${registration.installation_id}`
  , software_version: registration.version
  }
}

/** Registers the CLI as a public client, returning its client id */
export async function register(metadata: ServerMetadata, registration: Registration): Promise<string> {
  if (!metadata.registration_endpoint) {
    throw new OAuthError(
      'registration_unavailable'
    , 'The server does not allow clients to register'
    )
  }

  const res = await send(metadata.registration_endpoint, {
    method: 'POST'
  , headers: {'content-type': 'application/json', accept: 'application/json'}
  , body: JSON.stringify(clientMetadata(registration))
  })
  const body = await expectOk(res)
  if (!body.client_id) throw new OAuthError('invalid_response', 'Registration returned no client_id')
  return body.client_id
}

/** Parameters for the authorization request */
export interface AuthorizeParams {
  client_id: string
, redirect_uri: string
, state: string
, pkce: Pkce
}

/** Builds the url the browser is sent to. No scope is named, which asks for all the client may have */
export function authorizeUrl(metadata: ServerMetadata, params: AuthorizeParams): string {
  const url = new URL(metadata.authorization_endpoint)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', params.client_id)
  url.searchParams.set('redirect_uri', params.redirect_uri)
  url.searchParams.set('state', params.state)
  url.searchParams.set('code_challenge', params.pkce.challenge)
  url.searchParams.set('code_challenge_method', params.pkce.method)
  return url.toString()
}

/** The outcome of the redirect back to the loopback listener */
export type CallbackResult =
  | {ok: true, code: string}
  | {ok: false, error: string, description: string}

/**
 * Interprets the redirect back from the authorization server. The `state` must match
 * the one that was sent, or the redirect did not come from this sign in
 */
export function parseCallback(url: URL, expected_state: string): CallbackResult {
  const state = url.searchParams.get('state')
  if (state !== expected_state) {
    return {ok: false, error: 'invalid_state', description: 'The sign in response did not match this request'}
  }

  const error = url.searchParams.get('error')
  if (error) {
    return {ok: false, error, description: url.searchParams.get('error_description') ?? ''}
  }

  const code = url.searchParams.get('code')
  if (!code) return {ok: false, error: 'invalid_response', description: 'No authorization code was returned'}
  return {ok: true, code}
}

async function tokenRequest(
  metadata: ServerMetadata
, params: Record<string, string>
): Promise<TokenResponse> {
  const res = await send(metadata.token_endpoint, {
    method: 'POST'
  , headers: {'content-type': 'application/x-www-form-urlencoded', accept: 'application/json'}
  , body: new URLSearchParams(params).toString()
  })
  const body = await expectOk(res)
  if (!body.access_token) throw new OAuthError('invalid_response', 'The token response has no access_token')
  return body as TokenResponse
}

/** Redeems an authorization code, proving possession of the PKCE verifier */
export function exchangeCode(
  metadata: ServerMetadata
, opts: {client_id: string, code: string, redirect_uri: string, verifier: string}
): Promise<TokenResponse> {
  return tokenRequest(metadata, {
    grant_type: 'authorization_code'
  , client_id: opts.client_id
  , code: opts.code
  , redirect_uri: opts.redirect_uri
  , code_verifier: opts.verifier
  })
}

/** Trades a refresh token for a new access token */
export function refresh(
  metadata: ServerMetadata
, opts: {client_id: string, refresh_token: string}
): Promise<TokenResponse> {
  return tokenRequest(metadata, {
    grant_type: 'refresh_token'
  , client_id: opts.client_id
  , refresh_token: opts.refresh_token
  })
}

/** Revokes a token. Servers answer 200 even for unknown tokens (RFC 7009 2.2) */
export async function revoke(
  metadata: ServerMetadata
, opts: {client_id: string, token: string, hint?: 'access_token' | 'refresh_token'}
): Promise<void> {
  if (!metadata.revocation_endpoint) return
  const params: Record<string, string> = {client_id: opts.client_id, token: opts.token}
  if (opts.hint) params.token_type_hint = opts.hint
  const res = await send(metadata.revocation_endpoint, {
    method: 'POST'
  , headers: {'content-type': 'application/x-www-form-urlencoded'}
  , body: new URLSearchParams(params).toString()
  })
  if (!res.ok) await expectOk(res)
  else await res.body?.cancel()
}

/** Reads the claims of the signed in user */
export async function userinfo(
  metadata: ServerMetadata
, access_token: string
): Promise<Record<string, unknown>> {
  if (!metadata.userinfo_endpoint) return {}
  const res = await send(metadata.userinfo_endpoint, {
    headers: {authorization: `Bearer ${access_token}`, accept: 'application/json'}
  })
  return expectOk(res)
}
