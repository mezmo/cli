import {debuglog} from 'node:util'
const log = debuglog('config:migrate')

// upstream of `mzm mcp serve`, the hosted Mezmo MCP server
export async function up(context: any) {
  const store = context.store

  log('setting initial value for core.host.mcp')
  await store.set('core.host.mcp', 'https://mcp.mezmo.com/mcp')
}

export async function down(context: any) {
  await context.store.unset('core.host.mcp')
}
