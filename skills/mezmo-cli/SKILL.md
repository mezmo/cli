---
name: mezmo-cli
description: Investigates Mezmo logs, streams live Mezmo data, inspects accounts, views, and categories, manages view/category resources, uses the Mezmo assistant, connects AI agents to the Mezmo MCP server, and installs the Mezmo Governance plugins for coding agents via the mzm CLI. Use when the user wants Mezmo platform work done from the terminal.
---

# Mezmo CLI

Use `mzm` for Mezmo platform workflows from the terminal.

## Prerequisites

- Confirm `mzm` is installed before attempting Mezmo work: `mzm version`
- Confirm `MZM_ACCESS_KEY` is set before any API call: `printenv MZM_ACCESS_KEY`
- `mzm onboard` does not use `MZM_ACCESS_KEY`; it needs Python 3.9 or later instead (see [references/onboard.md](references/onboard.md)).
- If either prerequisite is missing, tell the user what is missing and stop. Do not invent an unsupported fallback transport.
- If `MZM_ACCESS_KEY` starts with `ste_` it is an enterprise access key. Commands run as the active account, so pick one first (see [references/setup.md](references/setup.md#enterprise-access-keys)).

## Quick Start

```bash
# inspect current Mezmo resources
mzm get account
mzm get category
mzm get view

# investigate historical logs
mzm log search "level:error" --from "1h ago" --to "now"

# stream live logs
mzm log tail --app production --level error

# reuse a saved view
mzm log search --with-view "production-errors" --from "1h ago"

# ask the Mezmo assistant
mzm ask "How do I filter logs by timestamp?"

# set up Mezmo Governance for coding agents
mzm onboard list
mzm onboard install claude-code --dry-run
mzm onboard doctor

# connect Claude Code to the Mezmo MCP server
claude mcp add mezmo -- mzm mcp serve
```

## Working Style

1. Start read-only. Prefer `mzm get ...`, `mzm log search`, and `mzm log tail` before any mutation.
2. Inspect the current state before editing or deleting views/categories. Resolve names to IDs first when the change is high-risk.
3. Prefer structured output when another command or script will consume the result:
   - `mzm get view -o json`
   - `mzm get view -q`
   - `mzm get account -q`
4. Use saved views for repeat investigations instead of retyping the same filters.
5. Use `mzm ask` when the user wants Mezmo product guidance or wants to continue an existing Mezmo assistant thread with `mzm ask --continue`.
6. `mzm onboard install` and `uninstall` change settings files for the user's coding agents. Run them with `--dry-run` first and confirm with the user before applying.
7. `mzm mcp serve` is started by the agent that uses it; do not run it in your own shell. Confirm with the user before adding it to an agent's MCP configuration, and keep access keys out of config files.

## Reference Files

- Read [references/setup.md](references/setup.md) for setup checks, installation expectations, and output-format choices.
- Read [references/logs.md](references/logs.md) for log search, tailing, saved views, and pagination.
- Read [references/resources.md](references/resources.md) for view/category lookup and safe CRUD workflows.
- Read [references/onboard.md](references/onboard.md) for installing, checking, and updating the Mezmo AI Agent plugins for coding agents.
- Read [references/mcp.md](references/mcp.md) for connecting coding agents and editors to the Mezmo MCP server with `mzm mcp serve`.
