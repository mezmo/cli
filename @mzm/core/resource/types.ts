
export enum StringifyFormat {
  JSON = 'json'
, YAML = 'yaml'
}

export interface IResourceDefinition {
  type: string
  spec: Record<string, unknown>
}

export interface IResourceTemplate {
  version: 'v1' | 'v2' | 'v3'
, resource: 'view' | 'category'
, metadata: Record<string, string>
, spec: Record<string, unknown>
}

export interface IResourceSpec<T> {
  toJSON(): T
, toTemplate(): IResourceTemplate
, toUpdate(): unknown
, toCreate(): unknown
}

/**
 * The options of the onboard install and uninstall commands
 */
export type InstallOptions = {
  all?: boolean
, dryRun?: boolean
}

/** A copy of the plugins, and the Python to run it with */
export type Checkout = {
  dir: string
, python: string
}

/** One entry of `mezmo-governance agents --json` */
export type AgentStatus = {
  agent: string
, name: string
, binary: string
, path: string | null
, version: string | null
, installed: boolean | null
, installed_at: string | null
, fails_closed: boolean | null
, problems: number
, error: string | null
}

/** The document `mezmo-governance agents --json` prints */
export type AgentsDocument = {
  schema: number
, agents: Array<AgentStatus>
}

/** Options for signIn */
export interface SignInOptions {
  /** The sign in host */
  host: string
  /** The version of the CLI */
  version: string
  /** Sends the user to the sign in page */
  visit: (url: string) => Promise<void>
  /** How long the user has to finish */
  timeout_ms?: number
}
