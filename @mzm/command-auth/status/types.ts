/** The account a sign in belongs to */
export interface CredentialAccount {
  id: string
  /** Company name of the account */
, name: string | null
}

/**
 * The credential commands are run with. Both methods have the same fields, so that
 * scripts can read them without checking the method first
 */
export interface CredentialStatus {
  method: 'access_key' | 'sign_in'
  /** Email of the signed in user. An access key does not say who it belongs to */
, user: string | null
  /** The account chosen while signing in. Null for an access key, or when it could not be read */
, account: CredentialAccount | null
  /** The last characters of the access key */
, key_hint: string | null
  /** The host the user signed in with */
, host: string | null
  /** When the user signed in, as an ISO 8601 date */
, since: string | null
  /**
   * When the current access token expires, as an ISO 8601 date. It is renewed as the CLI is used,
   * so this is not when the user has to sign in again
   */
, token_expires: string | null
}
