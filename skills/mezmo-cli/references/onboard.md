# Onboard

Use `mzm onboard` to install the [Mezmo agent plugins](https://github.com/mezmo/agent-plugins) for coding agents such
as Claude Code, Codex and Cursor. Once installed, an agent asks Mezmo Governance before it runs a tool.

## Preconditions

- Python 3.9 or later must be on `PATH` as `python3` or `python`. mzm downloads a copy of the plugins to
  `~/.config/mezmo/onboard/` and hands off to its `mezmo-governance` program.
- `MZM_ACCESS_KEY` is not used by these commands. Do not stop because it is missing.
- `mzm onboard doctor` reads `MEZMO_GOVERNANCE_URL` and `MEZMO_GOVERNANCE_TOKEN` from the environment.
- mzm never stores the Mezmo Governance token. Never ask the user to paste it into the conversation.

```bash
python3 --version
printenv MEZMO_GOVERNANCE_URL
```

## Inspect First

```bash
# supported agents, whether each is on PATH, installed, and fails closed
mzm onboard list

# agent names only, for use as arguments
mzm onboard list -q

# agents with the plugin installed
mzm onboard list -o json | jq -r '.agents[] | select(.installed) | .agent'
```

Use the names from the `AGENT` column (such as `claude-code` or `codex`) as arguments to the other subcommands.
`FAILS CLOSED` means the agent blocks tool calls when Mezmo cannot be reached.

## Install and Uninstall

These change the agents' settings files on the user's machine. A backup is saved next to each file before it changes.
Always run with `--dry-run` first, show the user the result, and confirm before running it for real.

Name one or more agents, or pass `--all`. Passing both, or neither, is an error.

```bash
# preview, then install
mzm onboard install claude-code --dry-run
mzm onboard install claude-code codex

# every agent whose program is on PATH
mzm onboard install --all

# remove only what install added
mzm onboard uninstall codex --dry-run
mzm onboard uninstall --all
```

After an install the agent still needs the token:

- Claude Code: run `/mezmo:setup governance`, which keeps it in the system credential store
- Others: export `MEZMO_GOVERNANCE_URL` and `MEZMO_GOVERNANCE_TOKEN` in the shell that starts the agent

## Diagnose

`mzm onboard doctor` checks the governance settings, that Mezmo can be reached, and each agent's plugin. Each check
says how to fix what it finds. It exits 1 when a check fails.

```bash
# check everything
mzm onboard doctor

# one agent, plus a test call to Mezmo to check the token
mzm onboard doctor claude-code --probe

# only the failed checks
mzm onboard doctor -o json | jq '.checks[] | select(.status == "fail")'
```

When `mzm onboard list` shows problems for an installed agent, run `mzm onboard doctor <agent>` for details.

## Update

```bash
mzm onboard update
```

Downloads the latest plugins and installs them again for every agent they are installed for. This updates the
plugins only; `mzm upgrade` updates mzm itself.

If a command fails with `EPLUGIN`, the local copy of the plugins may not match this version of mzm, or Python can no
longer be run. Run `mzm onboard update` and try again.
