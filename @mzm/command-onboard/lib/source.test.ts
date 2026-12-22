import {test, beforeEach, afterEach} from 'bun:test'
import * as fs from 'node:fs'
import * as path from 'node:path'
import {assertEquals, assertRejects} from '@std/assert'
import {CommunicationError, GenericError} from '@mzm/core/error'
import {start, revision, type Fixture} from '@mzm/core/test/fixtures/onboard-fixture'
import {CLI_FILE, fetchRevision, folderFor, isCheckout, latestRevision} from './source.ts'
import {serve} from 'bun'

let fixture: Fixture

beforeEach(() => {
  fixture = start()
})

afterEach(async () => {
  await fixture.close()
})

function leftovers(): Array<string> {
  return fs.existsSync(fixture.root) ? fs.readdirSync(fixture.root) : []
}

test('latestRevision - the commit the branch is on', async () => {
  assertEquals(await latestRevision(fixture.source), fixture.head)
})

test('fetchRevision - unpacks the commit into its own folder', async () => {
  const dir = await fetchRevision(fixture.root, fixture.head, fixture.source)

  assertEquals(dir, folderFor(fixture.root, fixture.head), 'folder named after the commit')
  assertEquals(await isCheckout(dir), true, 'holds the plugins')
  assertEquals(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), `commit ${fixture.head}`, 'content of the commit')
  assertEquals(leftovers(), [path.basename(dir)], 'nothing else is left behind')
})

test('fetchRevision - keeps a copy that is already there', async () => {
  const dir = await fetchRevision(fixture.root, fixture.head, fixture.source)
  fs.writeFileSync(path.join(dir, 'marker'), 'kept')

  await fetchRevision(fixture.root, fixture.head, fixture.source)
  assertEquals(fs.existsSync(path.join(dir, 'marker')), true, 'not downloaded again')
})

test('fetchRevision - replaces an incomplete copy', async () => {
  const dir = folderFor(fixture.root, fixture.head)
  fs.mkdirSync(dir, {recursive: true})
  fs.writeFileSync(path.join(dir, 'partial'), '')

  await fetchRevision(fixture.root, fixture.head, fixture.source)
  assertEquals(await isCheckout(dir), true, 'complete copy in place')
  assertEquals(fs.existsSync(path.join(dir, 'partial')), false, 'incomplete copy gone')
})

test('fetchRevision - turns down an archive without the plugins', async () => {
  const commit = revision('b')
  fixture.archives.set(commit, {[`agent-plugins-${commit}/index.html`]: '<html>not here</html>'})

  await assertRejects(async () => {
    await fetchRevision(fixture.root, commit, fixture.source)
  }, GenericError, 'does not contain the Mezmo agent plugins')
  assertEquals(leftovers(), [], 'nothing left on disk')
})

test('fetchRevision - commit that cannot be downloaded', async () => {
  const closed = serve({port: 0, hostname: '127.0.0.1', fetch: () => new Response('')})
  const url = closed.url.href
  await closed.stop(true)

  await assertRejects(async () => {
    await fetchRevision(fixture.root, fixture.head, {...fixture.source, archive: url})
  }, CommunicationError, 'Unable to reach GitHub')
  assertEquals(leftovers(), [], 'nothing left on disk')
})

test('fetchRevision - only takes a commit hash', async () => {
  await assertRejects(async () => {
    await fetchRevision(fixture.root, '../../etc', fixture.source)
  }, TypeError)
})

test('CLI_FILE - the program the mezmo-governance script runs', () => {
  assertEquals(CLI_FILE, path.join('tools', 'mezmo_governance_cli.py'))
})
