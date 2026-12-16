/**
 * A local proxy to a remote MCP server that speaks streamable HTTP, such as the hosted Mezmo MCP server.
 *
 * `serveStdio` bridges an MCP client that starts the proxy as a child process and talks to it over
 * stdin and stdout. `serveHttp` is a reverse proxy for clients that speak streamable HTTP themselves.
 * Both pass messages through untouched, so the tools a client sees are always the ones the remote
 * server offers. They only add the credentials the remote server expects
 *
 * @module
 */
import {debuglog} from 'node:util'
import type {Readable, Writable} from 'node:stream'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {StreamableHTTPClientTransport, StreamableHTTPError} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {ErrorCode, isJSONRPCRequest, isJSONRPCResultResponse} from '@modelcontextprotocol/sdk/types.js'
import type {JSONRPCMessage, RequestId} from '@modelcontextprotocol/sdk/types.js'

const debug = debuglog('mcp:proxy')

/** The path the http transport serves the MCP endpoint on */
export const MCP_PATH: string = '/mcp'

// hosts a page in a browser can be served from on this machine. Requests from any
// other origin are refused, so a web page cannot use the credentials the proxy adds
const LOOPBACK: Set<string> = new Set(['localhost', '127.0.0.1', '[::1]'])

// headers that describe the connection to the proxy rather than the request itself.
// accept-encoding is dropped as fetch decompresses the response body it is given
const REQUEST_HOP_HEADERS: Array<string> = [
  'host'
, 'origin'
, 'referer'
, 'connection'
, 'keep-alive'
, 'content-length'
, 'transfer-encoding'
, 'accept-encoding'
]

const RESPONSE_HOP_HEADERS: Array<string> = [
  'connection'
, 'keep-alive'
, 'content-length'
, 'content-encoding'
, 'transfer-encoding'
]

/** A running proxy */
type Proxy = {
  /** Settles once the proxy has shut down */
  closed: Promise<void>
  /** Shuts the proxy down, ending the remote session if the server keeps one */
  close: () => Promise<void>
}

/** Options for {@link serveStdio} */
type StdioOptions = {
  /** The remote MCP endpoint */
  url: URL
  /** Headers sent with every request to the remote server, such as Authorization */
  headers: Record<string, string>
  /** Defaults to `process.stdin` */
  stdin?: Readable
  /** Defaults to `process.stdout`. Nothing but protocol messages is written to it */
  stdout?: Writable
  /** Called with problems the client should not see as protocol messages. Defaults to the debug log */
  report?: (message: string) => void
}

/** Options for {@link serveHttp} */
type HttpOptions = {
  /** The remote MCP endpoint */
  url: URL
  /**
   * Headers added to a request that does not carry its own Authorization header.
   * When null, such a request is refused
   */
  headers: Record<string, string> | null
  /** The port to listen on. 0 picks a free one */
  port: number
  /** The address to listen on. Defaults to 127.0.0.1 */
  hostname?: string
  /** Called the first time a request is sent with {@link HttpOptions.headers} */
  onFallback?: () => void
}

/**
 * Describes a failed request to the remote server in terms a person can act on
 *
 * @param error The error the request failed with
 * @param url The remote MCP endpoint
 */
function describe(error: unknown, url: URL): string {
  if (error instanceof StreamableHTTPError) {
    const status = error.code ?? -1
    if (status === 401) return (
      `The MCP server at ${url.origin} rejected the access key (401 Unauthorized).`
      + ' Check the key passed with --token or set in MZM_ACCESS_KEY'
    )
    if (status === 403) return (
      `The MCP server at ${url.origin} did not allow the request (403 Forbidden).`
      + ' The access key may not have permission for it, or the account may not be able to use the Mezmo MCP server'
    )
    if (status > 0) return `The MCP server at ${url.origin} responded with ${status}: ${error.message}`
    return error.message
  }
  const message = error instanceof Error ? error.message : String(error)
  return `Unable to reach the MCP server at ${url.href}: ${message}`
}

/**
 * Builds the JSON-RPC error a client receives when its request could not be passed on
 *
 * @param id The id of the request that failed
 * @param error The error the request failed with
 * @param url The remote MCP endpoint
 */
function errorResponse(id: RequestId, error: unknown, url: URL): JSONRPCMessage {
  return {
    jsonrpc: '2.0'
  , id: id
  , error: {code: ErrorCode.InternalError, message: describe(error, url)}
  }
}

/**
 * Bridges an MCP client on stdin and stdout to a remote MCP server over streamable HTTP.
 * The proxy closes when stdin ends or {@link Proxy.close} is called
 *
 * @param options How to reach the remote server, and the streams to use
 */
