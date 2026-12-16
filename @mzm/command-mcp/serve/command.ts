/**
 * `mzm mcp serve`: runs a local MCP server that proxies to the hosted Mezmo MCP server
 * and authenticates with a Mezmo access key
 * @module
 */
import * as os from 'node:os'
import {debuglog} from 'node:util'
import {MZMCommand, EnumType, colors} from '@mzm/core'
import {AuthorizationError, InputError} from '@mzm/core/error'
import {ACCESS_KEY, DELEGATE_HEADER, delegateAccount} from '@mzm/core/resource/auth'
import {storage} from '@mzm/config'
import {MCP_PATH, serveHttp, serveStdio} from '../lib/proxy.ts'

const debug = debuglog('core:command:mcp:serve')

/** The hosted Mezmo MCP server, used when `core.host.mcp` is not set */
const DEFAULT_URL: string = 'https://mcp.mezmo.com/mcp'

/** The port `--transport http` listens on when `--port` is not given */
const DEFAULT_PORT: number = 9393

const Transport = new EnumType(['stdio', 'http'])

type ServeOptions = {
  transport: 'stdio' | 'http'
, token?: string
, url?: string
, port?: number
}

function parseUrl(value: string): URL {
  try {
    return new URL(value)
  } catch {
    throw InputError.from(
      `${colors.yellow(value)} is not a valid url. Pass a full url, such as ${colors.magenta(DEFAULT_URL)}`
    )
  }
}

// the last few characters are enough to tell keys apart without giving one away
function hint(key: string): string {
  return key.length > 8 ? `ending in ${key.slice(-4)}` : 'set'
}

function warnEnvironmentKey(): void {
  console.error(
    `${colors.yellow('warning')}: no ${colors.magenta('--token')} was given,`
    + ` using the access key from ${colors.magenta('MZM_ACCESS_KEY')} (${hint(ACCESS_KEY)})`
  )
}

function waitForSignal(): Promise<string> {
  return new Promise((resolve) => {
    process.once('SIGINT', () => resolve('SIGINT'))
    process.once('SIGTERM', () => resolve('SIGTERM'))
  })
}

const serve = new MZMCommand()
  .name('serve')
  .description([
    'Run a local MCP server that proxies to the Mezmo MCP server, for AI agents and editors.'
  , 'With the default stdio transport the agent starts mzm itself and talks to it over stdin and stdout.'
  , `With --transport http it listens on http://127.0.0.1:<port>${MCP_PATH} until it is stopped.`
  , 'Requests are authenticated with --token, or the key in MZM_ACCESS_KEY'
  ].join(os.EOL))
  .type('transport', Transport)
  .option(
    '-t, --transport <transport:transport>'
  , 'How MCP clients connect to the proxy'
  , {default: 'stdio'}
  )
  .option('--token <token:string>', 'Access key to authenticate with. Defaults to MZM_ACCESS_KEY')
  .option('--url <url:string>', `MCP server to proxy to. Defaults to the core.host.mcp setting, ${DEFAULT_URL}`)
  .option('-p, --port <port:integer>', `Port to listen on with --transport http. Defaults to ${DEFAULT_PORT}`)
  .example(
    'Add to an agent config (Claude Desktop, Cursor, Codex):'
  , '{"mcpServers": {"mezmo": {"command": "mzm", "args": ["mcp", "serve"]}}}'
  )
  .example('Add to Claude Code:', 'claude mcp add mezmo -- mzm mcp serve')
  .example(
    'Serve http://127.0.0.1:9393/mcp instead of stdio:'
  , 'mzm mcp serve --transport http'
  )
  .example('Act as an account of an enterprise:', 'mzm mcp serve --account 1234567890')
  .example('Use a local mcp-service and auth-proxy:', 'mzm mcp serve --url http://127.0.0.1:4000/mcp')
  .action(async function (options: ServeOptions) {
    if (options.port !== undefined && options.transport !== 'http') throw InputError.from(
      `${colors.magenta('--port')} can only be used with ${colors.magenta('--transport http')}`
    )

    const url = parseUrl(options.url ?? (await storage.getOne('core.host.mcp') as string | null) ?? DEFAULT_URL)
    const token = options.token ?? ACCESS_KEY
    debug('proxying to %s over %s', url.href, options.transport)

    // an enterprise key needs an account to act as, which is checked before anything is served
    const headers: Record<string, string> | null = token ? {Authorization: `Bearer ${token}`} : null
    const account_id = token ? await delegateAccount(token) : null
    if (headers && account_id) headers[DELEGATE_HEADER] = account_id

    if (options.transport === 'http') {
      const port = options.port ?? DEFAULT_PORT
      let server: ReturnType<typeof serveHttp>
      try {
        // a client can send its own key, so one is not required up front
        server = serveHttp({
          url: url
        , headers: headers
        , port: port
        , onFallback: options.token ? undefined : warnEnvironmentKey
        })
      } catch (error) {
        if ((error as {code?: string}).code !== 'EADDRINUSE') throw error
        throw InputError.from(
          `Port ${colors.yellow(String(port))} is already in use. Pass a different port with ${colors.magenta('--port')}`
        )
      }
      console.log(`${server.url.origin}${MCP_PATH}`)
      const signal = await waitForSignal()
      debug('received %s, stopping', signal)
      await server.stop(true)
      return
    }

    if (!headers) throw AuthorizationError.from(
      `Pass an access key with ${colors.magenta('--token')} or set the environment variable ${colors.magenta('MZM_ACCESS_KEY')}`
    )
    if (!options.token) warnEnvironmentKey()

    const proxy = await serveStdio({
      url: url
    , headers: headers
    , report: (message: string) => console.error(`${colors.red('error')}: ${message}`)
    })
    waitForSignal().then((signal: string) => {
      debug('received %s, stopping', signal)
      return proxy.close()
    })
    await proxy.closed
  })

export {serve}
