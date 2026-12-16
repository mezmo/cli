# mzm mcp

Connect AI agents and editors to the [Mezmo MCP server](https://docs.mezmo.com/docs/mezmo-mcp).

## Table of Contents

- [Overview](#overview)
- [Subcommand: `mzm mcp serve`](#subcommand-mzm-mcp-serve)
- [Authentication](#authentication)
- [Agent Configuration](#agent-configuration)
- [Troubleshooting](#troubleshooting)

---

## Overview

The Mezmo MCP server, at `https://mcp.mezmo.com/mcp`, gives an agent tools for log analysis, root cause
analysis and pipeline management. `mzm mcp serve` runs a local MCP server that passes every message
through to it and adds your access key. Compared with `npx mcp-remote`:

- Node.js and `npx` are not needed
- The access key comes from `MZM_ACCESS_KEY`, so it does not have to be written into the agent's config file
- Enterprise access keys work, through `--account` or the active account (`mzm set account`)
- The tools are always the ones the Mezmo MCP server offers. Nothing is cached locally

---

## Subcommand: `mzm mcp serve`

### Syntax

```bash
mzm mcp serve [--transport stdio|http] [--port <port>] [--token <key>] [--url <url>] [--account <id>]
```

### Options

| Option | Description |
|--------|-------------|
| `-t, --transport <stdio\|http>` | How MCP clients connect. Default: `stdio` |
| `-p, --port <port>` | Port to listen on with `--transport http`. Default: `9393` |
| `--token <key>` | Access key to authenticate with. Default: `MZM_ACCESS_KEY` |
| `--url <url>` | MCP server to proxy to. Default: the `core.host.mcp` setting, `https://mcp.mezmo.com/mcp` |
| `--account <id>` | Act as an account of an enterprise (enterprise access keys only) |

### Transports

**stdio** (default): the agent starts `mzm mcp serve` itself and talks to it over stdin and stdout.
stdout carries only MCP messages; warnings and errors go to stderr, which most agents keep in their MCP logs.
The proxy exits when the agent closes stdin, or on `SIGINT` or `SIGTERM`.

**http**: `mzm mcp serve --transport http` listens on `http://127.0.0.1:9393/mcp`, prints that url to stdout,
and runs until it is stopped. It listens on `127.0.0.1` only and refuses requests a web page on another
origin sends, so a site in your browser cannot use your key through it.

---

## Authentication

The proxy sends the access key to the Mezmo MCP server as `Authorization: Bearer <key>`. The key is,
in order:

1. With `--transport http` only: the `Authorization` header a client sends, which is passed on unchanged
2. The key passed with `--token`
3. The key in `MZM_ACCESS_KEY`. When this key is used, a warning that shows its last four characters is
   written to stderr, so you can tell which key the agent runs with. With `--transport http` the warning is
   written the first time a client request uses it

With an enterprise access key (`ste_`), requests act as the account given with `--account`, `MZM_ACCOUNT_ID`,
or the active account set with `mzm set account`. The proxy will not start without one.

---

## Agent Configuration

### Agents that start MCP servers (Claude Desktop, Cursor, Codex, Gemini CLI, ...)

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

If the agent does not start servers with your shell's environment, set the key in the entry's `env`,
or pass it in `args` with `--token`:

```json
{
  "mcpServers": {
    "mezmo": {
      "command": "mzm",
      "args": ["mcp", "serve"],
      "env": {"MZM_ACCESS_KEY": "<access key>"}
    }
  }
}
```

### Claude Code

```bash
claude mcp add mezmo -- mzm mcp serve
```

### Codex (`~/.codex/config.toml`)

```toml
[mcp_servers.mezmo]
command = "mzm"
args = ["mcp", "serve"]
```

### Clients that connect over HTTP

```bash
mzm mcp serve --transport http
```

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

### Local development of mcp-service

Point the proxy at a local `mcp-service` and `auth-proxy`:

```bash
mzm mcp serve --url http://127.0.0.1:4000/mcp
# or for every run
mzm config set core.host.mcp http://127.0.0.1:4000/mcp
```

---

## Troubleshooting

| Problem | What to check |
|---------|---------------|
| `rejected the access key (401 Unauthorized)` | The key in `--token` or `MZM_ACCESS_KEY` is wrong or revoked. The stderr warning shows its last four characters |
| `did not allow the request (403 Forbidden)` | The key does not have permission for the tool, or the account cannot use the Mezmo MCP server |
| `An enterprise access key requires an active account` | Run `mzm set account`, or pass `--account <id>` |
| `Unable to reach the MCP server` | Network access to `mcp.mezmo.com`, or the `--url` / `core.host.mcp` value |
| `EADDRINUSE` with `--transport http` | Another program uses the port. Pass `--port` |

To see what the proxy does, set `NODE_DEBUG=mcp:proxy` (add `,core:command:mcp:serve` for the command).