export async function serveStdio(options: StdioOptions): Promise<Proxy> {
  const {url, headers} = options
  const stdin: Readable = options.stdin ?? process.stdin
  const stdout: Writable = options.stdout ?? process.stdout
  const report = options.report ?? ((message: string) => debug(message))

  const local = new StdioServerTransport(stdin, stdout)
  const remote = new StreamableHTTPClientTransport(url, {requestInit: {headers}})
  const {promise: closed, resolve} = Promise.withResolvers<void>()
  let closing: boolean = false

  async function close(): Promise<void> {
    if (closing) return closed
    closing = true
    stdin.off('end', onEnd)
    debug('closing proxy')
    if (remote.sessionId) await remote.terminateSession().catch((error: unknown) => {
      debug('unable to end the remote session: %O', error)
    })
    await Promise.allSettled([remote.close(), local.close()])
    resolve()
    return closed
  }

  function onEnd(): void {
    debug('stdin ended')
    close()
  }

  function reply(message: JSONRPCMessage): void {
    local.send(message).catch((error: unknown) => {
      debug('unable to write to stdout: %O', error)
    })
  }

  remote.onmessage = (message: JSONRPCMessage) => {
    // the version agreed on in the handshake is sent as a header on every later request
    if (isJSONRPCResultResponse(message)) {
      const result = message.result as {protocolVersion?: unknown, serverInfo?: unknown}
      if (typeof result.protocolVersion === 'string' && result.serverInfo) {
        debug('protocol version %s', result.protocolVersion)
        remote.setProtocolVersion(result.protocolVersion)
      }
    }
    reply(message)
  }

  // failed requests are reported where they are sent. This sees the
  // rest, such as a stream from the server that was cut off
  remote.onerror = (error: Error) => {
    if (error instanceof StreamableHTTPError && error.code === 405) return
    if (closing) return
    report(describe(error, url))
  }

  local.onerror = (error: Error) => {
    report(`Unable to read a message from the MCP client: ${error.message}`)
  }

  local.onmessage = (message: JSONRPCMessage) => {
    remote.send(message).catch((error: unknown) => {
      if (closing) return
      // a notification has no response to carry the error, so it is only reported
      if (isJSONRPCRequest(message)) reply(errorResponse(message.id, error, url))
    })
  }

  await remote.start()
  await local.start()
  stdin.once('end', onEnd)
  debug('proxying stdio to %s', url.href)
  return {closed, close}
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    return LOOPBACK.has(new URL(origin).hostname)
  } catch {
    return false
  }
}

function jsonError(status: number, message: string): Response {
  return Response.json({jsonrpc: '2.0', id: null, error: {code: ErrorCode.InternalError, message}}, {status})
}

/**
 * Serves a streamable HTTP MCP endpoint at {@link MCP_PATH} that forwards every request to a remote
 * MCP server. A request that carries its own Authorization header is passed on as it is,
 * any other has {@link HttpOptions.headers} added
 *
 * @param options How to reach the remote server, and where to listen
 */
export function serveHttp(options: HttpOptions): ReturnType<typeof Bun.serve> {
  const {url, headers: fallback, onFallback} = options
  let warned: boolean = false

  return Bun.serve({
    hostname: options.hostname ?? '127.0.0.1'
  , port: options.port
    // responses can be event streams that stay open for as long as the client wants
  , idleTimeout: 0
  , async fetch(request: Request): Promise<Response> {
      const incoming = new URL(request.url)
      debug('%s %s', request.method, incoming.pathname)
      if (incoming.pathname !== MCP_PATH) return jsonError(404, `The MCP endpoint is ${MCP_PATH}`)

      const origin = request.headers.get('origin')
      if (origin && !isLoopbackOrigin(origin)) {
        debug('refused request from origin %s', origin)
        return jsonError(403, `Requests from ${origin} are not allowed`)
      }

      const headers = new Headers(request.headers)
      for (const name of REQUEST_HOP_HEADERS) headers.delete(name)

      if (!headers.has('authorization')) {
        if (!fallback) return jsonError(
          401
        , 'No access key: send an Authorization header, or start the proxy with --token or MZM_ACCESS_KEY'
        )
        for (const [name, value] of Object.entries(fallback)) headers.set(name, value)
        if (!warned) {
          warned = true
          onFallback?.()
        }
      }

      const has_body = request.method !== 'GET' && request.method !== 'HEAD'
      let response: Response
      try {
        response = await fetch(url, {
          method: request.method
        , headers: headers
        , body: has_body ? await request.arrayBuffer() : undefined
        , redirect: 'manual'
        , signal: request.signal
        })
      } catch (error) {
        debug('upstream request failed: %O', error)
        return jsonError(502, describe(error, url))
      }

      const response_headers = new Headers(response.headers)
      for (const name of RESPONSE_HOP_HEADERS) response_headers.delete(name)
      return new Response(response.body, {
        status: response.status
      , statusText: response.statusText
      , headers: response_headers
      })
    }
  })
}
