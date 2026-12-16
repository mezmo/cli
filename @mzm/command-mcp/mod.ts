/**
 * The mcp command group: connects AI agents and editors to the Mezmo MCP server
 * @module
 */
import {MZMCommand} from '@mzm/core'
import {serve as ServeCommand} from './serve/command.ts'

const mcp = new MZMCommand()
  .name('mcp')
  .description('Connect AI agents and editors to the Mezmo MCP server.')
  .action(function () {
    this.showHelp()
  })
  .command('serve', ServeCommand)

export {mcp as McpCommand}
