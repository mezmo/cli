/**
 * OAuth 2.0 helpers for signing the CLI in through the browser: discovery (RFC 8414),
 * dynamic client registration (RFC 7591), the authorization code grant with PKCE (RFC 7636)
 * for a native app redirecting to the loopback interface (RFC 8252), refresh and revocation (RFC 7009).
 *
 * The protocol is handled by `openid-client`. This module only fixes how the CLI uses it,
 * and turns what it throws into an {@link OAuthError}
 *
 * Nothing here stores anything. See `./session.ts` for that
 *
 * @module
 */
import * as client from '@panva/openid-client'

/** How long to wait for the authorization server to answer a request, in seconds */
const REQUEST_TIMEOUT_S: number = 15

/** Scopes the CLI registers for. Without `openid` the server does not say who is signed in */
const SCOPE: string = 'openid email profile'

/** A client of the authorization server: its metadata and the client id the CLI was given */
export type Configuration = client.Configuration

/** A token endpoint response (RFC 6749 5.1) */
export type TokenResponse = client.TokenEndpointResponse

/** The claims of the signed in user. Empty when the server has no userinfo endpoint */
export type Claims = Partial<client.UserInfoResponse>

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

/**
 * Turns what `openid-client` throws into an {@link OAuthError}. Mistakes in how it was
 * called are passed on as they are
 */
function translate(err: unknown, origin: string): unknown {
  // a redirect back with an error has no status
  if (err instanceof client.ResponseBodyError || err instanceof client.AuthorizationResponseError) {
    return new OAuthError(err.error, err.error_description ?? '', (err as {status?: number}).status ?? 0)
  }
  if (err instanceof client.WWWAuthenticateChallengeError) {
    const challenge = err.cause[0]
    return new OAuthError(
      challenge?.parameters.error ?? 'invalid_token'
    , challenge?.parameters.error_description ?? ''
    , err.status
    )
  }
  if (err instanceof client.ClientError) {
    switch (err.code) {
      case undefined:
      case 'OAUTH_TIMEOUT':
      case 'OAUTH_ABORT':
        return new OAuthError('unreachable', `Unable to reach ${origin}: ${causeOf(err)}`)
      // during discovery, the issuer of the metadata is not the server that was asked
      case 'OAUTH_JSON_ATTRIBUTE_COMPARISON_FAILED':
        return new OAuthError('invalid_issuer', `${origin} answered for another server: ${err.message}`)
      // such as a 401 from the userinfo endpoint without a WWW-Authenticate challenge
      case 'OAUTH_RESPONSE_IS_NOT_CONFORM':
      case 'OAUTH_RESPONSE_IS_NOT_JSON': {
        const status = (err.cause as Response | undefined)?.status ?? 0
        return new OAuthError('server_error', `Unexpected response (${status})`, status)
      }
    }
    return new OAuthError('invalid_response', err.message)
  }
  // fetch fails with a TypeError that has a code. The ones openid-client raises have ERR_ codes
  if (err instanceof TypeError && !(err as {code?: string}).code?.startsWith('ERR_')) {
    return new OAuthError('unreachable', `Unable to reach ${origin}: ${err.message}`)
  }
  return err
}

function causeOf(err: Error): string {
  return err.cause instanceof Error ? err.cause.message : err.message
}

async function attempt<T>(config: Configuration | string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    const origin = typeof config === 'string' ? config : config.serverMetadata().issuer
    throw translate(err, origin)
  }
}

/** Options shared by discovery and registration */
function requestOptions(origin: string): client.DiscoveryRequestOptions {
  return {
    // the CLI is pointed at an OAuth server, which need not be an OpenID provider
    algorithm: 'oauth2'
  , timeout: REQUEST_TIMEOUT_S
    // normalizeHost only lets a loopback host use plain http. The library marks
    // this deprecated only to warn against using it in production
  , execute: origin.startsWith('http:') ? [client.allowInsecureRequests] : []
  }
}

