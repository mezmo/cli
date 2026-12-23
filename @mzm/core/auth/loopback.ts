/**
 * A one shot HTTP listener on the loopback interface that receives the redirect back from
 * the authorization server (RFC 8252 7.3). It only listens on 127.0.0.1 and only answers
 * `GET /callback`
 *
 * @module
 */
import {serve, sleep} from 'bun'

/** Path the authorization server redirects back to */
export const CALLBACK_PATH: string = '/callback'

/** How long the last response has to reach the browser before its connection is closed */
const CLOSE_GRACE_MS: number = 500

/**
 * The outcome of the redirect back to the loopback listener. The url is checked
 * and its code redeemed by `oauth.exchangeCode`
 */
export type CallbackResult =
  | {ok: true, url: URL}
  | {ok: false, error: string, description: string}

/** A started listener */
export interface Loopback {
  /** The redirect uri to register and send, including the port picked by the operating system */
  redirect_uri: string
  /** Resolves with the outcome of the first callback carrying the right state */
  result: Promise<CallbackResult>
  /** Stops listening */
  close: () => Promise<void>
}

function page(title: string, message: string): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;color:#222}
@media(prefers-color-scheme:dark){body{background:#111;color:#eee}}</style></head>
<body><h1>${title}</h1><p>${message}</p></body></html>`
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8'
    , 'cache-control': 'no-store'
    , 'connection': 'close'
      // the page has no reason to load or run anything
    , 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'"
      // the url of the page holds the authorization code
    , 'referrer-policy': 'no-referrer'
    }
  })
}

/**
 * Starts listening on a port picked by the operating system
 *
 * @param state The `state` sent with the authorization request. Only a callback carrying it is taken
 * @param timeout_ms How long to wait for the callback before giving up
 */
export function listen(state: string, timeout_ms: number = 5 * 60 * 1000): Loopback {
  const {promise: result, resolve: settle} = Promise.withResolvers<CallbackResult>()

  const timer = setTimeout(() => {
    settle({ok: false, error: 'timeout', description: 'The browser sign in was not finished in time'})
  }, timeout_ms)

  const server = serve({
    hostname: '127.0.0.1'
  , port: 0
  , fetch(request: Request): Response {
      const url = new URL(request.url)
      if (request.method !== 'GET' || url.pathname !== CALLBACK_PATH) {
        return new Response('Not Found', {status: 404})
      }

      // a request with the wrong state did not come from this sign in. It is ignored,
      // rather than ending the sign in, so that a stray request can not cancel it
      if (url.searchParams.get('state') !== state) {
        return page('Sign in failed', 'This response does not match the request from the Mezmo CLI.')
      }

      clearTimeout(timer)
      settle({ok: true, url})
      return url.searchParams.has('code') && !url.searchParams.has('error')
        ? page('Almost done', 'You can close this window and return to your terminal.')
        : page('Sign in failed', 'Return to your terminal for details.')
    }
  })

  return {
    redirect_uri: `http://127.0.0.1:${server.port}${CALLBACK_PATH}`
  , result: result
  , async close(): Promise<void> {
      clearTimeout(timer)
      // browsers hold connections open that they may never use
      await Promise.race([server.stop(), sleep(CLOSE_GRACE_MS)])
      await server.stop(true)
    }
  }
}
