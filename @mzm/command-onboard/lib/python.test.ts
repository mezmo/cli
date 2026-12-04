import {test, beforeAll, afterAll} from 'bun:test'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {assert, assertEquals, assertMatch} from '@std/assert'
import {WINDOWS} from '@mzm/core/platform'
import {findPython, installHelp} from './python.ts'

let tmp_dir: string

// the stand ins for python are shell scripts, which windows has no way to run
const unix = test.skipIf(WINDOWS)

function script(name: string, body: string): string {
  const file = path.join(tmp_dir, name)
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, {mode: 0o755})
  return file
}

beforeAll(() => {
  tmp_dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mzm-python-'))
})

afterAll(() => {
  fs.rmSync(tmp_dir, {recursive: true, force: true})
})

test('findPython - finds python on this machine', async () => {
  const python = await findPython()
  assert(python, 'a python 3.9 or later is installed where the tests run')
  const child = Bun.spawnSync([python, '-c', 'import sys; print(sys.version_info >= (3, 9))'])
  assertEquals(child.stdout.toString().trim(), 'True', 'the one found is 3.9 or later')
})

unix('findPython - passes over a python that is too old', async () => {
  const old = script('python-old', 'exit 1')
  const current = script('python-current', 'exit 0')
  assertEquals(await findPython({candidates: [old, current]}), current, 'first candidate new enough')
})

unix('findPython - looks names up on the search path', async () => {
  script('python3.11', 'exit 0')
  assertEquals(
    await findPython({candidates: ['python3.11'], PATH: tmp_dir})
  , path.join(tmp_dir, 'python3.11')
  , 'found in the given PATH'
  )
})

test('findPython - none found', async () => {
  const missing = path.join(tmp_dir, 'no-such-python')
  assertEquals(await findPython({candidates: [missing, 'no-such-python'], PATH: tmp_dir}), null)
})

test('installHelp - names a way to install python for each platform', () => {
  assertMatch(installHelp('darwin'), /brew install python/)
  assertMatch(installHelp('windows'), /winget/)
  assertMatch(installHelp('linux'), /apt install python3/)
})
