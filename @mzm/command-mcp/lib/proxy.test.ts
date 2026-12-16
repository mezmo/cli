import {test, describe, beforeAll, afterAll} from 'bun:test'
import {assertEquals, assertMatch, assertRejects, assertStringIncludes} from '@std/assert'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {Server} from '@modelcontextprotocol/sdk/server/index.js'
import {WebStandardStreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import {CallToolRequestSchema, ListToolsRequestSchema} from '@modelcontextprotocol/sdk/types.js'
import {AuthorizationError} from '@mzm/core/error'
import {MCP_PATH, serveHttp} from './proxy.ts'

const MAIN: string = path.resolve(import.meta.dir, '..', '..', '..', 'main.ts')
const GOOD_TOKEN: string = 'good-token-1234'

type Seen = {method: string, authorization: string | null, delegate: string | null}

// a real streamable http MCP server, stateless like the hosted one. It accepts one
// access key, has an echo tool that reports progress, and records what it was sent
function upstream() {
  const seen: Array<Seen> = []
  const server = Bun.serve({
    hostname: '127.0.0.1'
  , port: 0
  , async fetch(request: Request): Promise<Response> {
      seen.push({
        method: request.method
      , authorization: request.headers.get('authorization')
      , delegate: request.headers.get('x-delegate-account-id')
      })
      if (!request.headers.get('authorization')?.startsWith('Bearer ')) return new Response('missing', {status: 400})
      if (request.headers.get('authorization') !== `Bearer ${GOOD_TOKEN}` && request.headers.get('authorization') !== 'Bearer ste_enterprise') {
        return new Response('Unauthorized', {status: 401})
      }

      const mcp = new Server({name: 'upstream', version: '1.0.0'}, {capabilities: {tools: {}}})
      mcp.setRequestHandler(ListToolsRequestSchema, async () => {
        return {tools: [{name: 'echo', description: 'echo', inputSchema: {type: 'object', properties: {text: {type: 'string'}}}}]}
      })
      mcp.setRequestHandler(CallToolRequestSchema, async (call, extra) => {
        const token = call.params._meta?.progressToken
        if (token !== undefined) {
          await extra.sendNotification({method: 'notifications/progress', params: {progressToken: token, progress: 1, total: 1}})
        }
        return {content: [{type: 'text', text: String(call.params.arguments?.text)}]}
      })
      const transport = new WebStandardStreamableHTTPServerTransport({sessionIdGenerator: undefined})
      await mcp.connect(transport)
      return transport.handleRequest(request)
    }
  })
  return {server, seen, url: new URL(`${server.url.origin}${MCP_PATH}`)}
}

function tempHome(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mzm-mcp-test-'))
}

async function connect(transport: StdioClientTransport | StreamableHTTPClientTransport): Promise<Client> {
  const client = new Client({name: 'test', version: '1.0.0'})
  await client.connect(transport)
  return client
}

async function echo(client: Client): Promise<{text: string, progress: number}> {
  let progress = 0
  const result = await client.callTool({name: 'echo', arguments: {text: 'hello'}}, undefined, {
    onprogress: () => { progress++ }
  })
  const [content] = result.content as Array<{text: string}>
  return {text: content.text, progress}
}

describe('mzm mcp serve --transport stdio', () => {
  let remote: ReturnType<typeof upstream>
  let home: string

  beforeAll(() => {
    remote = upstream()
    home = tempHome()
  })

  afterAll(async () => {
    await remote.server.stop(true)
    fs.rmSync(home, {recursive: true, force: true})
  })

  function stdio(args: Array<string>, env: Record<string, string> = {}): StdioClientTransport {
    return new StdioClientTransport({
      command: process.execPath
    , args: [MAIN, 'mcp', 'serve', '--url', remote.url.href, ...args]
    , env: {HOME: home, NO_COLOR: '1', ...env}
    , stderr: 'pipe'
    })
  }

  test('passes requests, results and progress through', async () => {
    remote.seen.length = 0
    const client = await connect(stdio(['--token', GOOD_TOKEN]))
    try {
      const {tools} = await client.listTools()
      assertEquals(tools.map((tool) => tool.name), ['echo'], 'tools come from the remote server')
      assertEquals(await echo(client), {text: 'hello', progress: 1}, 'result and progress notification')
    } finally {
      await client.close()
    }
    assertEquals(
      remote.seen.filter((seen) => seen.authorization !== `Bearer ${GOOD_TOKEN}`)
    , []
    , 'every request carries the token as a bearer token'
    )
    assertEquals(remote.seen.filter((seen) => seen.delegate), [], 'a regular key is not delegated')
  })

  test('delegates an enterprise key to the active account', async () => {
    remote.seen.length = 0
    const client = await connect(stdio(['--token', 'ste_enterprise', '--account', '1234567890']))
    try {
      await client.listTools()
    } finally {
      await client.close()
    }
    assertEquals(
      remote.seen.filter((seen) => seen.delegate !== '1234567890')
    , []
    , 'every request is delegated'
    )
  })

  test('a rejected key becomes an error the client can show', async () => {
    const transport = stdio(['--token', 'wrong-token'])
    const error = await assertRejects(() => connect(transport))
    assertStringIncludes(String(error), 'rejected the access key (401 Unauthorized)')
    await transport.close()
  })

  test('warns when the key comes from MZM_ACCESS_KEY, and exits when stdin ends', async () => {
    const child = Bun.spawn([process.execPath, MAIN, 'mcp', 'serve', '--url', remote.url.href], {
      env: {PATH: process.env.PATH ?? '', HOME: home, NO_COLOR: '1', MZM_ACCESS_KEY: GOOD_TOKEN}
    , stdin: 'pipe'
    , stdout: 'pipe'
    , stderr: 'pipe'
    })
    child.stdin.end()
    assertEquals(await child.exited, 0, 'exit code')
    assertEquals(await new Response(child.stdout).text(), '', 'nothing but protocol messages on stdout')
    assertMatch(
      await new Response(child.stderr).text()
    , /warning: no --token was given, using the access key from MZM_ACCESS_KEY \(ending in 1234\)/
    )
  })

  test('does not warn when --token is given', async () => {
    const child = Bun.spawn([process.execPath, MAIN, 'mcp', 'serve', '--url', remote.url.href, '--token', GOOD_TOKEN], {
      env: {PATH: process.env.PATH ?? '', HOME: home, NO_COLOR: '1', MZM_ACCESS_KEY: 'other-key-9999'}
    , stdin: 'pipe'
    , stdout: 'pipe'
    , stderr: 'pipe'
    })
    child.stdin.end()
    assertEquals(await child.exited, 0, 'exit code')
    assertEquals(await new Response(child.stderr).text(), '', 'no warning')
  })

  test('refuses to start without an access key', async () => {
    const child = Bun.spawn([process.execPath, MAIN, 'mcp', 'serve', '--url', remote.url.href], {
      env: {PATH: process.env.PATH ?? '', HOME: home, NO_COLOR: '1'}
    , stdin: 'pipe'
    , stdout: 'pipe'
    , stderr: 'pipe'
    })
    child.stdin.end()
    assertEquals(await child.exited, AuthorizationError.exit_code, 'exit code')
    assertStringIncludes(await new Response(child.stderr).text(), 'Pass an access key with --token or set the environment variable MZM_ACCESS_KEY')
  })
})

describe('mzm mcp serve --transport http', () => {
  let remote: ReturnType<typeof upstream>
  let proxy: ReturnType<typeof serveHttp>
  let fallbacks = 0
  let url: URL

  beforeAll(() => {
    remote = upstream()
    proxy = serveHttp({
      url: remote.url
    , headers: {Authorization: `Bearer ${GOOD_TOKEN}`, 'x-delegate-account-id': 'fallback-account'}
    , port: 0
    , onFallback: () => { fallbacks++ }
    })
    url = new URL(`${proxy.url.origin}${MCP_PATH}`)
  })

  afterAll(async () => {
    await proxy.stop(true)
    await remote.server.stop(true)
  })

  test('adds the proxy key to a client that sends none', async () => {
    remote.seen.length = 0
    const client = await connect(new StreamableHTTPClientTransport(url))
    try {
      assertEquals(await echo(client), {text: 'hello', progress: 1}, 'result and progress notification')
      await client.listTools()
    } finally {
      await client.close()
    }
    assertEquals(
      remote.seen.filter((seen) => seen.authorization !== `Bearer ${GOOD_TOKEN}` || seen.delegate !== 'fallback-account')
    , []
    , 'every request uses the proxy key'
    )
    assertEquals(fallbacks, 1, 'the fallback is reported once')
  })

  test('passes on the key a client sends', async () => {
    remote.seen.length = 0
    const client = await connect(new StreamableHTTPClientTransport(url, {
      requestInit: {headers: {Authorization: 'Bearer ste_enterprise'}}
    }))
    try {
      await client.listTools()
    } finally {
      await client.close()
    }
    assertEquals(
      remote.seen.filter((seen) => seen.authorization !== 'Bearer ste_enterprise' || seen.delegate !== null)
    , []
    , 'the client key is used and not delegated by the proxy'
    )
  })

  test('refuses requests from a web page on another origin', async () => {
    const response = await fetch(url, {method: 'POST', headers: {origin: 'https://example.com'}, body: '{}'})
    assertEquals(response.status, 403)
  })

  test('allows requests from a local origin', async () => {
    const response = await fetch(url, {
      method: 'POST'
    , headers: {origin: 'http://localhost:3000', 'content-type': 'application/json', accept: 'application/json, text/event-stream'}
    , body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'ping'})
    })
    assertEquals(response.status, 200)
    await response.body?.cancel()
  })

  test('only serves the MCP path', async () => {
    const response = await fetch(new URL('/other', url))
    assertEquals(response.status, 404)
  })

  test('without a key of its own, refuses a client that sends none', async () => {
    const bare = serveHttp({url: remote.url, headers: null, port: 0})
    try {
      const response = await fetch(`${bare.url.origin}${MCP_PATH}`, {method: 'POST', body: '{}'})
      assertEquals(response.status, 401)
    } finally {
      await bare.stop(true)
    }
  })

  test('reports a remote server that cannot be reached', async () => {
    const unreachable = serveHttp({url: new URL('http://127.0.0.1:1/mcp'), headers: null, port: 0})
    try {
      const response = await fetch(`${unreachable.url.origin}${MCP_PATH}`, {
        method: 'POST'
      , headers: {authorization: 'Bearer x'}
      , body: '{}'
      })
      assertEquals(response.status, 502)
      const body = await response.json() as {error: {message: string}}
      assertStringIncludes(body.error.message, 'Unable to reach the MCP server at http://127.0.0.1:1/mcp')
    } finally {
      await unreachable.stop(true)
    }
  })
})
