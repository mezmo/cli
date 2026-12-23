# Mezmo CLI
<!-- ALL-CONTRIBUTORS-BADGE:START - Do not remove or modify this section -->
[![All Contributors](https://img.shields.io/badge/all_contributors-7-orange.svg?style=flat-square)](#contributors-)
<!-- ALL-CONTRIBUTORS-BADGE:END -->

> [!CAUTION]
> This application is still considered "beta". Its interfaces and/or its stability is subject to change in breaking ways

A powerful command-line interface for interacting with the Mezmo observability platform.
Manage logs, views, configurations, and leverage AI-powered assistance directly from your terminal.

## Features

- **Log Management**: Search, tail, and analyze logs in real-time
- **View Management**: Create, edit, delete, and manage log views
- **AI-Powered Assistant**: Ask questions and get intelligent assistance
- **Resource Management**: Manage various Mezmo platform resources via YAML/JSON definitions
- **Account Management**: View and manage account information, including enterprise child accounts
- **Configuration Management**: Customize CLI behavior and settings
- **Shell Completions**: Auto-completion support for enhanced productivity

## Available Commands

| Command | Description |
|---------|-------------|
| `mzm ask` | Interact with the Mezmo AI assistant |
| `mzm completions` | Generate shell completion scripts |
| `mzm config` | Manage CLI configuration |
| `mzm create` | Create resources from definitions |
| `mzm delete` | Delete resources |
| `mzm edit` | Edit existing resources |
| `mzm get` | Retrieve and display resources |
| `mzm log` | Interact with log data |
| `mzm onboard` | Install the Mezmo Governance plugins for your coding agents |
| `mzm set` | Set the active value of a resource, such as the active account |
| `mzm upgrade` | Upgrade the CLI to the latest version |
| `mzm version` | Display version information |

### Subcommands

#### Log Commands
- `mzm log search` - Search through historical logs with pagination
- `mzm log tail` - Stream logs in real-time

#### Onboard Commands
Install the [Mezmo agent plugins](https://github.com/mezmo/agent-plugins) for coding agents such as Claude Code, Codex and Cursor. Needs Python 3.9 or later. mzm keeps a copy of the plugins and hands off to its `mezmo-governance` program; it never stores your Mezmo Governance token. After an install, run `/mezmo:setup governance` in Claude Code, or export `MEZMO_GOVERNANCE_URL` and `MEZMO_GOVERNANCE_TOKEN` in the shell that starts the agent.
- `mzm onboard list` - The supported agents, whether each is on your `PATH`, and whether the plugin is installed for it
- `mzm onboard install [agent...] [--all] [--dry-run]` - Install the plugin for one or more agents
- `mzm onboard uninstall [agent...] [--all] [--dry-run]` - Remove the plugin from one or more agents
- `mzm onboard doctor [agent...] [--probe]` - Check the settings, Mezmo, and each agent's plugin
- `mzm onboard update` - Download the latest plugins and install them again for every agent they are installed for

#### Get Commands
- `mzm get account [id]` - Display account information. The active account is marked in the `ACTIVE` column
  - For enterprise access keys, the active account is the selected account
  - For all other access keys, the active account is the account the access key belongs to
- `mzm get category [id | name]` - List or get specific categories
- `mzm get conversation [id]` - List AI conversations or get a specific one
- `mzm get view [id | name]` - List or get specific views

#### Set Commands
- `mzm set account [id | name]` - Select the active account of an enterprise by id or company name. Names do not need to be exact, and you choose when more than one account matches. Without an argument, choose from all of the accounts of the enterprise. Enterprise access keys only

#### Auth Commands
- `mzm auth login` - Sign in to Mezmo through the browser
- `mzm auth status` - Show how commands authenticate, who is signed in, their account, and when the token expires
- `mzm auth logout` - Sign out

#### Config Commands
- `mzm config get <key>` - Display configuration values
- `mzm config set <key> <value>` - Set configuration values

#### Create Commands
- `mzm create -f <file>` - Create resources from a file
- `mzm create category` - Create a category from a template
- `mzm create view` - Create a view from a template

#### Edit Commands
- `mzm edit category [id | name]` - Edit a category resource
- `mzm edit view [id | name]` - Edit a view resource

#### Delete Commands
- `mzm delete -f <file>` - Delete resources from a file
- `mzm delete category <id...>` - Delete one or more categories
- `mzm delete conversation <id...>` - Delete one or more conversations
- `mzm delete view <id...>` - Delete one or more views

## Prerequisites

- **Mezmo Account**: Active account with API access

### Environment Variables

The Mezmo CLI uses the following environment variables:

| Variable | Required | Description | Default |
|----------|----------|-------------|---------|
| `MZM_ACCESS_KEY` | No | Access key for the Mezmo platform API. Used instead of the sign in from `mzm auth login` when it is set. One of the two is required for all API operations | None |
| `MZM_AUTH_HOST` | No | Host `mzm auth login` signs in with. Overrides the `core.host.auth` setting, and is overridden by `--host` | `https://id.mezmo.com` |
| `MZM_ACCOUNT_ID` | No | Account to run commands as. Enterprise access keys only. Overrides the account selected with `mzm set account`, and is overridden by `--account` | None |
| `MZM_CONF_<KEY>` | No | Overrides a configuration setting for every command run with it set. See [Configuration Overrides](#configuration-overrides) | None |
| `EDITOR` | No | Specifies the text editor to use when editing resources with `mzm edit` command | `vi` (Unix/Linux/macOS) or `notepad.exe` (Windows) |

**Note**: The CLI also respects standard system environment variables like `HOME` for determining configuration file locations.

### System Access Requirements

The Mezmo CLI requires the following system permissions and access:

#### File System Access

| Operation | Location | Purpose |
|-----------|----------|---------|
| **Read/Write** | `~/.config/mezmo/mzm.cfg` | Store CLI configuration and local data |
| **Read/Write/Delete** | System temp directory | Temporary files for editing operations |
| **Read** | User-specified paths | Reading resource definition files |
| **Read/Write/Delete** | System keychain | The sign in from `mzm auth login` |
| **Create Directory** | `~/.config/mezmo/` | Initial configuration setup |
| **Read/Write/Delete** | `~/.config/mezmo/onboard/` | Copies of the Mezmo agent plugins (`mzm onboard`) |

#### Network Access

The CLI requires HTTPS access to the following Mezmo API endpoints:

- **API Host**: `https://api.mezmo.com` (configurable)
  - View management operations (GET, POST, PUT, DELETE)
  - Account information retrieval
  - AI assistant interactions
- **Stream Host**: `https://tail.mezmo.com` (configurable)
  - Real-time log streaming via WebSocket
  - Log search and retrieval
- **Sign in Host**: `https://id.mezmo.com` (configurable)
  - Signing in, and renewing the sign in (`mzm auth`)
- **GitHub**: `https://api.github.com` and `https://codeload.github.com`
  - Finding and downloading the Mezmo agent plugins (`mzm onboard`)

#### Process Permissions

- **Subprocess Spawning**: Required for launching external text editors (`$EDITOR`), your browser for `mzm auth login`, and Python for `mzm onboard`
- **Local Port**: `mzm auth login` listens on a random port of `127.0.0.1` until the sign in finishes
- **Standard I/O**: Access to stdin, stdout, and stderr for command interaction

#### Security Considerations

- All API communications require authentication via `mzm auth login` or `MZM_ACCESS_KEY`
- The CLI uses Token Bearer authentication for API requests
- Network timeouts: 3 seconds for standard API calls, 10 minutes for AI operations
- No elevated system privileges (sudo/admin) required for normal operation

## Installation

### Option 1: Download Pre-compiled Binary (Recommended)

Download the appropriate binary for your platform from the [releases page](https://github.com/mezmo/cli/releases):

```bash
# macOS (Apple Silicon)
curl -LO https://github.com/mezmo/cli/releases/latest/download/mzm-darwin-aarch64
chmod +x mzm-darwin-aarch64
sudo mv mzm-darwin-aarch64 /usr/local/bin/mzm

# macOS (Intel)
curl -LO https://github.com/mezmo/cli/releases/latest/download/mzm-darwin-x86_64
chmod +x mzm-darwin-x86_64
sudo mv mzm-darwin-x86_64 /usr/local/bin/mzm

# Linux (x86_64)
curl -LO https://github.com/mezmo/cli/releases/latest/download/mzm-linux-x86_64
chmod +x mzm-linux-x86_64
sudo mv mzm-linux-x86_64 /usr/local/bin/mzm

# Linux (ARM64)
curl -LO https://github.com/mezmo/cli/releases/latest/download/mzm-linux-aarch64
chmod +x mzm-linux-aarch64
sudo mv mzm-linux-aarch64 /usr/local/bin/mzm

# Windows
# Download mzm-windows-x86_64.exe and add to PATH
```

#### System requirements

| Platform | Requirement |
|---|---|
| macOS | 13.0 or later, Apple Silicon or Intel |
| Linux | x86_64 or ARM64 with glibc 2.17 or later. Alpine and other musl based distributions are not supported |
| Windows | Windows 10 version 1809 or later, x86_64 |

Versions before 3.0.0 run on older systems. If you are on one of those systems, or upgraded and
the new version does not start, install the last 2.x release. Replace the file name with the one
for your platform:

```bash
curl -LO https://github.com/mezmo/cli/releases/download/v2.1.0/mzm-darwin-x86_64
```

#### Notes for Windows

The Windows executable is not signed. When it is downloaded with a browser, Windows SmartScreen
may stop it the first time it is run with "Windows protected your PC". Choose **More info**, then
**Run anyway**.

#### Notes for macOS

The macOS executables are signed and notarized. The settings file is a SQLite database opened with
the copy of SQLite that ships with macOS, which leaves `mzm.cfg-wal` and `mzm.cfg-shm` beside
`~/.config/mezmo/mzm.cfg`. That is expected, and they should be left alone.

### Option 2: Build from Source

```bash
# Clone the repository
git clone https://github.com/mezmo/cli.git
cd cli

# Install bun if not already installed. The version to use is in .bun-version
curl -fsSL https://bun.com/install | bash -s "bun-v$(cat .bun-version)"

# Install dependencies
bun install

# Compile the CLI for your platform
bun run compile:local

# Move binary to PATH
sudo mv mzm /usr/local/bin/
```

### Option 3: Run with Bun (Development)

```bash
# Clone the repository
git clone https://github.com/mezmo/cli.git
cd cli

# Install dependencies
bun install

# Run directly with bun
bun run local <command> [options]
```

## Configuration

### Initial Setup

**Set up Authentication**:

Sign in through your browser:

```bash
mzm auth login

# see who is signed in
mzm auth status

# sign out
mzm auth logout
```

You choose the account to use while signing in. See [mzm auth](doc/commands/auth.md) for details.

In scripts, CI, and on machines without a browser, set the `MZM_ACCESS_KEY` environment variable to a Mezmo platform
access key. It is used instead of the sign in when both are available.

```bash
# Set the access key for your current session
export MZM_ACCESS_KEY="your-access-key-here"

```
**Getting an Access Key:**
- It is recommended to use a Personal Access Key for better security and control
- Visit the [Mezmo documentation on IAM Service Keys](https://docs.mezmo.com/docs/ingestion-key#iam-service-keys) for detailed instructions on creating and managing access keys
- Personal Access Keys can be created and managed through your Mezmo User Preferences

### Enterprise Access Keys

Enterprise service access keys (prefixed with `ste_`) are not bound to a single account.
They provide access to every account under an enterprise. When one is used, commands are run on behalf
of the **active account**, sent to the API with the `x-delegate-account-id` header.

```bash
export MZM_ACCESS_KEY="ste_your-enterprise-key"

# list the child accounts of the enterprise
mzm get account

# select the active account by id
mzm set account b35eda6673

# or by company name. Names do not need to be exact, and when more than one
# account matches you will be prompted to choose
mzm set account "Acme Inc."
mzm set account "acme icn"

# or choose from all of the accounts of the enterprise
mzm set account

# all other commands now run as the active account
mzm get view

# run a single command as a different account
mzm get view --account 1234567890
mzm get view --account $(mzm get account "Acme Inc." -q)
MZM_ACCOUNT_ID=1234567890 mzm log search "level:error"
```

The active account is resolved in this order. The first one set is used:

1. `--account <id>`: the current command only
2. `MZM_ACCOUNT_ID`: every command run with it set
3. `mzm set account`: saved, used when neither of the above is set

`--account` and `MZM_ACCOUNT_ID` never change the account saved with `mzm set account`.
If there is no active account, commands fail and suggest how to choose one.
In scripts and CI, set `MZM_ACCOUNT_ID` or pass `--account`.

Switching accounts is reserved for enterprise access keys. With any other access key, the active account is the account
the key belongs to. With `mzm auth login` it is the account chosen while signing in. `mzm set account`, `--account`, and `MZM_ACCOUNT_ID` are rejected.

### Configuration Overrides

Any configuration setting can be overridden with an environment variable instead of
`mzm config set`. The variable name is the setting's key in upper case, with the dots replaced
by underscores, prefixed with `MZM_CONF_`:

| Setting | Environment Variable |
|---------|----------------------|
| `core.host.api` | `MZM_CONF_CORE_HOST_API` |
| `core.host.stream` | `MZM_CONF_CORE_HOST_STREAM` |
| `search.page.limit` | `MZM_CONF_SEARCH_PAGE_LIMIT` |

```bash
export MZM_CONF_CORE_HOST_API=https://api.example.com
mzm log search "level:error"
```

A setting is resolved in this order. The first one set is used:

1. A command line flag, where the command has one (`mzm log search --limit`)
2. `MZM_CONF_<KEY>`: every command run with it set
3. `mzm config set`: saved

Environment overrides never change the saved configuration. Values are read the same way as
`mzm config set`, so `true`, `false` and numbers are converted. An empty variable is ignored.
`mzm config get` shows where each value came from in its `Source` column.

### Shell Completions

Enable auto-completion for your shell:

```bash
# Bash
source <(mzm completions bash)

# Zsh
source <(mzm completions zsh)

# Fish
source (mzm completions fish | psub)
```

## Usage

### Getting Help

All commands and sub commands support the `-h` / `--help` flag for outputing
detailed instruction and examples for that specific command

```bash
# display help text for the main command
mzm

# display help for the log command
mzm log --help

# display help text for the log search command
mzm log search --help
```

### Working with Logs

**Search Logs**

```bash
# Basic search
mzm log search "error"

# Search with time range
mzm log search "database connection" --from "1h ago" --to "now"

# Search with filters
mzm log search "error" --app myapp --level error

# Export results
mzm log search "critical" --format json > results.json
```

**Stream Logs in Real-time**

```bash
# Tail all logs
mzm log tail

# Tail with filters
mzm log tail --app production --level warn --leve error

# Tail specific hosts
mzm log tail --host server1 --host server2

# Tail with custom query
mzm log tail "status:500"
```

### Managing Views

Views are sets of predefined search queries and filters that help you better interact
with your data. They are an essential part of leveraging the mezmo platform. As such, we have
tried to make it exceptionally easy to manage and use them.

**List Views**
```bash
# List all views
mzm get view

# Get specific view details
mzm get view <view-id>

# Output as JSON
mzm get view --output json
```

**Create Views**
```bash
# Create from YAML file
cat > view.yaml << EOF
---
version: v1
resource: view
metadata: {}
spec:
  name: production-errors
  query: level:error AND app:production
  category:
    - production
    - errors
EOF

mzm create -f view.yaml
```

**Edit Views**
```bash
# Edit view interactively
mzm edit view <view-id>

mzm edit view "name of a view"
```

**Delete Views**
```bash
# Delete a view
mzm delete view <view-id>
```

### AI Assistant

Interact with the Mezmo AI assistant for help with queries, troubleshooting, and platform guidance:

```bash
# Ask a question
mzm ask "How do I filter logs by timestamp?"

# Continue a previous conversation
mzm ask --continue

# Continue specific conversation
mzm ask --continue <conversation-id>

# Interactive mode
mzm ask
# Then type your questions interactively
```

### Resource Management

Manage resources using declarative YAML or JSON definitions:

```bash
# Create resources from file
mzm create -f resource.yaml

# Delete resources from spec file (experimental)
mzm delete -f resource.yaml

# Delete a view by id
mzm delete view a41febfd

# Delete a view name
mzm delete view "my view name"

```

Example resource definition:
```yaml
---
version: v1
resource: view
metadata: {}
spec:
  name: application-logs
  query: app:myapp
  category:
    - application
---
```

## Examples

### Complex Log Queries
```bash
# Search for errors in production from the last hour
mzm log search "level:error AND env:production" --from "1h ago"

# Tail logs with multiple filters
mzm log tail --app api --level error --level warn --host prod-* "level:error AND env:production"

```

### Batch Operations
```bash
# Create multiple views from a directory
for file in views/*.yaml; do
  mzm create -f "$file"
done

# Export all views
mzm get view --output json > all-views.json
```

### Automation Scripts
```bash
#!/bin/bash
# Monitor for critical errors

mzm log tail --level critical --format json | while read -r line; do
  # Process each critical log
  echo "Critical error detected: $line"
  # Send alert, create ticket, etc.
done
```

## Development

### Prerequisites
- [Bun](https://bun.com) at the version found in `.bun-version`
- Node.js 22+ (for release management)

### Setup Development Environment
```bash
# Clone repository
git clone https://github.com/mezmo/cli.git
cd cli

# Install dependencies
bun install

# Run tests
bun run test

# Generate coverage reports
bun run reports

# Run locally with environment variables loaded from env/local.env
bun run local <command>
```

### Building

Every executable is compiled on the machine doing the build, whatever its operating system.

```bash
# Build all platforms into dist/, plus ./mzm for this machine
bun run compile

# Build specific platform
bun run compile:linux:x86
bun run compile:linux:arm
bun run compile:osx:x86
bun run compile:osx:arm
bun run compile:windows

# Build for local testing
bun run compile:local
```

An executable reads nothing from the directory it is run from. A `.env` or `bunfig.toml` found
there is ignored.

### Checking an executable

`release/smoke.sh` checks that a compiled executable runs on the machine it is run on: it starts,
reports the expected version, and opens its settings with that system's SQLite. It uses a home
directory of its own.

```bash
release/smoke.sh ./mzm

# the windows executable can be run from WSL
release/smoke.sh dist/mzm-windows-x86_64.exe
```

### Testing

```bash
# Run all tests
bun run test

# Run with coverage
bun run reports

# Run specific test file
bun test @mzm/core/error.test.ts
```


## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Support

- **Issues**: [GitHub Issues](https://github.com/mezmo/cli/issues)
- **Email**: support@mezmo.com

---


## Contributing

We welcome contributions of any kind! Please see our [Contributing Guide](CONTRIBUTING.md) for details.


## Contributors ✨

Thanks goes to these wonderful people ([emoji key](https://allcontributors.org/emoji-key/)):

<!-- ALL-CONTRIBUTORS-LIST:START - Do not remove or modify this section -->
<!-- prettier-ignore-start -->
<!-- markdownlint-disable -->
<table>
  <tbody>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="http://codedependant.net"><img src="https://avatars.githubusercontent.com/u/148561?v=4?s=100" width="100px;" alt="Eric Satterwhite"/><br /><sub><b>Eric Satterwhite</b></sub></a><br /><a href="https://github.com/mezmo/cli/commits?author=esatterwhite" title="Code">💻</a> <a href="https://github.com/mezmo/cli/commits?author=esatterwhite" title="Tests">⚠️</a> <a href="https://github.com/mezmo/cli/commits?author=esatterwhite" title="Documentation">📖</a> <a href="https://github.com/mezmo/cli/issues?q=author%3Aesatterwhite" title="Bug reports">🐛</a> <a href="#video-esatterwhite" title="Videos">📹</a></td>
      <td align="center" valign="top" width="14.28%"><a href="http://mdel.io"><img src="https://avatars.githubusercontent.com/u/69520?v=4?s=100" width="100px;" alt="Mike Del Tito"/><br /><sub><b>Mike Del Tito</b></sub></a><br /><a href="https://github.com/mezmo/cli/pulls?q=is%3Apr+reviewed-by%3Amdeltito" title="Reviewed Pull Requests">👀</a> <a href="#ideas-mdeltito" title="Ideas, Planning, & Feedback">🤔</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://biblicalph.github.io"><img src="https://avatars.githubusercontent.com/u/3032519?v=4?s=100" width="100px;" alt="kwabena"/><br /><sub><b>kwabena</b></sub></a><br /><a href="https://github.com/mezmo/cli/pulls?q=is%3Apr+reviewed-by%3Abiblicalph" title="Reviewed Pull Requests">👀</a> <a href="#ideas-biblicalph" title="Ideas, Planning, & Feedback">🤔</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/seeruyy"><img src="https://avatars.githubusercontent.com/u/5346824?v=4?s=100" width="100px;" alt="Sergey Opria"/><br /><sub><b>Sergey Opria</b></sub></a><br /><a href="https://github.com/mezmo/cli/pulls?q=is%3Apr+reviewed-by%3Aseeruyy" title="Reviewed Pull Requests">👀</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/NickDiMucci"><img src="https://avatars.githubusercontent.com/u/1623178?v=4?s=100" width="100px;" alt="Nicholas DiMucci"/><br /><sub><b>Nicholas DiMucci</b></sub></a><br /><a href="https://github.com/mezmo/cli/issues?q=author%3ANickDiMucci" title="Bug reports">🐛</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/matt-march"><img src="https://avatars.githubusercontent.com/u/60368220?v=4?s=100" width="100px;" alt="Matt March"/><br /><sub><b>Matt March</b></sub></a><br /><a href="https://github.com/mezmo/cli/pulls?q=is%3Apr+reviewed-by%3Amatt-march" title="Reviewed Pull Requests">👀</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/tylerthehaas"><img src="https://avatars.githubusercontent.com/u/11150235?v=4?s=100" width="100px;" alt="Tyler Haas"/><br /><sub><b>Tyler Haas</b></sub></a><br /><a href="https://github.com/mezmo/cli/commits?author=tylerthehaas" title="Documentation">📖</a> <a href="https://github.com/mezmo/cli/commits?author=tylerthehaas" title="Code">💻</a></td>
    </tr>
  </tbody>
</table>

<!-- markdownlint-restore -->
<!-- prettier-ignore-end -->

<!-- ALL-CONTRIBUTORS-LIST:END -->

This project follows the [all-contributors](https://github.com/all-contributors/all-contributors) specification.

---
© 2025 Mezmo. All rights reserved.
