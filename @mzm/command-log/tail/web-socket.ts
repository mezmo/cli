import {AuthorizationError} from '@mzm/core/error'
import {info} from '@mzm/core/release'

const {version} = info()
const USER_AGENT = `@mzm-cli/${version}`

export enum WebsocketProtocol {
  JSON = 'json',
  XML = 'xml',
}

// bun reports a refused upgrade as "Expected 101 status code: <status>"
const HANDSHAKE_STATUS = /Expected 101 status code: (\d{3})/

/**
 * Detail of the `rejected` event, dispatched when the server refuses the
 * web socket upgrade with a client error (4xx). Retrying will not help, so
 * the socket closes itself rather than reconnecting.
 */
export type RejectedDetail = {
  status: number
  message: string
}

export type SocketOptions = {
  q?: string
  hosts?: string
  tags?: string
  levels?: string
  apps?: string
}

export class Socket extends EventTarget {
  url: URL
  protocols: WebsocketProtocol[] = [WebsocketProtocol.JSON]
  options: object = {}
  ws: WebSocket | null
  connected: boolean = false
  controller: AbortController
  headers: Headers
  reconnect_timer: ReturnType<typeof setTimeout> | undefined
  reconnect_delay: number = 2000
  json: boolean = false
  /**
   * Returns the Authorization header to reconnect with. The one the socket was created with is
   * used when this is not set. When it throws an AuthorizationError the socket closes and
   * dispatches `unauthorized`, with the error as its detail
   */
  authorize: (() => Promise<string>) | undefined
  constructor(
    url: string,
    options: SocketOptions,
    extra_headers: Headers,
    json: boolean = false,
    protocols: WebsocketProtocol[],
  ) {
    super()
    this.url = new URL(url)
    this.controller = new AbortController()
    this.headers = extra_headers
    this.json = json

    this.headers.set('User-Agent', USER_AGENT)

    if (protocols) this.protocols = protocols

    this.ws = null
    if (options) {
      for (const [name, value] of Object.entries(options)) {
        this.url.searchParams.append(name, value)
      }
    }
  }

  open() {
    this.ws = new WebSocket(this.url.toString(), {
      headers: Object.fromEntries(this.headers)
    })
    this.ws.addEventListener('open', this.onOpen.bind(this))
    this.ws.addEventListener('close', this.onClose.bind(this))
    this.ws.addEventListener('error', this.onError.bind(this))
    this.ws.addEventListener('message', this.onMessage.bind(this))
  }

  close() {
    this.controller.abort()
    this.ws?.close?.()
    this.ws = null
    clearTimeout(this.reconnect_timer)
  }

  private reconnect() {
    clearTimeout(this.reconnect_timer)
    if (this.controller.signal.aborted) return
    if (this.ws) {
      this.ws.close()
      this.connected = false
    }

    this.reconnect_timer = setTimeout(() => {
      if (this.controller.signal.aborted) return
      this.dispatchEvent(new Event('reconnecting'))
      this.reopen()
    }, this.reconnect_delay)
  }

  private async reopen(): Promise<void> {
    try {
      if (this.authorize) this.headers.set('Authorization', await this.authorize())
    } catch (err) {
      if (this.controller.signal.aborted) return
      // anything else, such as the network being down, may work the next time
      if (!(err instanceof AuthorizationError)) return this.reconnect()
      this.close()
      this.dispatchEvent(new CustomEvent('unauthorized', {detail: err}))
      return
    }
    if (!this.controller.signal.aborted) this.open()
  }

  private onOpen() {
    this.connected = true
    this.dispatchEvent(new Event('open'))
  }
  private onClose(evt: CloseEvent) {
    // closed on purpose, nothing to report or recover from
    if (this.controller.signal.aborted) return
    this.dispatchEvent(new CustomEvent('close', {detail: evt}))
    this.reconnect()
  }
  private onError(evt: ErrorEvent | Event) {
    const message = (evt as ErrorEvent).message ?? ''
    const status = Number(HANDSHAKE_STATUS.exec(message)?.[1])
    if (status >= 400 && status < 500) {
      this.close()
      const detail: RejectedDetail = {status, message}
      this.dispatchEvent(new CustomEvent('rejected', {detail}))
      return
    }

    console.error('error: %s reconnecting', message)
    this.reconnect()
  }
  private onMessage(evt: MessageEvent) {
    this.dispatchEvent(new CustomEvent('message', {detail: {data: evt.data, json: this.json}}))
  }
}