function requirePkce(config: Configuration): Configuration {
  if (!config.serverMetadata().supportsPKCE()) {
    throw new OAuthError('unsupported_server', 'The server does not support PKCE with S256')
  }
  return config
}

/**
 * Reads the authorization server metadata from `<host>/.well-known/oauth-authorization-server`,
 * checks that the server is the one that was asked for, and returns the client configuration
 *
 * @param host The sign in host
 * @param client_id The client id the CLI registered as
 */
export async function discover(host: string, client_id: string): Promise<Configuration> {
  const origin = normalizeHost(host)
  const config = await attempt(origin, () => client.discovery(
    new URL(origin)
  , client_id
  , undefined
  , client.None()
  , requestOptions(origin)
  ))
  return requirePkce(config)
}

/**
 * Discovers the authorization server and registers the CLI with it as a public client.
 * The loopback redirect may use any port (RFC 8252 7.3)
 *
 * @param host The sign in host
 * @param redirect_uri The loopback url the browser is sent back to
 * @param version The version of the CLI
 */
export async function register(host: string, redirect_uri: string, version: string): Promise<Configuration> {
  const origin = normalizeHost(host)
  const config = await attempt(origin, () => client.dynamicClientRegistration(
    new URL(origin)
  , {
      client_name: 'Mezmo CLI'
    , redirect_uris: [redirect_uri]
    , grant_types: ['authorization_code', 'refresh_token']
    , response_types: ['code']
    , token_endpoint_auth_method: 'none'
    , scope: SCOPE
    , software_version: version
    }
  , client.None()
  , requestOptions(origin)
  ))
  return requirePkce(config)
}

/** The secrets of one authorization request, which only this process may know */
export interface Checks {
  state: string
, verifier: string
}

/** Creates the `state` and PKCE verifier of an authorization request */
export function createChecks(): Checks {
  return {state: client.randomState(), verifier: client.randomPKCECodeVerifier()}
}

/** Builds the url the browser is sent to. No scope is named, which asks for all the client may have */
export async function authorizeUrl(config: Configuration, redirect_uri: string, checks: Checks): Promise<string> {
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: redirect_uri
  , state: checks.state
  , code_challenge: await client.calculatePKCECodeChallenge(checks.verifier)
  , code_challenge_method: 'S256'
  })
  return url.href
}

/**
 * Checks the redirect back from the authorization server and redeems its authorization code,
 * proving possession of the PKCE verifier
 *
 * @param config The client the authorization request was made with
 * @param callback The url the browser was redirected to
 * @param checks The secrets of the authorization request
 * @throws {OAuthError} With the error the server redirected with, such as `access_denied`
 */
export function exchangeCode(
  config: Configuration
, callback: URL
, checks: Checks
): Promise<TokenResponse> {
  return attempt(config, () => client.authorizationCodeGrant(config, callback, {
    expectedState: checks.state
  , pkceCodeVerifier: checks.verifier
  }))
}

/** Trades a refresh token for a new access token */
export function refresh(config: Configuration, refresh_token: string): Promise<TokenResponse> {
  return attempt(config, () => client.refreshTokenGrant(config, refresh_token))
}

/** Revokes a token. Servers answer 200 even for unknown tokens (RFC 7009 2.2) */
export async function revoke(
  config: Configuration
, token: string
, hint?: 'access_token' | 'refresh_token'
): Promise<void> {
  if (!config.serverMetadata().revocation_endpoint) return
  await attempt(config, () => client.tokenRevocation(config, token, hint ? {token_type_hint: hint} : undefined))
}

/** Reads the claims of the signed in user */
export async function userinfo(config: Configuration, access_token: string): Promise<Claims> {
  if (!config.serverMetadata().userinfo_endpoint) return {}
  return attempt(config, () => client.fetchUserInfo(config, access_token, client.skipSubjectCheck))
}
