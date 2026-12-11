import {test, beforeAll, beforeEach, afterEach} from 'bun:test'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {assert, assertEquals, assertRejects} from '@std/assert'
import {GenericError} from '@mzm/core/error'
import {start, revision, type Fixture} from '@mzm/core/test/fixtures/onboard-fixture'
import {findPython} from './python.ts'
import {fetchRevision, folderFor, isCheckout} from './source.ts'
import {update} from './update.ts'
import type {AgentStatus} from '@mzm/core/resource/types'

const OLD = revision('0')

let python: string
let fixture: Fixture
let calls_file: string
let saved: Array<string>

function status(agent: string, installed: boolean | null): AgentStatus {
  return {
    agent: agent
  , name: agent
  , binary: agent
  , path: null
  , version: null
  , installed: installed
  , installed_at: installed ? `~/.${agent}` : null
  , fails_closed: null
  , problems: 0
  , error: installed === null ? 'unreadable config' : null
  }
}

/** each call the plugins got: the copy that ran, then the arguments */
function calls(): Array<Array<string>> {
  if (!fs.existsSync(calls_file)) return []
  return fs.readFileSync(calls_file, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
}

function copy(commit: string): string {
  return path.basename(folderFor(fixture.root, commit))
}

async function run(current: string | null = OLD) {
  return update({
    root: fixture.root
  , python: python
  , current: current
  , source: fixture.source
  , save: async (commit: string) => {
      saved.push(commit)
    }
  })
}

beforeAll(async () => {
  const found = await findPython()
  assert(found, 'a python 3.9 or later is installed where the tests run')
  python = found
})

beforeEach(async () => {
  fixture = start()
  fixture.head = revision('1')
  calls_file = path.join(path.dirname(fixture.root), 'calls.jsonl')
  saved = []
  process.env.MZM_TEST_CALLS = calls_file
  process.env.MZM_TEST_FAIL = ''
  process.env.MZM_TEST_AGENTS = JSON.stringify([
    status('claude-code', true)
  , status('codex', true)
  , status('cursor', false)
  , status('pi', null)
  ])
  await fetchRevision(fixture.root, OLD, fixture.source)
})

afterEach(async () => {
  await fixture.close()
  delete process.env.MZM_TEST_CALLS
  delete process.env.MZM_TEST_FAIL
  delete process.env.MZM_TEST_AGENTS
})

test('update - already the latest', async () => {
  fixture.head = OLD
  const result = await run()

  assertEquals(result, {from: OLD, to: OLD, changed: false, reinstalled: []})
  assertEquals(calls(), [], 'the plugins are not run')
  assertEquals(saved, [], 'nothing recorded')
})

test('update - nothing in use yet', async () => {
  const result = await run(null)

  assertEquals(result, {from: null, to: fixture.head, changed: true, reinstalled: []})
  assertEquals(await isCheckout(folderFor(fixture.root, fixture.head)), true, 'new copy downloaded')
  assertEquals(saved, [fixture.head], 'new copy recorded')
  assertEquals(calls(), [], 'nothing to install again')
})

test('update - moves every installed agent to the new copy', async () => {
  const result = await run()

  assertEquals(result, {from: OLD, to: fixture.head, changed: true, reinstalled: ['claude-code', 'codex']})
  assertEquals(calls(), [
    [copy(OLD), 'agents', '--json']
    // removed using the copy it was installed from, which knows the folder it points at
  , [copy(OLD), 'uninstall', 'claude-code']
    // codex keeps its own copy of the files. Installing again refreshes them
  , [copy(fixture.head), 'install', 'claude-code', 'codex']
  ])
  assertEquals(saved, [fixture.head], 'new copy recorded')
  assertEquals(fs.existsSync(folderFor(fixture.root, OLD)), false, 'previous copy deleted')
})

test('update - nothing installed', async () => {
  process.env.MZM_TEST_AGENTS = JSON.stringify([status('claude-code', false)])
  const result = await run()

  assertEquals(result.reinstalled, [])
  assertEquals(calls(), [[copy(OLD), 'agents', '--json']])
  assertEquals(fs.existsSync(folderFor(fixture.root, OLD)), false, 'previous copy deleted')
})

test('update - previous copy cannot remove an agent', async () => {
  process.env.MZM_TEST_FAIL = `${copy(OLD)}:uninstall`

  await assertRejects(async () => {
    await run()
  }, GenericError, 'Nothing was updated')

  assertEquals(calls(), [
    [copy(OLD), 'agents', '--json']
  , [copy(OLD), 'uninstall', 'claude-code']
  , [copy(OLD), 'install', 'claude-code']
  ], 'anything removed is put back')
  assertEquals(saved, [], 'previous copy stays in use')
  assertEquals(fs.existsSync(folderFor(fixture.root, fixture.head)), false, 'new copy deleted')
  assertEquals(await isCheckout(folderFor(fixture.root, OLD)), true, 'previous copy kept')
})

test('update - new copy cannot install an agent', async () => {
  process.env.MZM_TEST_FAIL = `${copy(fixture.head)}:install`

  const error = await assertRejects(async () => {
    await run()
  }, GenericError, 'Unable to install every agent')

  const help = (error.cause as {help: string}).help
  assert(help.includes('mzm onboard install claude-code codex'), 'says how to finish')
  assertEquals(saved, [fixture.head], 'new copy is in use')
  assertEquals(await isCheckout(folderFor(fixture.root, OLD)), true, 'previous copy kept until the install works')
})
