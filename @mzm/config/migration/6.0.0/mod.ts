import {debuglog} from 'node:util'
const log = debuglog('config:migrate')

const AUTH_HOST_KEY = 'core.host.auth'

// Sign in host for `mzm auth login`. A value set before this migration ran is kept
export async function up(context: any) {
  const store = context.store

  if (await store.getOne(AUTH_HOST_KEY) != null) return log('%s already set', AUTH_HOST_KEY)

  log('setting initial value for %s', AUTH_HOST_KEY)
  await store.set(AUTH_HOST_KEY, 'https://id.mezmo.com')
}

export async function down(_: any) {}
