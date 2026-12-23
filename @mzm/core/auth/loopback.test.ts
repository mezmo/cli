import {test} from 'bun:test'
import {assertEquals, assertMatch} from '@std/assert'
import {listen} from './loopback.ts'

test('loopback - resolves with the url of the matching callback', async () => {
  const loopback = listen('state-1', 5000)
  try {
    assertMatch(loopback.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+\/callback$/)

    // neither of these ends the sign in
    await fetch(`${loopback.redirect_uri}?code=x&state=wrong`)
    const other = await fetch(loopback.redirect_uri.replace('/callback', '/other'))
    assertEquals(other.status, 404)

    const res = await fetch(`${loopback.redirect_uri}?code=abc&state=state-1`)
    assertEquals(res.headers.get('cache-control'), 'no-store')
    const result = await loopback.result
    assertEquals(result.ok && result.url.searchParams.get('code'), 'abc')
  } finally {
    await loopback.close()
  }
})

test('loopback - never repeats what is in the url', async () => {
  const loopback = listen('s', 5000)
  try {
    const query = new URLSearchParams({state: 's', error: '<script>1</script>', error_description: '<b>no</b>'})
    const body = await (await fetch(`${loopback.redirect_uri}?${query}`)).text()
    assertEquals(body.includes('<script>') || body.includes('<b>'), false)
    const result = await loopback.result
    assertEquals(result.ok && result.url.searchParams.get('error'), '<script>1</script>', 'the error is left to the oauth client')
  } finally {
    await loopback.close()
  }
})

test('loopback - times out', async () => {
  const loopback = listen('s', 10)
  const result = await loopback.result
  await loopback.close()
  assertEquals(result.ok ? null : result.error, 'timeout')
})
