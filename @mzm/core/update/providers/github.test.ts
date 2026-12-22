import {test, beforeAll, afterAll, beforeEach, afterEach} from 'bun:test'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {assertEquals, assertRejects} from '@std/assert'
import {CommunicationError} from '../../error.ts'
import {fetchCommit, isCommit, latestCommit, shortCommit, type GithubSource} from './github.ts'
import {Archive, serve} from 'bun'

const HEAD = 'a'.repeat(40)

let server: ReturnType<typeof serve>
let source: GithubSource
let tmp_dir: string

async function closedUrl(): Promise<string> {
  const closed = serve({port: 0, hostname: '127.0.0.1', fetch: () => new Response('')})
  const url = closed.url.href
  await closed.stop(true)
  return url
}

beforeAll(() => {
  // a real http server standing in for github
  server = serve({
    port: 0
  , hostname: '127.0.0.1'
  , routes: {
      '/repos/owner/repo/commits/main': () => {
        return new Response(`${HEAD}\n`)
      }
    , '/repos/owner/repo/commits/limited': () => {
        return new Response('{"message": "API rate limit exceeded"}', {status: 403})
      }
    , '/repos/owner/repo/commits/garbage': () => {
        return new Response('<html>sign in</html>')
      }
    , '/owner/repo/tar.gz/:commit': async (request) => {
        const commit = request.params.commit
        const files = {[`repo-${commit}/README.md`]: `commit ${commit}`}
        return new Response(await new Archive(files, {compress: 'gzip'}).bytes())
      }
    }
  })

  source = {api: server.url.href, archive: server.url.href, repository: 'owner/repo', ref: 'main'}
})

afterAll(async () => {
  await server.stop(true)
})

beforeEach(() => {
  tmp_dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mzm-github-'))
})

afterEach(() => {
  fs.rmSync(tmp_dir, {recursive: true, force: true})
})

test('isCommit', () => {
  assertEquals(isCommit(HEAD), true, 'full hash')
  assertEquals(isCommit('aaaaaaa'), false, 'short hash')
  assertEquals(isCommit('../../etc'), false, 'path')
})

test('shortCommit', () => {
  assertEquals(shortCommit('b6e7d522238e8f0b750b55b02be222c4c4513c40'), 'b6e7d52')
})

test('latestCommit - the commit the branch is on', async () => {
  assertEquals(await latestCommit(source), HEAD)
})

test('latestCommit - rate limited', async () => {
  const error = await assertRejects(async () => {
    await latestCommit({...source, ref: 'limited'})
  }, CommunicationError, 'GitHub answered 403')
  assertEquals((error.cause as {help: string}).help.includes('Wait a few minutes'), true, 'says to wait')
})

test('latestCommit - an answer that is not a commit', async () => {
  await assertRejects(async () => {
    await latestCommit({...source, ref: 'garbage'})
  }, CommunicationError, 'GitHub answered 200')
})

test('latestCommit - github cannot be reached', async () => {
  const url = await closedUrl()
  await assertRejects(async () => {
    await latestCommit({...source, api: url})
  }, CommunicationError, 'Unable to reach GitHub')
})

test('fetchCommit - unpacks the repository at a commit', async () => {
  const dir = await fetchCommit(source, HEAD, tmp_dir)

  assertEquals(path.basename(dir), `repo-${HEAD}`, 'the folder github archives into')
  assertEquals(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), `commit ${HEAD}`, 'content of the commit')
  assertEquals(fs.readdirSync(tmp_dir), ['files'], 'archive is not left behind')
})

test('fetchCommit - github cannot be reached', async () => {
  const url = await closedUrl()
  await assertRejects(async () => {
    await fetchCommit({...source, archive: url}, HEAD, tmp_dir)
  }, CommunicationError, 'Unable to reach GitHub')
})

test('fetchCommit - only takes a commit hash', async () => {
  await assertRejects(async () => {
    await fetchCommit(source, '../../etc', tmp_dir)
  }, TypeError)
})
