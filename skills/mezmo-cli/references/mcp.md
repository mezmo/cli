# MCP

Use `mzm mcp serve` to connect a coding agent or editor to the [Mezmo MCP server](https://docs.mezmo.com/docs/mezmo-mcp),
which gives the agent tools for log analysis, root cause analysis and pipeline management. It runs a local MCP server
that passes every message through to `https://mcp.mezmo.com/mcp` and adds the user's access key. It replaces
`npx mcp-remote`: Node.js is not needed, and the key does not have to be written into the agent's config file.

## Preconditions

- `MZM_ACCESS_KEY` must be set in the environment the agent starts `mzm` with, or the key passed with `--token`.
- With an enterprise access key (`ste_`) the proxy needs an account to act as: `--account <id>`, `MZM_ACCOUNT_ID`,
  or the active account from `mzm set account` (see [setup.md](setup.md#enterprise-access-keys)). It will not start
  without one.
- Never ask the user to paste an access key into the conversation, and do not write one into a config file unless
  the user asks for it.

## Do Not Run It in Your Own Shell

`mzm mcp serve` is a server. With the default stdio transport it waits for MCP messages on stdin, and the agent that
uses it starts it. Running it from a shell tool blocks until stdin closes and does nothing useful. To connect an
agent, add it to that agent's MCP configuration instead.

## Agent Configuration

Changing an agent's MCP configuration changes the user's setup. Show the change and confirm with the user first.

```bash
# Claude Code
claude mcp add mezmo -- mzm mcp serve
```

Agents configured with an `mcpServers` JSON file (Claude Desktop, Cursor, Gemini CLI, ...):

```json
{
  "mcpServers": {
    "mezmo": {
      "command": "mzm",
      "args": ["mcp", "serve"]
    }
  }
}
```

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.mezmo]
command = "mzm"
args = ["mcp", "serve"]
```

If the agent does not start servers with the user's shell environment, `MZM_ACCESS_KEY` will be missing. Have the user
set it in the entry's `env` block or pass `--token` in `args` themselves. For an enterprise key, add
`"--account", "<account-id>"` to `args`.

## HTTP Transport

For clients that connect to a url rather than starting a program:

```bash
mzm mcp serve --transport http            # http://127.0.0.1:9393/mcp
mzm mcp serve --transport http --port 9400
```

It prints the url to stdout and runs until it is stopped, so start it in the background or a separate terminal. It
listens on `127.0.0.1` only. A client may send its own `Authorization` header, which is passed on unchanged;
otherwise `--token` or `MZM_ACCESS_KEY` is used.

```json
{
  "mcpServers": {
    "mezmo": {
      "type": "http",
      "url": "http://127.0.0.1:9393/mcp"
    }
  }
}
```

## Other Servers

`--url`, or the `core.host.mcp` setting, points the proxy at another MCP server, such as a local `mcp-service`:

```bash
mzm mcp serve --url http://127.0.0.1:4000/mcp
mzm config set core.host.mcp http://127.0.0.1:4000/mcp
```

## Troubleshooting

Errors and warnings go to stderr, which most agents keep in their MCP server logs. When the key comes from
`MZM_ACCESS_KEY`, a warning shows its last four characters, so the user can tell which key the agent runs with.

| Problem | What to check |
|---------|---------------|
| `rejected the access key (401 Unauthorized)` | The key in `--token` or `MZM_ACCESS_KEY` is wrong or revoked |
| `did not allow the request (403 Forbidden)` | The key lacks permission for the tool, or the account cannot use the Mezmo MCP server |
| `An enterprise access key requires an active account` | Run `mzm set account`, or pass `--account <id>` |
| `Unable to reach the MCP server` | Network access to `mcp.mezmo.com`, or the `--url` / `core.host.mcp` value |
| `Port ... is already in use` with `--transport http` | Another program uses the port. Pass `--port` |

Set `NODE_DEBUG=mcp:proxy,core:command:mcp:serve` to see what the proxy does.
