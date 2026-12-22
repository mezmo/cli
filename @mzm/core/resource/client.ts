import {createClient} from '@anitrend/request-client'
import type {RequestConfig, RequestError} from '@anitrend/request-client'
import {storage} from '@mzm/config'
import {ACCESS_KEY, DELEGATE_HEADER, credential, delegateAccount} from './auth.ts'

interface ApiRequest extends RequestConfig {
  url?: string
, baseURL?: string
, method?: string
, headers?: Record<string, string>
, params?: Record<string, string | number | boolean>
}

const client = createClient({
  baseURL: await storage.getOne('core.host.api') as string
, timeout: 3000
, responseType: 'json'
})

// add auth key just before request as to not
// print it when introspecting objects inline
client.interceptors.request.use(async (config: ApiRequest): Promise<RequestConfig> => {
  const {headers = {}} = config
  const defaults: Record<string, string> = {
    'Content-Type': 'application/json'
  , 'Authorization': `Token ${await credential()}`
  }

  // enterprise keys act on child accounts through delegation.
  // The enterprise api itself is never delegated
  if (!config.url?.replace(/^\/+/, '').startsWith('v3/enterprise')) {
    const account_id = await delegateAccount()
    if (account_id) defaults[DELEGATE_HEADER] = account_id
  }

  config.headers = {
    ...defaults
  , ...headers
  }
  return config as RequestConfig
})

// a sign in can be refused before it expires, such as when it was revoked.
// It is renewed and the request, which was not acted on, is sent once more
const send = client.request.bind(client)
client.request = async function request<T = unknown>(config: ApiRequest) {
  try {
    return await send<T>(config)
  } catch (err) {
    const response = (err as RequestError).response
    if (response?.status !== 401 || ACCESS_KEY) throw err

    const sent = (response.config.headers as Record<string, string> | undefined)?.Authorization
    const rejected = sent?.replace(/^Token /, '')
    if (!rejected) throw err

    await credential(rejected)
    return await send<T>(config)
  }
}

export default client
