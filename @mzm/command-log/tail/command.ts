import {debuglog} from 'node:util'
import {MZMCommand, EnumType, colors, pprint} from '@mzm/core'
import type {RequestError} from '@mzm/core'
import {WebsocketProtocol as PROTOCOL, Socket} from './web-socket.ts'
import {AuthorizationError, CommunicationError} from '@mzm/core/error'
import type {RejectedDetail, SocketOptions} from './web-socket.ts'
import {storage} from '@mzm/config'
import {toArray} from '@mzm/core/lang'
import {WINDOWS} from '@mzm/core/platform'
import {ACCESS_KEY, DELEGATE_HEADER, credential, delegateAccount} from '@mzm/core/resource/auth'

const debug = debuglog('core:command:log:tail')
const OutputFormat = new EnumType(['json', 'pretty'])
function messageCallback(event: CustomEvent) {
  const payload = JSON.parse(event.detail.data)
  // ignore meta message
  if (payload.e === 'meta') return
  for (const line of payload.p) console.log(pprint(line, event.detail.json))
}

function closeCallback(event: CustomEvent) {
  // Normal-ish
  if (event.detail.code === 1005 || event.detail.code === 1000) return

  console.error('lost connection')
  console.error(`[${event.detail.code}]: ${event.detail.reason}`)
}

const tail = new MZMCommand()
  .name('tail')
  .usage('[query] [options]')
  .description('Stream logs matching a given search query')
  .type('format', OutputFormat)
  .example(
    'Tail error logs for a specific application:'
  , 'mzm log tail -a <app> -l error'
  )
  .example(
    'Tail for a specific application with a query filter:'
  , 'mzm log tail -a <app> "level:-(debug OR trace) missing cred"'
  )
  .arguments('[query:string]')
  .group('Filtering options')
  .option('-H, --host <hostname:string>', 'Host name to filter the log stream', {collect: true})
  .option('-t, --tag <tag:string>', 'tags to filter by', {collect: true})
  .option('-l, --level <level:string>', 'log levels to filter by', {collect: true})
  .option('-a, --app <app:string>', 'log levels to filter by', {collect: true})
  .option('-v, --with-view [name:string]', 'Stream logs matching a predefined view')
  .group('Formatting options')
  .option('-o, --output [format:format]', 'Output raw JSON', {default: 'pretty'})
  .action(async function(options: any, query?: string) {
    const access_token: string = await credential()
    const STREAM_HOST = await storage.getOne('core.host.stream')
    const headers = new Headers()
    debug('stream host: %s', STREAM_HOST)

    // TODO(esatterwhite): to remove when IAM key support lands on livetail
    const tail_params: SocketOptions = {
      q: query ?? ''
    }

    if (options.withView) {
      try {
        const view = options.withView === true
        //@ts-ignore work around for command subclassing
        ? await this.promptView()
        //@ts-ignore work around for command subclassing
        : await this.findView(options.withView)

        if (view.query) tail_params.q = view.query
        options.host = view.hosts
        options.tag = view.tags
        options.level = view.levels
        options.app = view.apps
      } catch (err) {
        const error = err as RequestError
        console.error('Unable to retrieve views')
        console.dir(err)
        //@ts-ignore these errors are mostly defined as unknown
        return console.error(`[${error.response?.data?.code}] ${error.response?.data.error}`)
      }
    }

    tail_params.hosts = toArray(options.host).join(',')
    tail_params.tags = toArray(options.tag).join(',')
    tail_params.levels = toArray(options.level).join(',')
    tail_params.apps = toArray(options.app).join(',')

    headers.append('Authorization', `Token ${access_token}`)

    const account_id = await delegateAccount()
    if (account_id) headers.append(DELEGATE_HEADER, account_id)

    const ws = new Socket(
      `${STREAM_HOST}/ws/tail`
    , tail_params
    , headers
    , options.output === 'json'
    , [PROTOCOL.JSON]
    )

    // a stream can outlive the access token of a sign in
    ws.authorize = async () => {
      return `Token ${await credential()}`
    }

    ws.addEventListener('open', () => {
      debug('web socket connected: %s', STREAM_HOST)
    })

    ws.addEventListener('message', messageCallback as EventListener)
    ws.addEventListener('close', closeCallback as EventListener)

    ws.addEventListener('error', () => {
      console.error('error encountered')
    })

    // settles once the stream ends: on a signal, or when the server refuses the connection
    const done = new Promise<void>((resolve, reject) => {
      const stop = () => {
        ws.close()
        resolve()
      }

      ws.addEventListener('rejected', ((event: CustomEvent<RejectedDetail>) => {
        const {status} = event.detail
        debug('connection rejected: %s', event.detail.message)
        if (status === 401 || status === 403) return reject(AuthorizationError.from(
          ACCESS_KEY
            ? `The access key was rejected. Check that ${colors.magenta('MZM_ACCESS_KEY')} is valid`
            : `Your sign in was rejected. Run ${colors.magenta('mzm auth login')} to sign in again`
        , {status}
        ))

        reject(CommunicationError.from(
          `The log stream refused the connection (HTTP ${status})`
        , {status}
        ))
      }) as EventListener)

      ws.addEventListener('unauthorized', ((event: CustomEvent<Error>) => {
        reject(event.detail)
      }) as EventListener)

      if (!WINDOWS) process.on('SIGTERM', stop)
      process.on('SIGINT', stop)
      process.on('SIGHUP', stop)
    })

    ws.open()
    await done
  })

export {tail}
