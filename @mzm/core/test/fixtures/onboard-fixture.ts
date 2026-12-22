/**
 * A stand in for GitHub and the Mezmo agent plugins, for tests.
 * Serves the commit of a branch and archives of commits from a real http server.
 * The archives hold a mezmo_governance_cli.py that writes each call it gets to a file,
 * prints the agents it is given for `agents --json`, and fails the commands it is told to
 * @module
 */
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type {GithubSource} from '../../update/providers/github.ts'
import {Archive, serve} from 'bun'

const FAKE_CLI = `
import json, os, sys
from pathlib import Path
copy = Path(__file__).resolve().parent.parent.name
args = sys.argv[1:]
with open(os.environ["MZM_TEST_CALLS"], "a") as calls:
    calls.write(json.dumps([copy] + args) + "\\n")
if args[0] == "agents":
    print(json.dumps({"schema": 1, "agents": json.loads(os.environ.get("MZM_TEST_AGENTS", "[]"))}))
    sys.exit(0)
sys.exit(1 if f"{copy}:{args[0]}" in os.environ.get("MZM_TEST_FAIL", "").split(",") else 0)
`

export type Fixture = {
  source: GithubSource
  /** folder copies are kept in */
, root: string
  /** commit the branch is on */
, head: string
  /** archive contents served for a commit. Defaults to a plugin with the fake cli */
, archives: Map<string, Record<string, string>>
, close: () => Promise<void>
}

/** A commit hash made of one repeated character */
export function revision(char: string): string {
  return char.repeat(40)
}

/** The files of a copy of the plugins, as GitHub archives them */
function plugin(commit: string): Record<string, string> {
  return {
    [`agent-plugins-${commit}/tools/mezmo_governance_cli.py`]: FAKE_CLI
  , [`agent-plugins-${commit}/README.md`]: `commit ${commit}`
  }
}

/** Starts a stand in for GitHub */
export function start(): Fixture {
  const tmp_dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mzm-plugin-'))
  const fixture: Fixture = {
    source: {api: '', archive: '', repository: 'mezmo/agent-plugins', ref: 'main'}
  , root: path.join(tmp_dir, 'onboard')
  , head: revision('a')
  , archives: new Map()
  , close: async () => {}
  }

  const server = serve({
    port: 0
  , hostname: '127.0.0.1'
  , routes: {
      '/repos/mezmo/agent-plugins/commits/main': () => {
        return new Response(fixture.head)
      }
    , '/repos/mezmo/agent-plugins/commits/limited': () => {
        return new Response('{"message": "API rate limit exceeded"}', {status: 403})
      }
    , '/repos/mezmo/agent-plugins/commits/garbage': () => {
        return new Response('<html>sign in</html>')
      }
    , '/mezmo/agent-plugins/tar.gz/:commit': async (request) => {
        const commit = request.params.commit
        const files = fixture.archives.get(commit) ?? plugin(commit)
        return new Response(await new Archive(files, {compress: 'gzip'}).bytes())
      }
    }
  })

  fixture.source.api = server.url.href
  fixture.source.archive = server.url.href
  fixture.close = async () => {
    await server.stop(true)
    fs.rmSync(tmp_dir, {recursive: true, force: true})
  }
  return fixture
}
